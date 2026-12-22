//! Starting the core: private directories, one core per user, the socket, adoption of live holders, then serving.

use std::fs::File;
use std::io::{self, Write};
use std::path::Path;
use std::time::{Duration, Instant};

use thiserror::Error;
use trc_protocol::{DaemonDetails, ServiceInfo, ServiceManager};

use super::account::current_account;
pub use super::service::Ending;
use super::service::{Core, CoreContext};
use super::store::{SessionStore, boot_id};
use crate::command::Supervisor;
use crate::digest::sha256_file;
use crate::install::InstallLayout;
use crate::ipc::{Listener, remove_endpoint};
use crate::private_dir::ensure_private_dir;
use crate::run_dir::RunDir;
use crate::upgrade::lock_contents;
use crate::user::UserId;

/// How long a starting core waits for the core lock, which a core exiting after Restart daemon holds for moments.
const LOCK_WAIT: Duration = Duration::from_secs(5);

/// Why the core did not start.
#[derive(Debug, Error)]
pub enum StartError {
    /// Another core already serves this user.
    #[error("another core is already running")]
    AlreadyRunning,
    /// The OS refused a resource.
    #[error(transparent)]
    Io(#[from] io::Error),
}

impl StartError {
    /// Whether starting again may succeed: the OS ran short of something for a while, such as file descriptors,
    /// space or memory. Another running core, a folder others can open, a missing path or a refusal does not pass
    /// by itself, so under launchd such a core exits 0 rather than start again every second.
    pub fn may_pass(&self) -> bool {
        let Self::Io(error) = self else {
            return false;
        };
        short_of_files(error) || TRANSIENT.contains(&error.kind())
    }
}

#[cfg(unix)]
fn short_of_files(error: &io::Error) -> bool {
    [rustix::io::Errno::MFILE, rustix::io::Errno::NFILE]
        .iter()
        .any(|errno| error.raw_os_error() == Some(errno.raw_os_error()))
}

#[cfg(windows)]
fn short_of_files(error: &io::Error) -> bool {
    error.raw_os_error() == Some(windows_sys::Win32::Foundation::ERROR_TOO_MANY_OPEN_FILES as i32)
}

/// The kinds of OS errors that pass by themselves, a network home that is not up yet at login among them.
const TRANSIENT: [io::ErrorKind; 11] = [
    io::ErrorKind::Interrupted,
    io::ErrorKind::WouldBlock,
    io::ErrorKind::TimedOut,
    io::ErrorKind::StorageFull,
    io::ErrorKind::QuotaExceeded,
    io::ErrorKind::ResourceBusy,
    io::ErrorKind::OutOfMemory,
    io::ErrorKind::NetworkDown,
    io::ErrorKind::HostUnreachable,
    io::ErrorKind::NotConnected,
    io::ErrorKind::StaleNetworkFileHandle,
];

/// Runs the core in the foreground until an app asks it to end or SIGTERM ends it, and says which. Under systemd,
/// holders start in their own transient scopes, outside the unit's control group (US-2.5.2); under launchd they
/// already run in sessions of their own (D-50); on Windows each starts outside the core's job (P-99).
///
/// On Unix the core creates its files with umask 077, and holders get back the umask the core inherited. `registered`
/// says that the core is a Linux desktop's own, which its service manager starts at login (P-128).
pub fn run(layout: &InstallLayout, supervisor: Supervisor, registered: bool) -> Result<Ending, StartError> {
    let uid = crate::user::current()?;
    #[cfg(unix)]
    let login_umask = rustix::process::umask(rustix::fs::Mode::from_raw_mode(0o077));
    let run = RunDir::for_root(&layout.root, &uid);
    let sessions_dir = layout.root.join("sessions");
    ensure_private_dir(&layout.logs_dir(), &uid)?;
    #[cfg(unix)]
    if supervisor == Supervisor::Launchd {
        crate::launchd::trim_log(&layout.logs_dir());
    }
    for dir in run.private_dirs().into_iter().chain([sessions_dir.clone()]) {
        ensure_private_dir(&dir, &uid)?;
    }
    let binary_sha256 = sha256_file(&layout.binary)?;
    let _lock = lock_single_instance(&run.core_lock(), &binary_sha256)?;
    crate::logging::init(&layout.logs_dir())?;
    remove_endpoint(&run.core_socket())?;
    let account = current_account();
    let host = HostService::read(&account.user, &uid, &layout.root, supervisor, registered);
    let details = DaemonDetails {
        home: account.home.clone(),
        install_root: layout.root.to_string_lossy().into_owned(),
        log_dir: layout.logs_dir().to_string_lossy().into_owned(),
        started_at: crate::time::now_millis(),
        uptime_ms: None,
    };
    let context = CoreContext {
        binary: layout.binary.clone(),
        binary_sha256,
        run,
        account,
        #[cfg(unix)]
        holder_umask: login_umask,
        service: host.info,
        #[cfg(unix)]
        scope: host.scope,
        details,
        store: SessionStore::new(sessions_dir, crate::user::copy_of(&uid)),
        boot_id: boot_id(),
        integration_dir: shell_integration_dir(&layout.root, &uid),
    };
    tracing::info!(
        version = env!("CARGO_PKG_VERSION"),
        manager = ?context.service.manager,
        sessions_end_at_logout = context.service.sessions_end_at_logout,
        "core started"
    );
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
    runtime.block_on(async {
        let listener = Listener::bind(&context.run.core_socket())?;
        let mut core = Core::new(context);
        core.adopt().await;
        Ok(core.serve(listener).await)
    })
}

/// How the core runs on this host, as Welcome reports it, and on Linux how holders leave the core's unit.
struct HostService {
    info: ServiceInfo,
    #[cfg(unix)]
    scope: Option<crate::service::ScopeLauncher>,
}

impl HostService {
    #[cfg(unix)]
    fn read(user: &str, uid: &UserId, _root: &Path, supervisor: Supervisor, registered: bool) -> Self {
        let facts = crate::service::read_host_facts(user, *uid);
        let scope = if supervisor == Supervisor::Systemd {
            crate::service::ScopeLauncher::find()
        } else {
            None
        };
        Self {
            info: ServiceInfo {
                manager: service_manager(supervisor, scope.is_some()),
                sessions_end_at_logout: if registered {
                    crate::service::desktop_logout_ends_sessions(&facts, supervisor)
                } else {
                    facts.sessions_end_at_logout()
                },
                starts_at_login: None,
            },
            scope,
        }
    }

