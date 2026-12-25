//! Which way a bridge starts the core where a Linux desktop registered it, and what a registration that fails leaves
//! behind (US-7.2.1, US-2.4.3, P-128, P-147), against a stand-in for systemd that a test can make refuse. The real ones
//! run in `systemd.rs` and `openrc.rs`.
#![cfg(target_os = "linux")]

mod support;

use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};

use support::Installed;
use support::registered::{bootstrap, core_pid, create_session, greeted, pretend_older_core, running_session};
use trc_protocol::ServiceManager;
use trcd::service::root_hash8;

/// Answers what the daemon asks, writes down what it is told, and starts the core as the unit would.
const SYSTEMCTL: &str = r#"#!/bin/sh
shift
echo "$*" >> "$HOME/told"
case "$1" in
    show) case "$*" in *Version*) echo 260 ;; *) cat "$HOME/state" 2>/dev/null || echo inactive ;; esac ;;
    enable)
        [ ! -e "$HOME/refuse" ] || exit 1
        [ ! -e "$HOME/die" ] || { kill -KILL "$PPID"; exit 1; }
        mkdir -p "$HOME/.config/systemd/user/graphical-session.target.wants"
        ln -sf "../$2" "$HOME/.config/systemd/user/graphical-session.target.wants/$2" ;;
    disable) rm -f "$HOME/.config/systemd/user/graphical-session.target.wants/$2" ;;
    start) setsid "$TRCD" core --systemd >/dev/null 2>&1 & echo active > "$HOME/state" ;;
esac
"#;
const LOGINCTL: &str = "#!/bin/sh\ncat \"$HOME/linger\" 2>/dev/null || echo no\n";
const NO_ANSWER: &str = "#!/bin/sh\nexit 1\n";

/// An install on a desktop whose systemd is the stand-in.
struct Desktop(Installed);

impl Desktop {
    fn new() -> Self {
        let installed = Installed::new();
        for (name, script) in [
            ("systemctl", SYSTEMCTL),
            ("loginctl", LOGINCTL),
            ("busctl", NO_ANSWER),
            ("dbus-send", NO_ANSWER),
        ] {
            let program = installed.base.join("bin").join(name);
            std::fs::write(&program, script).unwrap();
            std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o700)).unwrap();
        }
        Self(installed)
    }

    fn bridge(&self, args: &[&str]) {
        let output = self.0.command(args).env("TRCD", &self.0.binary).output().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    }

    /// Has the app's bootstrap script do `command`, with `local` as the app sets it on This computer.
    fn bootstrap(&self, command: &str, local: bool) -> String {
        let mut shell = Command::new("/bin/sh");
        let path = format!("{}:/usr/bin:/bin", self.0.base.join("bin").display());
        shell.arg("-s").env_clear().env("HOME", &self.0.home).env("PATH", path);
        shell.env("TRCD", &self.0.binary);
        if local {
            shell.env("TRC_LOCAL", "1");
        }
        bootstrap(&self.0, &mut shell, command)
    }

    fn file(&self, name: &str) -> PathBuf {
        self.0.home.join(name)
    }

    fn unit_file(&self) -> PathBuf {
        self.file(&format!(
            ".config/systemd/user/trcd-login-{}.service",
            root_hash8(&self.0.root)
        ))
    }

    /// How often systemd was told to do `verb` to the unit.
    fn told(&self, verb: &str) -> usize {
        let told = std::fs::read_to_string(self.file("told")).unwrap_or_default();
        told.lines()
            .filter(|line| line.starts_with(&format!("{verb} ")))
            .count()
    }

    /// Kills the core and waits until it has let go of its socket and its lock, as the kernel resets the connection of a
    /// bridge that reaches a core on its way out.
    fn end_core(&self) {
        support::kill_matching(&format!("{} core", self.0.binary.display()));
        let lock = std::fs::File::open(self.0.root.join("run/core.lock")).unwrap();
        let deadline = Instant::now() + support::WAIT;
        while UnixStream::connect(self.0.core_socket()).is_ok() || trcd::lock::is_locked(&lock) {
            assert!(Instant::now() < deadline, "the core did not end");
            std::thread::sleep(Duration::from_millis(10));
        }
        let _ = std::fs::remove_file(self.file("state"));
    }
}

