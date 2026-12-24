//! Starting holder processes: `trcd holder --socket <endpoint>` outside the core's lifetime, then connecting to its
//! endpoint. The install is checked first, as the holder would refuse it with its output discarded, so the reason
//! reaches the session instead of a timeout (SEC-04.4).
//!
//! On Unix the holder starts in a new session, with the login umask and an empty environment; under systemd in its
//! own transient scope, outside the core unit's control group, so stopping or restarting the core never ends a
//! session (US-2.5.2); a scope that cannot start falls back to a direct start. On Windows it starts detached, with no
//! console, outside the core's job object (P-99).

use std::io;
use std::path::Path;
use std::time::Duration;

use crate::install::InstallLayout;
use crate::ipc::Stream;

/// How long a new holder has to create its endpoint.
const HOLDER_START_TIMEOUT: Duration = Duration::from_secs(5);

/// How holders start on this host.
#[cfg(unix)]
#[derive(Clone)]
pub struct HolderStart {
    /// The login session's umask, which holders and their shells get instead of the core's private one.
    pub umask: rustix::fs::Mode,
    /// How a holder starts in its own systemd scope, when the core runs under systemd.
    pub scope: Option<crate::service::ScopeLauncher>,
}

/// How holders start on this host: always detached, outside the core's job.
#[cfg(windows)]
#[derive(Clone)]
pub struct HolderStart;

/// Starts a holder serving `socket` and returns the connection to it. Fails at once, naming the path, when the
/// install around `binary` no longer passes the integrity check.
pub async fn launch_holder(binary: &Path, socket: &Path, how: &HolderStart) -> io::Result<Stream> {
    check_install(binary)?;
    platform::launch(binary, socket, how).await
}

#[cfg(unix)]
mod platform {
    use std::ffi::OsString;
    use std::io;
    use std::path::Path;
    use std::process::Stdio;
    use std::time::Duration;

    use rustix::fs::Mode;
    use tokio::process::Child;

    use super::super::adopt::still_served;
    use super::{HOLDER_START_TIMEOUT, HolderStart};
    use crate::ipc::{Stream, connect_with_retry};

    /// A holder that died before the core connected to it left its socket, which would refuse every later one, so
    /// `still_served` removes a socket that no process serves before each start.
    pub async fn launch(binary: &Path, socket: &Path, how: &HolderStart) -> io::Result<Stream> {
        still_served(socket).await;
        if let Some(launcher) = &how.scope {
            let session = socket.file_stem().map(|stem| stem.to_string_lossy().into_owned());
            let args = launcher.arguments(session.as_deref().unwrap_or("session"), binary, socket);
            let child = spawn(&launcher.program, &args, &launcher.env, how.umask)?;
            match connect_or_exit(child, socket, HOLDER_START_TIMEOUT).await {
                Ok(stream) => return Ok(stream),
                Err(error) => tracing::warn!(%error, "a holder scope did not start; starting the holder directly"),
            }
            still_served(socket).await;
        }
        let args: Vec<OsString> = vec!["holder".into(), "--socket".into(), socket.into()];
        let child = spawn(binary, &args, &[], how.umask)?;
        connect_or_exit(child, socket, HOLDER_START_TIMEOUT).await
    }

    fn spawn(program: &Path, args: &[OsString], env: &[(String, String)], umask: Mode) -> io::Result<Child> {
        let mut command = tokio::process::Command::new(program);
        command
            .args(args)
            .env_clear()
            .envs(env.iter().map(|(name, value)| (name, value)))
            .current_dir("/")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        // SAFETY: the closure runs between fork and exec and makes only async-signal-safe system calls (`setsid`,
        // `umask`), with no allocation.
        unsafe {
            command.pre_exec(move || {
                rustix::process::setsid()?;
                rustix::process::umask(umask);
                Ok(())
            });
        }
        command.spawn()
    }

    /// Connects to the holder's socket, unless the process exits first, which means it never will. A holder still
    /// starting after `timeout` is killed, so no late holder races the one started next on the same socket.
    pub async fn connect_or_exit(mut child: Child, socket: &Path, timeout: Duration) -> io::Result<Stream> {
        tokio::select! {
            connected = connect_with_retry(socket, timeout) => {
                if connected.is_err() {
                    let _ = child.kill().await;
                } else {
                    tokio::spawn(async move {
                        let _ = child.wait().await;
                    });
                }
                connected
            }
            status = child.wait() => Err(io::Error::other(format!("the holder exited at once ({})", status?))),
        }
    }
}

#[cfg(windows)]
mod platform {
    use std::ffi::OsStr;
    use std::io;
    use std::path::{Path, PathBuf};
    use std::time::Duration;

