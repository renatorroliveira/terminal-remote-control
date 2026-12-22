//! Registering a Linux desktop's own core with the user's service manager, so it starts at login and again after a
//! crash (US-7.2.1, P-119, P-128): a systemd user unit, or an OpenRC user service. Only This computer's bridge
//! registers one; a remote host keeps D-44's rules, but a bridge that finds a registered service there starts it, so
//! one install root never has a core started in two ways.

use std::io;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::time::Duration;

use rustix::fs::Mode;

use crate::service::{HostFacts, ServiceMode, probe, root_hash8, succeeds, succeeds_within};

/// How long the service manager may take to start or stop the core.
const CHANGE_TIMEOUT: Duration = Duration::from_secs(10);

/// The last line of a service file that is not turned on yet, so one a bridge was stopped over is not taken for one the user
/// turned off.
const NOT_ON_YET: &str = "# Not turned on yet.\n";

/// A service manager that can start the core at login.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Manager {
    /// The user's systemd instance.
    Systemd,
    /// The user's OpenRC session.
    OpenRc,
}

/// The core's service for one install root.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Registration {
    manager: Manager,
    /// `trcd-login-<hash8>`. The transient unit D-44 asks for is `trcd-<hash8>`: systemd starts none that has the name of a
    /// unit file, and turns on no file that has the name of a transient unit.
    name: String,
    file: PathBuf,
    /// What the manager makes where the service is turned on.
    link: PathBuf,
}

/// Whether a registered service starts the core of `root` at login, or the user turned it off; `None` where none is
/// registered. It asks the disk alone, whatever manager runs now.
pub fn starts_at_login(root: &Path) -> Option<bool> {
    let config = config_home()?;
    [Manager::Systemd, Manager::OpenRc]
        .map(|manager| Registration::new(manager, root, &config))
        .iter()
        .filter(|service| service.is_registered())
        .map(|service| std::fs::symlink_metadata(&service.link).is_ok())
        .reduce(|one, other| one || other)
}

/// The service for `root` with the manager that runs for this user, or `None` where neither does.
pub fn find(root: &Path) -> Option<Registration> {
    let manager = running_manager()?;
    Some(Registration::new(manager, root, &config_home()?))
}

fn running_manager() -> Option<Manager> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    if probe("systemctl", &["--user", "show", "--property=Version", "--value"]).is_some() {
        return Some(Manager::Systemd);
    }
    let runtime = std::env::var_os("XDG_RUNTIME_DIR")?;
    openrc_session(Path::new(&runtime)).then_some(Manager::OpenRc)
}

/// Whether the user's OpenRC session runs: it keeps its state in the runtime folder, while `rc-status --user` answers
/// without one.
fn openrc_session(runtime: &Path) -> bool {
    runtime.join("openrc/softlevel").is_file()
}

/// `XDG_CONFIG_HOME` where it is absolute, as the XDG specification asks, or `~/.config`; both managers read it.
fn config_home() -> Option<PathBuf> {
    std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|folder| folder.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| Path::new(&home).join(".config")))
}

impl Registration {
    fn new(manager: Manager, root: &Path, config: &Path) -> Self {
        let name = format!("trcd-login-{}", root_hash8(root));
        let (file, link) = match manager {
            Manager::Systemd => {
                let (units, unit) = (config.join("systemd/user"), format!("{name}.service"));
                (
                    units.join(&unit),
                    units.join("graphical-session.target.wants").join(unit),
                )
            }
            Manager::OpenRc => {
                let config = config.join("rc");
                (
                    config.join("init.d").join(&name),
                    config.join("runlevels/default").join(&name),
                )
            }
        };
        Self {
            manager,
            name,
            file,
            link,
        }
    }

    /// Whether the service is registered already, turned on or off by the user since.
    pub fn is_registered(&self) -> bool {
        std::fs::read_to_string(&self.file).is_ok_and(|text| !text.ends_with(NOT_ON_YET))
    }

