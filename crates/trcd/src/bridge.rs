//! `trcd bridge`: what the app runs over its SSH exec channel, or directly for This computer. It relays stdio to the
//! core's endpoint and starts a core when none is running, so the channel works even when SSH forwarding is disabled
//! (US-1.5.3, P-17). A bridge newer than the running core replaces it first, which upgrades the daemon without
//! ending a session (US-2.5.3, D-46).

use std::io;
use std::time::Duration;

use tokio::io::{AsyncWriteExt, copy};

use crate::install::InstallLayout;
use crate::ipc::{Stream, connect, connect_with_retry, is_same_user};
use crate::private_dir::verify_private_dir;
use crate::run_dir::RunDir;
use crate::upgrade::{RunningCore, lock_upgrades, running_core, should_replace, stop_core};

/// How long the bridge waits for a core it started.
const CORE_START_TIMEOUT: Duration = Duration::from_secs(10);
/// How long the bridge keeps passing on the core's output after its input ends, so replies already on the way arrive.
const DRAIN_TIMEOUT: Duration = Duration::from_secs(5);

/// Connects to the core, starting it when needed, and relays until either side closes. `local` says that the app runs
/// the bridge on This computer, where a Linux core is registered to start at login (P-119).
pub fn run(layout: &InstallLayout, local: bool) -> io::Result<()> {
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
    let result = runtime.block_on(async {
        let stream = connect_or_start(layout, local).await?;
        relay(stream).await
    });
    runtime.shutdown_background();
    result
}

async fn connect_or_start(layout: &InstallLayout, local: bool) -> io::Result<Stream> {
    let uid = crate::user::current()?;
    let run = RunDir::for_root(&layout.root, &uid);
    let mut supervised = false;
    if run.dir.exists() {
        verify_private_dir(&run.dir, &uid)?;
        supervised = replace_older_core(layout, &run);
        if let Ok(stream) = connect(&run.core_socket()).await {
            if local {
                platform::register_core(layout);
            }
            return trusted(stream);
        }
    }
    let mark = platform::log_mark(layout);
    platform::start_core(layout, local, supervised)?;
    let stream = connect_with_retry(&run.core_socket(), CORE_START_TIMEOUT)
        .await
        .map_err(|error| platform::with_what_the_core_said(error, layout, mark))?;
    verify_private_dir(&run.dir, &uid)?;
    trusted(stream)
}

/// Stops a running core older than this bridge, so the core started next is this version. One bridge at a time
/// decides, under `upgrade.lock`, from a fresh look at the running core, so two bridges never stop the core one of
/// them just started. A core that will not stop keeps serving: the app then talks to it in a protocol both speak. Says
/// whether the registered service ran the core it stopped, which then runs the new one too.
fn replace_older_core(layout: &InstallLayout, run: &RunDir) -> bool {
    if older_core(run).is_none() {
        return false;
    }
    let Ok(_lock) = lock_upgrades(run) else {
        return false;
    };
    let Some(core) = older_core(run) else {
        return false;
    };
    let supervised = platform::service_runs_core(layout);
    if let Err(error) = stop_core(&core, layout, run) {
        eprintln!("trcd: the older core was not replaced: {error}");
    }
    supervised
}

fn older_core(run: &RunDir) -> Option<RunningCore> {
    running_core(run).filter(|core| should_replace(core.version.as_deref(), env!("CARGO_PKG_VERSION")))
}

fn trusted(stream: Stream) -> io::Result<Stream> {
    if is_same_user(&stream) {
        Ok(stream)
    } else {
        Err(io::Error::other("the core endpoint is served by another user"))
    }
}

#[cfg(unix)]
mod platform {
    use std::io;
    use std::path::{Path, PathBuf};
    use std::process::Stdio;

    use crate::core::account::current_account;
    use crate::install::InstallLayout;
    use crate::launchd::{agent_is_running, core_said_since, has_gui_session, log_length, start_agent};
    use crate::registration;
    use crate::service::{ServiceMode, read_host_facts, start_unit, unit_is_running};
    use crate::upgrade::newest_core_binary;

