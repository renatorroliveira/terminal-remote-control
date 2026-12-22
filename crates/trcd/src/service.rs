//! How the core runs on this host, which decides whether sessions outlive logout (US-2.4, D-44, S11).
//!
//! The app uses systemd only as the host already has it. With lingering on, or where logind ends a user's processes
//! at logout, the core runs as a transient user unit that systemd restarts after a crash, and each holder in its own
//! transient scope, outside the unit's control group. Otherwise the core runs detached, as in E1.

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use rustix::fs::Mode;
use sha2::{Digest, Sha256};

/// How long one probe of the host's systemd or logind may take.
const PROBE_TIMEOUT: Duration = Duration::from_secs(3);

/// What the host says about the user's systemd and logind.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct HostFacts {
    /// The user's systemd instance answers `systemctl --user`.
    pub user_manager: bool,
    /// logind keeps the user's systemd instance running without a login (`Linger=yes`).
    pub linger: bool,
    /// logind ends the user's processes when their login session ends (`KillUserProcesses=yes`, for this user).
    pub kill_user_processes: bool,
    /// This process is part of the user's systemd instance, as its units and all that a desktop starts are; what an ssh
    /// login starts is not.
    pub in_user_manager: bool,
}

/// How the core runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ServiceMode {
    /// A transient systemd user unit, restarted on failure, with holders in transient scopes.
    Systemd,
    /// Detached from the connection that started it, in its own session.
    Detached,
}

impl HostFacts {
    /// The mode D-44 picks: systemd when it keeps sessions longer than detaching would.
    pub fn mode(&self) -> ServiceMode {
        if self.user_manager && (self.linger || self.kill_user_processes) {
            ServiceMode::Systemd
        } else {
            ServiceMode::Detached
        }
    }

    /// Whether the host ends the sessions of a core like this process with the user's last login: once the last
    /// connection closes (US-2.4.4), or as they log out of a desktop (US-7.2.3). logind may end every process of theirs,
    /// and systemd stops their instance, with all that runs in it; lingering keeps both.
    pub fn sessions_end_at_logout(&self) -> bool {
        !self.linger && (self.kill_user_processes || self.in_user_manager)
    }
}

/// Asks the host's systemd and logind about `user`; a probe that fails or is missing counts as no.
pub fn read_host_facts(user: &str, uid: u32) -> HostFacts {
    if !cfg!(target_os = "linux") {
        return HostFacts::default();
    }
    let user_manager = probe("systemctl", &["--user", "show", "--property=Version", "--value"]).is_some();
    let linger = probe(
        "loginctl",
        &["show-user", &uid.to_string(), "--property=Linger", "--value"],
    )
    .is_some_and(|output| output.trim() == "yes");
    HostFacts {
        user_manager,
        linger,
        kill_user_processes: kills_user_processes(user),
        in_user_manager: std::fs::read_to_string("/proc/self/cgroup").is_ok_and(|groups| in_user_manager(&groups, uid)),
    }
}

/// Whether `/proc/self/cgroup` names a group of the user's systemd instance.
fn in_user_manager(groups: &str, uid: u32) -> bool {
    groups.contains(&format!("/user@{uid}.service/"))
}

/// The transient unit's name for an install root, so two install roots never share a core.
pub fn unit_name(root: &Path) -> String {
    format!("trcd-{}.service", root_hash8(root))
}

/// The first 8 hex digits of an install root's SHA-256, which name its systemd unit and its LaunchAgent, so two
/// install roots never share a core.
pub fn root_hash8(root: &Path) -> String {
    let digest = Sha256::digest(root.as_os_str().as_encoded_bytes());
    digest.iter().take(4).map(|byte| format!("{byte:02x}")).collect()
}

/// Starts `binary core --systemd` as a transient user unit restarted on failure, with the caller's umask and account
/// environment. A refused start (75: another core runs; 78: an untrusted install) is not retried.
pub fn start_unit(binary: &Path, root: &Path, umask: Mode) -> io::Result<()> {
    let status = Command::new("systemd-run")
        .args(unit_arguments(binary, root, umask, |name| std::env::var_os(name)))
        .current_dir("/")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()?;
    if status.success() {
        Ok(())
    } else {
        Err(io::Error::other(format!(
            "systemd-run did not start the core ({status})"
        )))
    }
}