    /// Registers the service to run `binary` at login, or points the registered one at it, and starts nothing. A
    /// service the user turned off stays off, as only a new one is turned on; so a new one that cannot be leaves nothing
    /// behind, and the next connection tries again.
    pub fn register(&self, binary: &Path, umask: Mode) -> io::Result<()> {
        let text = self.text(binary, umask)?;
        if self.is_registered() {
            let changed = self.write(&text)?;
            return if !changed || self.reload() {
                Ok(())
            } else {
                Err(self.refused("register"))
            };
        }
        self.write(&format!("{text}{NOT_ON_YET}"))?;
        if self.turn_on() && self.write(&text).is_ok() && self.reload() {
            return Ok(());
        }
        self.forget();
        Err(self.refused("register"))
    }

    fn turn_on(&self) -> bool {
        match self.manager {
            Manager::Systemd => succeeds_within("systemctl", &["--user", "enable", &self.unit()], CHANGE_TIMEOUT),
            Manager::OpenRc => succeeds_within("rc-update", &["--user", "add", &self.name, "default"], CHANGE_TIMEOUT),
        }
    }

    /// Has systemd read the file again; OpenRC reads it each time.
    fn reload(&self) -> bool {
        self.manager == Manager::OpenRc || succeeds_within("systemctl", &["--user", "daemon-reload"], CHANGE_TIMEOUT)
    }

    fn forget(&self) {
        let _ = std::fs::remove_file(&self.link);
        let _ = std::fs::remove_file(&self.file);
        self.reload();
    }

    /// Whether sessions outlive the ssh connection that made them when this service runs their core. OpenRC's leave the
    /// core's service, while systemd ends all of the user's units and scopes once their last login ends, unless
    /// lingering is on (US-2.4.3); a core it runs already serves all the same, as another one cannot start beside it.
    pub fn suits_ssh(&self, facts: impl FnOnce() -> HostFacts) -> bool {
        self.manager == Manager::OpenRc || self.is_running() || facts().mode() == ServiceMode::Systemd
    }

    /// Registers the service as [`Self::register`] does, and starts it now.
    pub fn start(&self, binary: &Path, umask: Mode) -> io::Result<()> {
        self.register(binary, umask)?;
        let started = match self.manager {
            Manager::Systemd => self.start_unit(),
            Manager::OpenRc => self.start_service(),
        };
        if started { Ok(()) } else { Err(self.refused("start")) }
    }

    /// Whether the manager runs the core, or is starting it again.
    pub fn is_running(&self) -> bool {
        match self.manager {
            Manager::Systemd => {
                let unit = self.unit();
                let state = probe(
                    "systemctl",
                    &["--user", "show", &unit, "--property=ActiveState", "--value"],
                );
                state.is_some_and(|state| matches!(state.trim(), "active" | "activating" | "reloading"))
            }
            Manager::OpenRc => succeeds("rc-service", &["--user", &self.name, "status"]),
        }
    }

    /// Stops the core and leaves it registered; its holders keep running.
    pub fn stop(&self) {
        let _ = match self.manager {
            Manager::Systemd => succeeds_within("systemctl", &["--user", "stop", &self.unit()], CHANGE_TIMEOUT),
            Manager::OpenRc => succeeds_within("rc-service", &["--user", &self.name, "stop"], CHANGE_TIMEOUT),
        };
    }

    fn unit(&self) -> String {
        format!("{}.service", self.name)
    }

    fn refused(&self, action: &str) -> io::Error {
        io::Error::other(format!("{} did not {action} the core", self.manager.name()))
    }

    /// `reset-failed` clears the count of an earlier crash loop, after which systemd refuses to start the unit.
    fn start_unit(&self) -> bool {
        let unit = self.unit();
        succeeds("systemctl", &["--user", "reset-failed", &unit]);
        succeeds_within("systemctl", &["--user", "start", &unit], CHANGE_TIMEOUT)
    }

    /// `zap` forgets a service whose supervisor was killed, which OpenRC otherwise still counts as started and so does
    /// not start (docs/known-issues/openrc).
    fn start_service(&self) -> bool {
        if self.is_running() {
            return true;
        }
        succeeds("rc-service", &["--user", &self.name, "zap"]);
        succeeds_within("rc-service", &["--user", &self.name, "start"], CHANGE_TIMEOUT)
    }