    /// Where the LaunchAgent's log ends now, so a failure can say what the core wrote after it.
    pub fn log_mark(layout: &InstallLayout) -> u64 {
        log_length(&layout.logs_dir())
    }

    /// A connect error with what a LaunchAgent's core wrote to its log since `mark`, such as why it refused to start,
    /// which reaches the app's failure details (US-4.1.3).
    pub fn with_what_the_core_said(error: io::Error, layout: &InstallLayout, mark: u64) -> io::Error {
        match core_said_since(&layout.logs_dir(), mark) {
            Some(said) => io::Error::new(error.kind(), format!("{error}; the core said: {said}")),
            None => error,
        }
    }

    /// Starts the core under the host's service manager where that keeps sessions longer, otherwise detached. A
    /// manager that cannot start it falls back to detached, unless the manager runs the install's own core, which then
    /// serves. `supervised` says that the registered service ran the core this one replaces.
    pub fn start_core(layout: &InstallLayout, local: bool, supervised: bool) -> io::Result<()> {
        let binary = newest_core_binary(layout);
        match start_registered(&binary, &layout.root, local || supervised)
            .or_else(|| start_supervised(&binary, &layout.root))
        {
            Some(Ok(())) => return Ok(()),
            Some(Err(error)) => eprintln!("trcd: {error}; starting the core detached"),
            None => {}
        }
        start_detached(&binary)
    }

    /// Registers a core that already runs, as one an ssh bridge started does, to start at the next login on a Linux
    /// desktop (P-119). A failure only costs that start.
    pub fn register_core(layout: &InstallLayout) {
        if let Some(service) = registration::find(&layout.root)
            && let Err(error) = service.register(&newest_core_binary(layout), current_umask())
        {
            eprintln!("trcd: the core will not start at login: {error}");
        }
    }

    /// Whether the service registered for this install runs its core now.
    pub fn service_runs_core(layout: &InstallLayout) -> bool {
        registration::find(&layout.root).is_some_and(|service| service.is_registered() && service.is_running())
    }

    /// Starts the core as the service a Linux desktop registers for its own sessions (P-119). A bridge that comes over
    /// ssh, for which `always` is false, does so only where the service is registered and keeps its sessions as long as
    /// a detached core would (P-128, P-147); `None` where neither applies. A service it leaves alone still gets the newest
    /// core for the next login, so that login never goes back to an older one (US-1.4.6).
    fn start_registered(binary: &Path, root: &Path, always: bool) -> Option<io::Result<()>> {
        let uid = rustix::process::geteuid().as_raw();
        let facts = || read_host_facts(&current_account().user, uid);
        let service = registration::find(root).filter(|service| always || service.is_registered())?;
        if !always && !service.suits_ssh(facts) {
            let _ = service.register(binary, current_umask());
            return None;
        }
        let started = service.start(binary, current_umask());
        Some(started.or_else(|error| if service.is_running() { Ok(()) } else { Err(error) }))
    }

    /// Starts the core as a LaunchAgent where the user has a GUI login session (P-61), or as a systemd user unit
    /// where D-44 asks for one; `None` where neither applies.
    fn start_supervised(binary: &Path, root: &Path) -> Option<io::Result<()>> {
        let uid = rustix::process::geteuid().as_raw();
        if has_gui_session(uid) {
            let started = start_agent(binary, root, current_umask(), &home());
            return Some(started.or_else(|error| if agent_is_running(root) { Ok(()) } else { Err(error) }));
        }
        if read_host_facts(&current_account().user, uid).mode() != ServiceMode::Systemd {
            return None;
        }
        let started = start_unit(binary, root, current_umask());
        Some(started.or_else(|error| if unit_is_running(root) { Ok(()) } else { Err(error) }))
    }

    /// The user's home folder, where the LaunchAgent's plist goes: `HOME`, as the connection set it, else the
    /// account's.
    fn home() -> PathBuf {
        std::env::var_os("HOME").map_or_else(|| PathBuf::from(current_account().home), PathBuf::from)
    }