/// The `systemd-run` arguments for the core's unit. Stopping or restarting the unit ends only the core
/// (`KillMode=process`), so a holder that had to start without its own scope outlives it too (US-2.5.2).
pub fn unit_arguments(
    binary: &Path,
    root: &Path,
    umask: Mode,
    env: impl Fn(&str) -> Option<OsString>,
) -> Vec<OsString> {
    let mut args: Vec<OsString> = ["--user", "--collect", "--quiet"].map(OsString::from).into();
    args.push(format!("--unit={}", unit_name(root)).into());
    for property in [
        "Restart=on-failure",
        "RestartSec=1",
        "RestartPreventExitStatus=75 78",
        "KillMode=process",
    ] {
        args.push(format!("--property={property}").into());
    }
    args.push(format!("--property=UMask={:04o}", umask.bits()).into());
    for name in ["HOME", "USER", "LOGNAME", "SHELL", "PATH"] {
        if let Some(value) = env(name) {
            let mut setting = OsString::from(format!("--setenv={name}="));
            setting.push(value);
            args.push(setting);
        }
    }
    args.extend(["--".into(), binary.into(), "core".into(), "--systemd".into()]);
    args
}

/// Whether systemd still runs the core's unit for `root`, or is restarting it after a crash: a new core then comes
/// up in it within a second, and starting another one elsewhere would leave the unit's core no lock to take.
pub fn unit_is_running(root: &Path) -> bool {
    probe(
        "systemctl",
        &["--user", "show", &unit_name(root), "--property=ActiveState", "--value"],
    )
    .is_some_and(|state| unit_running(&state))
}

/// Asks systemd to stop the core's unit for `root`, waiting no longer than a probe may, so a user manager that does
/// not answer never holds up an upgrade; a core still running is then signalled.
pub fn stop_unit(root: &Path) {
    let _ = probe("systemctl", &["--user", "stop", &unit_name(root)]);
}

/// What a core running as a unit needs to start holders in their own scopes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScopeLauncher {
    /// `systemd-run`, by absolute path, as holders start with an empty environment.
    pub program: PathBuf,
    /// The variables `systemd-run` needs to reach the user's systemd instance.
    pub env: Vec<(String, String)>,
}

impl ScopeLauncher {
    /// Finds `systemd-run` on `PATH` and the variables that lead it to the user's systemd instance.
    pub fn find() -> Option<Self> {
        let program = std::env::var_os("PATH")
            .into_iter()
            .flat_map(|path| std::env::split_paths(&path).collect::<Vec<_>>())
            .map(|dir| dir.join("systemd-run"))
            .find(|candidate| candidate.is_file())?;
        let env = ["XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"]
            .into_iter()
            .filter_map(|name| std::env::var(name).ok().map(|value| (name.to_owned(), value)))
            .collect();
        Some(Self { program, env })
    }

    /// The arguments that run `binary holder --socket <socket>` in a new transient scope named after the session.
    pub fn arguments(&self, session: &str, binary: &Path, socket: &Path) -> Vec<std::ffi::OsString> {
        let mut args: Vec<std::ffi::OsString> = ["--user", "--scope", "--collect", "--quiet"]
            .into_iter()
            .map(Into::into)
            .collect();
        args.push(format!("--unit=trcd-holder-{session}").into());
        args.push("--".into());
        args.push(binary.into());
        args.extend(["holder", "--socket"].into_iter().map(Into::into));
        args.push(socket.into());
        args
    }
}

/// Whether logind's `KillUserProcesses` applies to `user`, after `KillExcludeUsers` and `KillOnlyUsers`.
fn kills_user_processes(user: &str) -> bool {
    let kills = logind_property("KillUserProcesses").and_then(|output| parse_bool_property(&output));
    let excluded = logind_property("KillExcludeUsers").map(|output| parse_string_array(&output));
    let only = logind_property("KillOnlyUsers").map(|output| parse_string_array(&output));
    kill_applies(kills == Some(true), excluded.as_deref(), only.as_deref(), user)
}

/// Asks logind for a property with systemd's `busctl`, or with D-Bus' own tool where elogind stands in for logind and
/// systemd's are missing.
fn logind_property(name: &str) -> Option<String> {
    const LOGIND: [&str; 3] = [
        "org.freedesktop.login1",
        "/org/freedesktop/login1",
        "org.freedesktop.login1.Manager",
    ];
    let [service, path, interface] = LOGIND;
    probe("busctl", &["get-property", service, path, interface, name]).or_else(|| {
        let args = [
            "--system",
            "--print-reply",
            &format!("--dest={service}"),
            path,
            "org.freedesktop.DBus.Properties.Get",
            &format!("string:{interface}"),
            &format!("string:{name}"),
        ];
        probe("dbus-send", &args)
    })
}

