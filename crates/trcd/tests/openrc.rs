//! The core as an OpenRC user service (US-7.2.1, P-119, P-128): This computer's bridge registers it, OpenRC restarts it
//! after a crash, and no step ends a session. Each test runs an OpenRC session of its own, with a scratch home and
//! runtime folder, so the developer's own services are never touched; without OpenRC the tests return early, unless
//! `TRC_TEST_EXPECT_OPENRC` says that it is here.
#![cfg(target_os = "linux")]

mod support;

use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::PathBuf;
use std::process::{Command, Output};
use std::time::Duration;

use support::Installed;
use support::registered::{
    bootstrap, core_pid, create_session, greeted, kill, pretend_older_core, running_session, wait_for_another_core,
};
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
            name: format!("trcd-login-{}", root_hash8(&installed.root)),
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
        let runs = started.is_ok_and(|status| status.success());
        let expected = std::env::var_os("TRC_TEST_EXPECT_OPENRC").is_some();
        assert!(runs || !expected, "OpenRC runs no user session here");
        runs.then_some(session)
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
    assert_eq!(greeted(&session.installed).await.1.starts_at_login, Some(false));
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
async fn an_upgrade_and_a_stop_of_the_service_end_no_session_us_2_5_3() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge", "--local"]);
    let (mut client, _) = greeted(&session.installed).await;
    let shell = create_session(&mut client).await;
    drop(client);
    let old = pretend_older_core(&session.installed);
    session.bridge(&["bridge", "--local"]);
    assert_ne!(core_pid(&session.installed), Some(old));
    let (mut client, service) = greeted(&session.installed).await;
    assert_eq!(service.manager, ServiceManager::Openrc);
    assert_eq!(
        running_session(&mut client).await.pid,
        Some(shell),
        "the upgrade ended it"
    );
    drop(client);

    let stopped = session
        .command("rc-service", &["--user", &session.name, "stop"])
        .status()
        .unwrap();
    assert!(stopped.success());
    session.bridge(&["bridge"]);
    let (mut client, _) = greeted(&session.installed).await;
    assert_eq!(running_session(&mut client).await.pid, Some(shell), "the stop ended it");
}

#[tokio::test]
async fn remove_daemon_unregisters_the_service_and_ends_its_core_us_3_3_3() {
    let Some(session) = Session::start() else {
        return;
    };
    session.bridge(&["bridge", "--local"]);
    let core = core_pid(&session.installed).unwrap();
    let answer = bootstrap(&session.installed, &mut session.command("/bin/sh", &["-s"]), "REMOVE");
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