    use super::{HOLDER_START_TIMEOUT, HolderStart};
    use crate::ipc::{Stream, connect_with_retry};
    use crate::win::process::{Detached, Escape, exit_code, spawn_detached};

    /// How often a starting holder is checked for having exited.
    const EXIT_POLL: Duration = Duration::from_millis(20);

    pub async fn launch(binary: &Path, socket: &Path, _how: &HolderStart) -> io::Result<Stream> {
        let args = [OsStr::new("holder"), OsStr::new("--socket"), socket.as_os_str()];
        let holder = spawn_detached(binary, &args, Some(&holder_environment()), &system_root())?;
        if holder.escape == Escape::InsideJob {
            tracing::warn!("a job object refused breakaway; the session ends with that job");
        }
        connect_or_exit(holder, socket, HOLDER_START_TIMEOUT).await
    }

    /// The holder's own environment: only what Windows itself needs. The shell's comes from the user's token.
    pub fn holder_environment() -> Vec<(String, String)> {
        ["SystemRoot", "SystemDrive", "windir"]
            .into_iter()
            .filter_map(|name| Some((name.to_owned(), std::env::var(name).ok()?)))
            .collect()
    }

    /// Windows' own folder, which never goes away: the working folder of every daemon process, as `/` is on Unix, so
    /// none keeps a folder from being deleted.
    pub fn system_root() -> PathBuf {
        std::env::var_os("SystemRoot").map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from)
    }

    /// Connects to the holder's pipe, unless the process exits first, which means it never will. A holder still
    /// starting after `timeout` is ended, so no late holder races the one started next on the same pipe.
    pub async fn connect_or_exit(holder: Detached, socket: &Path, timeout: Duration) -> io::Result<Stream> {
        let exited = async {
            loop {
                if let Some(code) = exit_code(&holder.process) {
                    return code;
                }
                tokio::time::sleep(EXIT_POLL).await;
            }
        };
        tokio::select! {
            connected = connect_with_retry(socket, timeout) => {
                if connected.is_err() {
                    let _ = crate::win::process::terminate(holder.pid, 1);
                }
                connected
            }
            code = exited => Err(io::Error::other(format!("the holder exited at once (exit code {code})"))),
        }
    }
}

#[cfg(windows)]
pub use platform::{holder_environment, system_root};

fn check_install(binary: &Path) -> io::Result<()> {
    let user = crate::user::current()?;
    InstallLayout::from_binary(binary)
        .and_then(|layout| layout.check_integrity(&user))
        .map_err(|error| io::Error::new(io::ErrorKind::PermissionDenied, error.to_string()))
}

#[cfg(all(test, unix))]
mod tests {
    use super::platform::connect_or_exit;
    use super::*;

    #[tokio::test]
    async fn kills_a_holder_that_has_not_served_its_socket_in_time() {
        let dir = crate::test_support::temp_dir("launch");
        let child = tokio::process::Command::new("sleep").arg("30").spawn().unwrap();
        let pid = rustix::process::Pid::from_raw(i32::try_from(child.id().unwrap()).unwrap()).unwrap();
        let socket = dir.join("never.sock");
        assert!(
            connect_or_exit(child, &socket, Duration::from_millis(200))
                .await
                .is_err()
        );
        assert!(rustix::process::test_kill_process(pid).is_err());
    }
}

#[cfg(all(test, windows))]
mod tests {
    use std::ffi::OsStr;

    use super::platform::connect_or_exit;
    use super::*;
    use crate::win::process::{is_running, spawn_detached};

    #[tokio::test]
    async fn ends_a_holder_that_has_not_served_its_pipe_in_time() {
        let ping = system_root().join(r"System32\PING.EXE");
        let holder = spawn_detached(
            &ping,
            &[OsStr::new("-n"), OsStr::new("30"), OsStr::new("127.0.0.1")],
            Some(&holder_environment()),
            &system_root(),
        )
        .unwrap();
        let pid = holder.pid;
        let pipe = Path::new(r"\\.\pipe\trcd-test-never-served");
        assert!(connect_or_exit(holder, pipe, Duration::from_millis(200)).await.is_err());
        tokio::time::sleep(Duration::from_millis(200)).await;
        assert!(!is_running(pid));
    }

    #[tokio::test]
    async fn reports_a_holder_that_exits_at_once() {
        let cmd = system_root().join(r"System32\cmd.exe");
        let holder = spawn_detached(
            &cmd,
            &[OsStr::new("/c"), OsStr::new("exit 3")],
            Some(&holder_environment()),
            &system_root(),
        )
        .unwrap();
        let error = connect_or_exit(holder, Path::new(r"\\.\pipe\trcd-test-exits"), Duration::from_secs(5))
            .await
            .unwrap_err();
        assert!(error.to_string().contains("exit code 3"), "{error}");
    }
}