    fn text(&self, binary: &Path, umask: Mode) -> io::Result<String> {
        let binary = binary
            .to_str()
            .ok_or_else(|| io::Error::other("the install location is not valid UTF-8"))?;
        match self.manager {
            Manager::Systemd => Ok(unit_text(binary, umask)),
            Manager::OpenRc => script_text(binary, umask),
        }
    }

    /// Writes the file unless it says so already, and returns whether it changed. OpenRC runs its file, so that one is
    /// executable.
    fn write(&self, text: &str) -> io::Result<bool> {
        if std::fs::read_to_string(&self.file).is_ok_and(|written| written == text) {
            return Ok(false);
        }
        let folder = self.file.parent().ok_or(io::ErrorKind::NotFound)?;
        std::fs::create_dir_all(folder)?;
        let mode = if self.manager == Manager::OpenRc { 0o700 } else { 0o600 };
        let temporary = folder.join(format!(".{}.{}.new", self.name, std::process::id()));
        let written = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .mode(mode)
            .open(&temporary)
            .and_then(|mut file| io::Write::write_all(&mut file, text.as_bytes()))
            .and_then(|()| std::fs::rename(&temporary, &self.file));
        if written.is_err() {
            let _ = std::fs::remove_file(&temporary);
        }
        written.map(|()| true)
    }
}

impl Manager {
    fn name(self) -> &'static str {
        match self {
            Self::Systemd => "systemd",
            Self::OpenRc => "OpenRC",
        }
    }
}

/// The systemd unit: as D-44's transient one, but started with the graphical session. Every login reaches
/// `default.target`, one over ssh included, whose end then takes the sessions along (US-2.4.3); GNOME and KDE Plasma
/// reach `graphical-session.target`.
fn unit_text(binary: &str, umask: Mode) -> String {
    format!(
        "# Written by Terminal Remote Control for the sessions of this computer; Remove daemon deletes it.\n\
         [Unit]\nDescription=Terminal Remote Control daemon\nStartLimitIntervalSec=60\nStartLimitBurst=10\n\n\
         [Service]\nExecStart={} core --systemd\nWorkingDirectory=/\nUMask={:04o}\n\
         Restart=on-failure\nRestartSec=1\nRestartPreventExitStatus=75 78\nKillMode=process\n\n\
         [Install]\nWantedBy=graphical-session.target\n",
        systemd_quoted(binary),
        umask.bits()
    )
}

/// A word of a unit's command line: quoted, with systemd's specifiers and variables taken literally.
fn systemd_quoted(word: &str) -> String {
    let escaped = word
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('%', "%%")
        .replace('$', "$$");
    format!("\"{escaped}\"")
}

/// The OpenRC service. `supervise-daemon` starts a core again whatever its exit status, one that refused to start
/// included, so it gives up after 10 restarts in two minutes, as each may wait 5 s for another core's lock first; the
/// next bridge starts it again.
fn script_text(binary: &str, umask: Mode) -> io::Result<String> {
    if !binary.chars().all(plain_in_script) {
        return Err(io::Error::other(
            "OpenRC cannot run a daemon whose path has spaces or special characters",
        ));
    }
    Ok(format!(
        "#!/sbin/openrc-run\n\
         # Written by Terminal Remote Control for the sessions of this computer; Remove daemon deletes it.\n\
         description=\"Terminal Remote Control daemon\"\nsupervisor=supervise-daemon\ncommand={binary}\n\
         command_args=\"core --openrc\"\ndirectory=/\numask={:04o}\n\
         respawn_delay=1\nrespawn_max=10\nrespawn_period=120\n",
        umask.bits()
    ))
}

/// Whether OpenRC, which evaluates the command as shell text more than once, leaves the character alone.
fn plain_in_script(character: char) -> bool {
    character.is_ascii_alphanumeric() || "/._-+@:,".contains(character)
}