    fn current_umask() -> rustix::fs::Mode {
        let mask = rustix::process::umask(rustix::fs::Mode::from_raw_mode(0o077));
        rustix::process::umask(mask);
        mask
    }

    fn start_detached(binary: &Path) -> io::Result<()> {
        let status = std::process::Command::new(binary)
            .args(["core", "--detach"])
            .current_dir("/")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::inherit())
            .status()?;
        if status.success() {
            Ok(())
        } else {
            Err(io::Error::other(format!("the core did not start ({status})")))
        }
    }
}

#[cfg(windows)]
mod platform {
    use std::ffi::OsStr;
    use std::io;

    use crate::core::launch::{holder_environment, system_root};
    use crate::install::InstallLayout;
    use crate::upgrade::newest_core_binary;
    use crate::win::process::{Escape, exit_code, spawn_detached, wait};

    /// Nothing to mark: a Windows core writes no service log.
    pub fn log_mark(_layout: &InstallLayout) -> u64 {
        0
    }

    /// Nothing to do: a Windows core is registered each time it starts.
    pub fn register_core(_layout: &InstallLayout) {}

    /// The connect error as it is.
    pub fn with_what_the_core_said(error: io::Error, _layout: &InstallLayout, _mark: u64) -> io::Error {
        error
    }

    /// How long `core --detach` has to start the core and end.
    const DETACH_TIMEOUT_MS: u32 = 10_000;

    /// No service registers a core on Windows.
    pub fn service_runs_core(_layout: &InstallLayout) -> bool {
        false
    }

    /// Points the user's Run value at the newest installed core, so it starts at the next sign-in (P-100), then starts
    /// that core now through `core --detach`, outside the app's job and process tree, as the core's parent is that
    /// process, which ends at once. A Run value that cannot be written only costs the start at sign-in, which the core
    /// reports (US-6.2.1).
    pub fn start_core(layout: &InstallLayout, _local: bool, _supervised: bool) -> io::Result<()> {
        let binary = newest_core_binary(layout);
        if let Err(error) = crate::autostart::register(&binary, &layout.root) {
            eprintln!("trcd: the core will not start at sign-in: {error}");
        }
        let mut env = holder_environment();
        for name in ["USERPROFILE", "LOCALAPPDATA", "TEMP", "TMP"] {
            if let Ok(value) = std::env::var(name) {
                env.push((name.to_owned(), value));
            }
        }
        let starter = spawn_detached(
            &binary,
            &[OsStr::new("core"), OsStr::new("--detach")],
            Some(&env),
            &system_root(),
        )?;
        if starter.escape == Escape::InsideJob {
            eprintln!("trcd: a job object refused breakaway; the core and its sessions end with that job");
        }
        if !wait(&starter.process, DETACH_TIMEOUT_MS) {
            return Err(io::Error::other("the core did not start in time"));
        }
        match exit_code(&starter.process) {
            Some(0) => Ok(()),
            code => Err(io::Error::other(format!("the core did not start (exit code {code:?})"))),
        }
    }
}

/// Relays stdio to the core until either side closes. A socket's write side shuts down when input ends, so the core
/// sees the app leave while its last replies still arrive; a pipe has no such half, so the whole pipe closes once the
/// replies on their way have had their time.
async fn relay(stream: Stream) -> io::Result<()> {
    let (mut from_core, mut to_core) = stream.into_split();
    let mut stdin = tokio::io::stdin();
    let mut stdout = tokio::io::stdout();
    let upstream = async {
        copy(&mut stdin, &mut to_core).await?;
        to_core.shutdown().await
    };
    let downstream = async {
        copy(&mut from_core, &mut stdout).await?;
        stdout.flush().await
    };
    tokio::pin!(downstream);
    tokio::select! {
        result = upstream => {
            result?;
            tokio::time::timeout(DRAIN_TIMEOUT, &mut downstream).await.unwrap_or(Ok(()))
        }
        result = &mut downstream => result,
    }
}
