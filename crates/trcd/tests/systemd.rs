//! The core as a systemd user unit (US-7.2.1, US-7.2.3, P-119, P-128): This computer's bridge registers it, systemd
//! restarts it after a crash, and neither that nor stopping it ends a session. systemd reads units from the user's own
//! folders, so these tests run only where `TRC_TEST_SYSTEMD=1` says that the account is a test's: in the systemd test
//! hosts, through `pnpm test:daemon`.
#![cfg(target_os = "linux")]

mod support;

use std::path::PathBuf;
use std::process::Command;

use support::Installed;
use support::registered::{
    core_pid, create_session, greeted, kill, pretend_older_core, running_session, wait_for_another_core,
};
use trc_protocol::ServiceManager;
use trcd::service::root_hash8;

/// An install whose core the account's systemd instance runs, unregistered when it ends.
struct Registered {
    installed: Installed,
    unit: String,
}

impl Registered {
    fn new() -> Option<Self> {
        std::env::var_os("TRC_TEST_SYSTEMD")?;
        let installed = Installed::new();
        let unit = format!("trcd-login-{}.service", root_hash8(&installed.root));
        Some(Self { installed, unit })
    }

    fn bridge(&self, args: &[&str]) {
        let mut command = self.installed.command(args);
        for name in ["HOME", "PATH", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"] {
            if let Some(value) = std::env::var_os(name) {
                command.env(name, value);
            }
        }
        let output = command.output().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    }

    fn unit_file(&self) -> PathBuf {
        PathBuf::from(std::env::var_os("HOME").unwrap())
            .join(".config/systemd/user")
            .join(&self.unit)
    }

    fn enabled(&self) -> bool {
        systemctl(&["is-enabled", &self.unit]).trim() == "enabled"
    }

    fn lingers() -> bool {
        let user = rustix::process::geteuid().as_raw().to_string();
        let output = Command::new("loginctl")
            .args(["show-user", &user, "--property=Linger", "--value"])
            .output()
            .unwrap();
        String::from_utf8_lossy(&output.stdout).trim() == "yes"
    }
}

impl Drop for Registered {
    fn drop(&mut self) {
        systemctl(&["stop", &trcd::service::unit_name(&self.installed.root)]);
        systemctl(&["disable", "--now", &self.unit]);
        let _ = std::fs::remove_file(self.unit_file());
        systemctl(&["daemon-reload"]);
    }
}

fn systemctl(args: &[&str]) -> String {
    let output = Command::new("systemctl").arg("--user").args(args).output().unwrap();
    String::from_utf8_lossy(&output.stdout).into_owned()
}

#[tokio::test]
async fn registers_the_core_at_login_and_keeps_every_session_through_a_crash_and_a_stop_us_7_2_1() {
    let Some(registered) = Registered::new() else {
        return;
    };
    let installed = &registered.installed;
    registered.bridge(&["bridge", "--local"]);
    assert!(registered.enabled());
    let first = core_pid(installed).unwrap();
    let (mut client, service) = greeted(installed).await;
    assert_eq!(service.manager, ServiceManager::Systemd);
    assert_eq!(service.sessions_end_at_logout, !Registered::lingers(), "US-7.2.3");
    let shell = create_session(&mut client).await;
    drop(client);

    kill(first);
    let second = wait_for_another_core(installed, first);
    let (mut client, _) = greeted(installed).await;
    assert_eq!(
        running_session(&mut client).await.pid,
        Some(shell),
        "a crash ended the session"
    );
    drop(client);

    systemctl(&["stop", &registered.unit]);
    registered.bridge(&["bridge"]);
    assert_ne!(core_pid(installed), Some(second));
    let (mut client, service) = greeted(installed).await;
    let manager = if Registered::lingers() {
        ServiceManager::Systemd
    } else {
        ServiceManager::Detached
    };
    assert_eq!(
        service.manager, manager,
        "an ssh bridge starts what outlives its login (P-147)"
    );
    assert_eq!(service.starts_at_login, Some(true));
    assert_eq!(
        running_session(&mut client).await.pid,
        Some(shell),
        "a stop ended the session"
    );
}

#[tokio::test]
async fn registers_a_core_an_ssh_bridge_started_in_a_transient_unit() {
    let Some(registered) = Registered::new() else {
        return;
    };
    registered.bridge(&["bridge"]);
    let core = core_pid(&registered.installed);
    registered.bridge(&["bridge", "--local"]);
    assert_eq!(core_pid(&registered.installed), core, "the core went on");
    assert!(registered.enabled(), "it does not start at login");
    let service = greeted(&registered.installed).await.1;
    assert_eq!(service.starts_at_login, Some(true));
    assert!(!service.sessions_end_at_logout, "neither kind ends with an ssh login");
}

#[tokio::test]
async fn an_upgrade_stays_in_the_unit_and_ends_no_session_us_2_5_3() {
    let Some(registered) = Registered::new() else {
        return;
    };
    let installed = &registered.installed;
    registered.bridge(&["bridge", "--local"]);
    let (mut client, _) = greeted(installed).await;
    let shell = create_session(&mut client).await;
    drop(client);
    for args in [&["bridge", "--local"][..], &["bridge"]] {
        let old = pretend_older_core(installed);
        registered.bridge(args);
        assert_ne!(core_pid(installed), Some(old), "{args:?}");
        let (mut client, service) = greeted(installed).await;
        assert_eq!(service.manager, ServiceManager::Systemd, "{args:?}");
        assert_eq!(running_session(&mut client).await.pid, Some(shell), "{args:?}");
    }
}

#[tokio::test]
async fn leaves_a_unit_the_user_turned_off_turned_off() {
    let Some(registered) = Registered::new() else {
        return;
    };
    registered.bridge(&["bridge", "--local"]);
    systemctl(&["disable", &registered.unit]);
    let unit = std::fs::read_to_string(registered.unit_file()).unwrap();
    std::fs::write(
        registered.unit_file(),
        unit.replace("StartLimitBurst=10", "StartLimitBurst=9"),
    )
    .unwrap();

    registered.bridge(&["bridge", "--local"]);
    assert!(
        std::fs::read_to_string(registered.unit_file())
            .unwrap()
            .contains("StartLimitBurst=10")
    );
    assert!(!registered.enabled());
    assert_eq!(greeted(&registered.installed).await.1.starts_at_login, Some(false));
}