fn kill_applies(kills: bool, excluded: Option<&[String]>, only: Option<&[String]>, user: &str) -> bool {
    let listed = |users: Option<&[String]>| users.is_some_and(|users| users.iter().any(|name| name == user));
    let restricted = only.is_some_and(|users| !users.is_empty());
    kills && !listed(excluded) && (!restricted || listed(only))
}

/// Parses a boolean, which `busctl get-property` ends with as `b true` and `dbus-send` as `variant boolean true`.
fn parse_bool_property(output: &str) -> Option<bool> {
    let mut words = output.split_whitespace().rev();
    match (words.next()?, words.next()?) {
        ("true", "b" | "boolean") => Some(true),
        ("false", "b" | "boolean") => Some(false),
        _ => None,
    }
}

/// Parses a string array, each string of which both tools quote, such as `as 2 "root" "bob"`.
fn parse_string_array(output: &str) -> Vec<String> {
    output.split('"').skip(1).step_by(2).map(str::to_owned).collect()
}

/// Whether a unit's `ActiveState` means it runs, or systemd is starting or restarting it.
fn unit_running(active_state: &str) -> bool {
    matches!(active_state.trim(), "active" | "activating" | "reloading")
}

/// Runs a probe and returns its standard output when it succeeds within [`PROBE_TIMEOUT`].
pub(crate) fn probe(program: &str, args: &[&str]) -> Option<String> {
    let mut child = spawn_probe(program, args, Stdio::piped())?;
    if !finished_within(&mut child, PROBE_TIMEOUT) {
        return None;
    }
    let mut output = String::new();
    std::io::Read::read_to_string(&mut child.stdout.take()?, &mut output).ok()?;
    Some(output)
}

/// Runs a command, discarding its output, and says whether it succeeded within [`PROBE_TIMEOUT`].
pub(crate) fn succeeds(program: &str, args: &[&str]) -> bool {
    succeeds_within(program, args, PROBE_TIMEOUT)
}

/// Runs a command, discarding its output, and says whether it succeeded within `timeout`.
pub(crate) fn succeeds_within(program: &str, args: &[&str], timeout: Duration) -> bool {
    spawn_probe(program, args, Stdio::null()).is_some_and(|mut child| finished_within(&mut child, timeout))
}

fn spawn_probe(program: &str, args: &[&str], stdout: Stdio) -> Option<std::process::Child> {
    Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(stdout)
        .stderr(Stdio::null())
        .spawn()
        .ok()
}