#[cfg(test)]
mod tests {
    use super::*;

    const BINARY: &str = "/home/me/.trc/versions/ab12/trcd";
    const UMASK: Mode = Mode::from_raw_mode(0o022);

    fn scratch(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("trc-registration-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn names_the_service_after_the_root_where_each_manager_looks() {
        let root = Path::new("/home/me/.trc");
        let config = Path::new("/home/me/.config");
        let name = format!("trcd-login-{}", root_hash8(root));
        assert_ne!(
            format!("{name}.service"),
            crate::service::unit_name(root),
            "D-44's unit"
        );
        assert_eq!(
            Registration::new(Manager::Systemd, root, config).file,
            config.join(format!("systemd/user/{name}.service"))
        );
        assert_eq!(
            Registration::new(Manager::OpenRc, root, config).file,
            config.join(format!("rc/init.d/{name}"))
        );
    }

    #[test]
    fn the_unit_starts_at_login_restarts_after_a_crash_and_never_ends_holders_us_7_2_1() {
        let text = unit_text(BINARY, UMASK);
        for line in [
            "ExecStart=\"/home/me/.trc/versions/ab12/trcd\" core --systemd",
            "WantedBy=graphical-session.target",
            "Restart=on-failure",
            "RestartPreventExitStatus=75 78",
            "KillMode=process",
            "UMask=0022",
        ] {
            assert!(text.lines().any(|written| written == line), "{line} in {text}");
        }
    }

    #[test]
    fn a_unit_takes_a_path_literally() {
        assert_eq!(
            systemd_quoted(r#"/home/a b/100%/$x/"q"\trcd"#),
            r#""/home/a b/100%%/$$x/\"q\"\\trcd""#
        );
    }

    #[test]
    fn the_openrc_service_gives_up_on_a_core_that_keeps_refusing_to_start() {
        let text = script_text(BINARY, UMASK).unwrap();
        assert!(text.starts_with("#!/sbin/openrc-run\n"));
        for line in [
            "supervisor=supervise-daemon",
            "command=/home/me/.trc/versions/ab12/trcd",
            "command_args=\"core --openrc\"",
            "respawn_max=10",
            "respawn_period=120",
            "umask=0022",
        ] {
            assert!(text.lines().any(|written| written == line), "{line} in {text}");
        }
    }

    #[test]
    fn the_openrc_service_never_holds_a_path_a_shell_would_read_as_more() {
        for path in [
            "/home/a b/trcd",
            "/home/$(id)/trcd",
            "/home/a;b/trcd",
            "/home/a\nb/trcd",
        ] {
            assert!(script_text(path, UMASK).is_err(), "{path}");
        }
    }

    #[test]
    fn knows_an_openrc_session_by_its_state() {
        let runtime = scratch("session");
        assert!(!openrc_session(&runtime));
        std::fs::create_dir(runtime.join("openrc")).unwrap();
        std::fs::write(runtime.join("openrc/softlevel"), "default").unwrap();
        assert!(openrc_session(&runtime));
        std::fs::remove_dir_all(runtime).unwrap();
    }

    #[test]
    fn writes_its_file_once_private_to_the_user_and_leaves_nothing_else() {
        use std::os::unix::fs::PermissionsExt;

        let config = scratch("write");
        for (manager, mode) in [(Manager::Systemd, 0o600), (Manager::OpenRc, 0o700)] {
            let registration = Registration::new(manager, Path::new("/r"), &config);
            assert!(!registration.is_registered());
            assert!(registration.write("one").unwrap());
            assert!(!registration.write("one").unwrap());
            assert!(registration.write("two").unwrap());
            assert!(registration.is_registered());
            assert_eq!(std::fs::read_to_string(&registration.file).unwrap(), "two");
            assert_eq!(
                std::fs::metadata(&registration.file).unwrap().permissions().mode() & 0o777,
                mode
            );
            assert_eq!(
                std::fs::read_dir(registration.file.parent().unwrap()).unwrap().count(),
                1
            );
        }
        std::fs::remove_dir_all(config).unwrap();
    }
}