#[tokio::test]
async fn a_registration_that_fails_is_tried_again_until_the_daemon_starts_at_login_us_7_2_1() {
    let desktop = Desktop::new();
    std::fs::write(desktop.file("refuse"), "").unwrap();
    desktop.bridge(&["bridge", "--local"]);
    assert!(!desktop.unit_file().exists(), "an unregistered unit stayed");
    let service = greeted(&desktop.0).await.1;
    assert_eq!(
        (service.manager, service.starts_at_login),
        (ServiceManager::Detached, None)
    );

    std::fs::remove_file(desktop.file("refuse")).unwrap();
    desktop.bridge(&["bridge", "--local"]);
    assert_eq!(desktop.told("enable"), 2);
    let service = greeted(&desktop.0).await.1;
    assert_eq!(
        (service.manager, service.starts_at_login),
        (ServiceManager::Detached, Some(true)),
        "the core that ran before says that it starts at login now"
    );
}

#[tokio::test]
async fn a_registration_that_was_cut_short_is_taken_up_again_us_7_2_1() {
    let desktop = Desktop::new();
    desktop.bridge(&["bridge"]);
    std::fs::write(desktop.file("die"), "").unwrap();
    let cut = desktop.0.command(&["bridge", "--local"]).output().unwrap();
    assert!(
        !cut.status.success(),
        "the bridge was to end while systemd turned the unit on"
    );
    assert_eq!(greeted(&desktop.0).await.1.starts_at_login, None);

    std::fs::remove_file(desktop.file("die")).unwrap();
    desktop.bridge(&["bridge", "--local"]);
    assert_eq!(desktop.told("enable"), 2);
    assert_eq!(greeted(&desktop.0).await.1.starts_at_login, Some(true));

    desktop.bridge(&["bridge", "--local"]);
    assert_eq!(
        desktop.told("enable"),
        2,
        "a registered unit is left as the user has it"
    );
}

#[tokio::test]
async fn the_bootstrap_registers_the_daemon_on_this_computer_alone_and_removes_it_us_7_2_1_us_3_3_3() {
    let desktop = Desktop::new();
    // The bootstrap runs a version by its checksum, which only names its folder here.
    let versions = desktop.0.root.join("versions");
    std::fs::rename(versions.join("test"), versions.join("ab12")).unwrap();
    std::os::unix::fs::symlink("ab12", versions.join("test")).unwrap();

    assert!(desktop.bootstrap("RUN ab12", false).contains("n RUNNING"));
    assert!(!desktop.unit_file().exists(), "a host registers nothing (D-44)");
    assert!(desktop.bootstrap("RUN ab12", true).contains("n RUNNING"));
    assert!(desktop.unit_file().exists());
    assert_eq!(desktop.told("enable"), 1);

    assert!(desktop.bootstrap("REMOVE", true).contains("n REMOVED"));
    assert!(!desktop.unit_file().exists());
    assert_eq!(desktop.told("disable"), 1);
}

#[tokio::test]
async fn an_ssh_bridge_uses_the_registered_unit_only_where_its_sessions_outlive_the_connection_us_2_4_3() {
    let desktop = Desktop::new();
    desktop.bridge(&["bridge", "--local"]);
    assert_eq!(desktop.told("start"), 1);
    desktop.end_core();
    let unit = std::fs::read_to_string(desktop.unit_file()).unwrap();
    let older = unit.replace("/versions/test/", "/versions/older/");
    assert_ne!(older, unit);
    std::fs::write(desktop.unit_file(), older).unwrap();

    desktop.bridge(&["bridge"]);
    assert_eq!(
        std::fs::read_to_string(desktop.unit_file()).unwrap(),
        unit,
        "the next login would start the older core (US-1.4.6)"
    );
    assert_eq!(
        desktop.told("start"),
        1,
        "systemd would end the sessions with the ssh login"
    );
    assert_eq!(greeted(&desktop.0).await.1.manager, ServiceManager::Detached);
    desktop.end_core();

    std::fs::write(desktop.file("linger"), "yes\n").unwrap();
    desktop.bridge(&["bridge"]);
    assert_eq!(desktop.told("start"), 2);
}

#[tokio::test]
async fn an_upgrade_leaves_the_core_where_it_ran_and_ends_no_session_us_2_5_3() {
    let desktop = Desktop::new();
    desktop.bridge(&["bridge", "--local"]);
    let mut client = greeted(&desktop.0).await.0;
    let shell = create_session(&mut client).await;
    drop(client);
    for (started, args) in [(2, &["bridge", "--local"][..]), (3, &["bridge"])] {
        let old = pretend_older_core(&desktop.0);
        desktop.bridge(args);
        assert_eq!(desktop.told("start"), started, "{args:?}");
        assert_ne!(core_pid(&desktop.0), Some(old), "{args:?}");
        let mut client = greeted(&desktop.0).await.0;
        assert_eq!(running_session(&mut client).await.pid, Some(shell), "{args:?}");
    }
}