/// Waits for a command; one still running after `timeout` is killed, and counts as a failure.
fn finished_within(child: &mut std::process::Child, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Err(_) => return false,
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(10)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts(user_manager: bool, linger: bool, kill_user_processes: bool) -> HostFacts {
        HostFacts {
            user_manager,
            linger,
            kill_user_processes,
            in_user_manager: false,
        }
    }

    #[test]
    fn runs_under_systemd_with_lingering_or_where_logout_kills_d_44() {
        assert_eq!(facts(true, true, false).mode(), ServiceMode::Systemd);
        assert_eq!(facts(true, false, true).mode(), ServiceMode::Systemd);
        assert_eq!(facts(true, false, false).mode(), ServiceMode::Detached);
        assert_eq!(facts(false, true, true).mode(), ServiceMode::Detached);
    }

    #[test]
    fn reads_logind_as_systemd_or_as_dbus_tells_it_us_7_2_3() {
        let reply = "method return time=1.2 sender=:1.3 -> destination=:1.9 serial=7 reply_serial=2\n   variant       ";
        for (output, value) in [
            ("b true\n".to_owned(), Some(true)),
            ("b false\n".to_owned(), Some(false)),
            (format!("{reply}boolean true\n"), Some(true)),
            (format!("{reply}boolean false\n"), Some(false)),
            (String::new(), None),
            ("s \"true\"\n".to_owned(), None),
        ] {
            assert_eq!(parse_bool_property(&output), value, "{output}");
        }
        let users = format!("{reply}array [\n         string \"root\"\n         string \"bob\"\n      ]\n");
        assert_eq!(parse_string_array(&users), ["root", "bob"]);
        assert_eq!(parse_string_array("as 2 \"root\" \"bob\"\n"), ["root", "bob"]);
    }

    #[test]
    fn what_runs_in_the_user_s_systemd_instance_ends_with_it_unless_lingering_us_7_2_3() {
        let ends = |facts: HostFacts| {
            let inside = HostFacts {
                in_user_manager: true,
                ..facts
            };
            inside.sessions_end_at_logout()
        };
        assert!(ends(facts(true, false, false)));
        assert!(!ends(facts(true, true, true)));
        assert!(
            !facts(true, false, false).sessions_end_at_logout(),
            "an ssh login's core"
        );
    }

    #[test]
    fn knows_the_user_s_systemd_instance_by_the_control_group() {
        let slice = "/user.slice/user-1000.slice";
        for (group, inside) in [
            ("user@1000.service/app.slice/trcd-ab12cd34.service", true),
            ("user@1000.service/app.slice/app-gnome-trc.scope", true),
            ("session-4.scope", false),
            ("user@1001.service/app.slice/other.service", false),
        ] {
            assert_eq!(
                in_user_manager(&format!("0::{slice}/{group}\n"), 1000),
                inside,
                "{group}"
            );
        }
        assert!(!in_user_manager("0::/2\n", 1000), "elogind's");
    }

    #[test]
    fn sessions_end_at_logout_only_where_logout_kills_without_lingering_us_2_4_4() {
        assert!(facts(true, false, true).sessions_end_at_logout());
        assert!(facts(false, false, true).sessions_end_at_logout());
        assert!(!facts(true, true, true).sessions_end_at_logout());
        assert!(!facts(true, false, false).sessions_end_at_logout());
    }

    #[test]
    fn reads_busctl_properties() {
        assert_eq!(parse_bool_property("b true\n"), Some(true));
        assert_eq!(parse_bool_property("b false"), Some(false));
        assert_eq!(parse_bool_property("s \"x\""), None);
        assert_eq!(parse_string_array("as 2 \"root\" \"bob\"\n"), ["root", "bob"]);
        assert!(parse_string_array("as 0\n").is_empty());
    }

    #[test]
    fn applies_kill_user_processes_after_the_exclusions() {
        let users = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect::<Vec<_>>();
        let root = users(&["root"]);
        assert!(kill_applies(true, Some(&root), Some(&[]), "tester"));
        assert!(!kill_applies(true, Some(&root), Some(&[]), "root"));
        assert!(!kill_applies(true, None, Some(&users(&["alice"])), "tester"));
        assert!(kill_applies(true, None, Some(&users(&["tester"])), "tester"));
        assert!(!kill_applies(false, None, None, "tester"));
    }

    #[test]
    fn names_the_unit_after_the_install_root() {
        let name = unit_name(Path::new("/home/tester/.trc"));
        assert!(
            name.starts_with("trcd-") && name.ends_with(".service") && name.len() == 21,
            "{name}"
        );
        assert_ne!(name, unit_name(Path::new("/var/tmp/trc-1000")));
    }

    #[test]
    fn runs_the_core_unit_so_a_stop_or_restart_ends_only_the_core_us_2_5_2() {
        let env = |name: &str| (name == "HOME").then(|| std::ffi::OsString::from("/home/tester"));
        let args = unit_arguments(
            Path::new("/r/versions/x/trcd"),
            Path::new("/r"),
            Mode::from_raw_mode(0o022),
            env,
        );
        let text: Vec<String> = args.iter().map(|arg| arg.to_string_lossy().into_owned()).collect();
        assert!(text.contains(&"--property=KillMode=process".to_owned()), "{text:?}");
        assert!(text.contains(&"--property=UMask=0022".to_owned()), "{text:?}");
        assert!(text.contains(&"--setenv=HOME=/home/tester".to_owned()), "{text:?}");
        assert_eq!(
            text[text.len() - 4..],
            ["--", "/r/versions/x/trcd", "core", "--systemd"]
        );
    }

    #[test]
    fn knows_a_unit_that_systemd_is_restarting_from_one_that_is_gone() {
        assert!(unit_running("activating\n"));
        assert!(unit_running("active"));
        assert!(unit_running("reloading"));
        assert!(!unit_running("inactive\n"));
        assert!(!unit_running("failed"));
        assert!(!unit_running(""));
    }

    #[test]
    fn starts_a_holder_in_a_scope_named_after_its_session() {
        let launcher = ScopeLauncher {
            program: "/usr/bin/systemd-run".into(),
            env: vec![],
        };
        let args = launcher.arguments(
            "0123456789abcdef",
            Path::new("/r/versions/x/trcd"),
            Path::new("/r/run/holders/0123456789abcdef.sock"),
        );
        let text: Vec<String> = args.iter().map(|arg| arg.to_string_lossy().into_owned()).collect();
        assert_eq!(
            text,
            [
                "--user",
                "--scope",
                "--collect",
                "--quiet",
                "--unit=trcd-holder-0123456789abcdef",
                "--",
                "/r/versions/x/trcd",
                "holder",
                "--socket",
                "/r/run/holders/0123456789abcdef.sock"
            ]
        );
    }
}
