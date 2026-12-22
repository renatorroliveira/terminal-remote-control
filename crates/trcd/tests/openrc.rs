//! The core as an OpenRC user service (US-7.2.1, P-119, P-128): This computer's bridge registers it, OpenRC restarts it
//! after a crash, and no step ends a session. Each test runs an OpenRC session of its own, with a scratch home and
//! runtime folder, so the developer's own services are never touched; without OpenRC the tests return early.
#![cfg(target_os = "linux")]

mod support;

use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::PathBuf;
use std::process::{Command, Output};
use std::time::Duration;

use support::Installed;
use support::registered::{core_pid, create_session, greeted, kill, running_session, wait_for_another_core};
use trc_protocol::ServiceManager;
use trcd::service::root_hash8;

/// An install with an OpenRC session of its own, which ends with it.
struct Session {
    installed: Installed,
    name: String,
}

impl Session {
    /// Starts the session, or returns `None` where OpenRC is not installed.
    fn start() -> Option<Self> {
        let installed = Installed::new();
        let session = Self {
            name: format!("trcd-{}", root_hash8(&installed.root)),
            installed,
        };
        std::fs::DirBuilder::new()
            .mode(0o700)
            .create(session.runtime())
            .unwrap();
        for folder in ["init.d", "runlevels/default"] {
            std::fs::create_dir_all(session.installed.home.join(".config/rc").join(folder)).unwrap();
        }
        let started = session.command("openrc", &["--user", "default"]).status();
        started.is_ok_and(|status| status.success()).then_some(session)
    }

    fn runtime(&self) -> PathBuf {
        self.installed.base.join("xdg")
    }

    fn command(&self, program: &str, args: &[&str]) -> Command {
        let mut command = Command::new(program);
        command
            .args(args)
            .env_clear()
            .env("HOME", &self.installed.home)
            .env("PATH", "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
            .env("XDG_RUNTIME_DIR", self.runtime());
        command
    }

    fn bridge(&self, args: &[&str]) -> Output {
        let mut command = self.installed.command(args);
        command
            .env("PATH", "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
            .env("XDG_RUNTIME_DIR", self.runtime());
        let output = command.output().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        output
    }

    fn script(&self) -> PathBuf {
        self.installed.home.join(".config/rc/init.d").join(&self.name)
    }

    fn starts_at_login(&self) -> bool {
        let link = self
            .installed
            .home
            .join(".config/rc/runlevels/default")
            .join(&self.name);
        std::fs::symlink_metadata(link).is_ok()
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.command("rc-service", &["--user", &self.name, "stop"]).output();
    }
}

#[tokio::test]
async fn registers_the_core_at_login_and_keeps_every_session_through_a_crash_us_7_2_1() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge", "--local"]);
    let mode = std::fs::metadata(session.script()).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o700);
    assert!(session.starts_at_login());

    let first = core_pid(&session.installed).unwrap();
    let (mut client, service) = greeted(&session.installed).await;
    assert_eq!(service.manager, ServiceManager::Openrc);
    let shell = create_session(&mut client).await;
    drop(client);

    kill(first);
    wait_for_another_core(&session.installed, first);
    let (mut client, _) = greeted(&session.installed).await;
    assert_eq!(
        running_session(&mut client).await.pid,
        Some(shell),
        "a crash ended the session"
    );
}

#[tokio::test]
async fn registers_a_core_that_runs_already_without_disturbing_it() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge"]);
    let detached = core_pid(&session.installed).unwrap();
    assert_eq!(greeted(&session.installed).await.1.manager, ServiceManager::Detached);
    assert!(!session.script().exists(), "an ssh bridge registers nothing (D-44)");

    session.bridge(&["bridge", "--local"]);
    assert!(session.starts_at_login());
    assert_eq!(core_pid(&session.installed), Some(detached));
    support::kill_matching(&format!("{}/r/versions", session.installed.base.display()));
}

#[tokio::test]
async fn leaves_a_service_the_user_turned_off_turned_off() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge", "--local"]);
    let turned_off = session
        .command("rc-update", &["--user", "del", &session.name, "default"])
        .status()
        .unwrap();
    assert!(turned_off.success());
    let script = std::fs::read_to_string(session.script()).unwrap();
    std::fs::write(session.script(), script.replace("respawn_max=10", "respawn_max=9")).unwrap();

    session.bridge(&["bridge", "--local"]);
    assert!(
        std::fs::read_to_string(session.script())
            .unwrap()
            .contains("respawn_max=10")
    );
    assert!(!session.starts_at_login());
}

#[tokio::test]
async fn an_ssh_bridge_starts_the_registered_service_rather_than_a_core_of_its_own_p_128() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge", "--local"]);
    let stopped = session
        .command("rc-service", &["--user", &session.name, "stop"])
        .status()
        .unwrap();
    assert!(stopped.success());

    session.bridge(&["bridge"]);
    assert_eq!(greeted(&session.installed).await.1.manager, ServiceManager::Openrc);
}

#[tokio::test]
async fn remove_daemon_unregisters_the_service_and_ends_its_core_us_3_3_3() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge", "--local"]);
    let core = core_pid(&session.installed).unwrap();
    let script = include_str!("../../../apps/desktop/resources/bin/bootstrap.sh");
    let input = format!(
        "TRC_NONCE=n\nTRC_ROOT='{}'\n{script}REMOVE\nEXIT\n",
        session.installed.root.display()
    );
    let mut child = session
        .command("/bin/sh", &["-s"])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .unwrap();
    std::io::Write::write_all(child.stdin.as_mut().unwrap(), input.as_bytes()).unwrap();
    let output = child.wait_with_output().unwrap();
    let answer = String::from_utf8_lossy(&output.stdout);
    assert!(answer.contains("n REMOVED"), "{answer}");

    assert!(!session.script().exists());
    assert!(!session.starts_at_login());
    std::thread::sleep(Duration::from_secs(2));
    assert!(!PathBuf::from(format!("/proc/{core}")).exists());
    assert!(
        !session.installed.root.join("run/core.lock").exists(),
        "a core came back"
    );
}