    /// The core says whether the Run value will start it at the next sign-in, which the user can switch off (P-100).
    /// Sessions do not end when the app's last connection closes, which is all `sessions_end_at_logout` says
    /// (US-2.4.4): Windows ends them only at sign-out, as macOS does, and the core restores them at the next sign-in
    /// (US-6.2.3).
    #[cfg(windows)]
    fn read(_user: &str, _uid: &UserId, root: &Path, _supervisor: Supervisor, _registered: bool) -> Self {
        let manager = if crate::autostart::starts_at_sign_in(root) {
            ServiceManager::WindowsRun
        } else {
            ServiceManager::Detached
        };
        Self {
            info: ServiceInfo {
                manager,
                sessions_end_at_logout: false,
                starts_at_login: None,
            },
        }
    }
}

/// `trcd core --detach`: starts a foreground core in a new session and returns at once, so the core is neither a
/// child of the caller nor a session leader (P-17).
#[cfg(unix)]
pub fn launch_detached(layout: &InstallLayout) -> io::Result<()> {
    rustix::process::setsid()?;
    std::process::Command::new(&layout.binary)
        .arg("core")
        .current_dir("/")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map(drop)
}

/// `trcd.exe core --detach`: starts a core detached and returns once it runs, so the core's parent is a process that
/// has ended. Tools that end a process tree, Task Manager's End process tree and `taskkill /T`, follow parent IDs,
/// and would otherwise reach the core, every holder and every shell from the app that started the bridge (US-6.2.1,
/// US-2.5). The environment and working folder are this process's, which the bridge set.
#[cfg(windows)]
pub fn launch_detached(layout: &InstallLayout) -> io::Result<()> {
    use crate::win::process::{exit_code, spawn_detached};

    let folder = std::env::current_dir()?;
    let core = spawn_detached(&layout.binary, &[std::ffi::OsStr::new("core")], None, &folder)?;
    std::thread::sleep(std::time::Duration::from_millis(50));
    match exit_code(&core.process) {
        Some(code) if code != 0 => Err(io::Error::other(format!("the core did not start (exit code {code})"))),
        _ => Ok(()),
    }
}

/// What runs the core, as Welcome says: systemd only when holders can start in their own scopes, as a core whose
/// holders would die with its unit serves no better than a detached one.
#[cfg(unix)]
fn service_manager(supervisor: Supervisor, scopes: bool) -> ServiceManager {
    match supervisor {
        Supervisor::Systemd if scopes => ServiceManager::Systemd,
        Supervisor::Launchd => ServiceManager::Launchd,
        Supervisor::OpenRc => ServiceManager::Openrc,
        Supervisor::Systemd | Supervisor::None => ServiceManager::Detached,
    }
}

/// Takes the one-core-per-user lock and records the PID, version and checksum in it, so a newer bridge can tell
/// whether to replace this core (D-46). Waits a moment for a core that is exiting after Restart daemon to let go.
fn lock_single_instance(path: &Path, sha256: &str) -> Result<File, StartError> {
    let mut options = std::fs::OpenOptions::new();
    options.read(true).write(true).create(true).truncate(false);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut file = options.open(path)?;
    let started = Instant::now();
    while !crate::lock::try_lock_exclusive(&file)? {
        if started.elapsed() >= LOCK_WAIT {
            return Err(StartError::AlreadyRunning);
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    file.set_len(0)?;
    file.write_all(lock_contents(std::process::id(), env!("CARGO_PKG_VERSION"), sha256).as_bytes())?;
    Ok(file)
}

/// Writes the shell-integration scripts into the install root; a failure is logged, and shells then start without
/// integration (US-5.1) rather than the core failing to start.
fn shell_integration_dir(root: &Path, uid: &UserId) -> Option<String> {
    match crate::shell_integration::install::install(root, uid) {
        Ok(folder) => Some(folder.to_string_lossy().into_owned()),
        Err(error) => {
            tracing::warn!(%error, "the shell-integration scripts could not be written; shells start without them");
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retries_a_start_only_when_the_os_ran_short_of_something() {
        let io = |error: io::Error| StartError::Io(error);
        assert!(io(io::Error::from(io::ErrorKind::StorageFull)).may_pass());
        #[cfg(unix)]
        assert!(io(io::Error::from_raw_os_error(rustix::io::Errno::MFILE.raw_os_error())).may_pass());
        #[cfg(windows)]
        assert!(io(io::Error::from_raw_os_error(4)).may_pass());
        assert!(!io(io::Error::other("the run folder must be 700")).may_pass());
        assert!(!io(io::Error::from(io::ErrorKind::PermissionDenied)).may_pass());
        assert!(!io(io::Error::from(io::ErrorKind::NotADirectory)).may_pass());
        assert!(io(io::Error::from(io::ErrorKind::StaleNetworkFileHandle)).may_pass());
        assert!(!io(io::Error::from(io::ErrorKind::AddrInUse)).may_pass());
        assert!(!StartError::AlreadyRunning.may_pass());
    }

    #[cfg(unix)]
    #[test]
    fn names_the_manager_that_runs_the_core() {
        assert_eq!(service_manager(Supervisor::Systemd, true), ServiceManager::Systemd);
        assert_eq!(service_manager(Supervisor::Systemd, false), ServiceManager::Detached);
        assert_eq!(service_manager(Supervisor::Launchd, false), ServiceManager::Launchd);
        assert_eq!(service_manager(Supervisor::OpenRc, false), ServiceManager::Openrc);
        assert_eq!(service_manager(Supervisor::None, false), ServiceManager::Detached);
    }
}
