//! Upgrading a host's daemon in place (US-2.5.3, D-46): a bridge newer than the running core stops that core and
//! starts its own, which adopts every holder, so no session ends. A core is never replaced by an older one, so two
//! Macs with different app versions never undo each other's upgrade. On Windows the bridge asks the old core to
//! restart over its pipe, and ends it only while that process still holds the lock (P-101).

use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::digest::sha256_file;
use crate::install::{BINARY_NAME, InstallLayout};
use crate::run_dir::RunDir;

/// How long a core has to exit after it is asked to.
const STOP_TIMEOUT: Duration = Duration::from_secs(5);

/// The core holding `run/core.lock`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunningCore {
    /// Its process.
    pub pid: i32,
    /// Its version, from the lock file or, for an E1 core, its executable.
    pub version: Option<String>,
    /// Its executable, when the OS says.
    pub executable: Option<PathBuf>,
}

/// The contents of `core.lock`: the PID, then from E2 the version and the binary's SHA-256.
pub fn lock_contents(pid: u32, version: &str, sha256: &str) -> String {
    format!("{pid}\n{version}\n{sha256}\n")
}

/// The core that holds the lock, or `None` when no core runs.
pub fn running_core(run: &RunDir) -> Option<RunningCore> {
    let mut file = File::open(run.core_lock()).ok()?;
    if !crate::lock::is_locked(&file) {
        return None;
    }
    let mut text = String::new();
    file.read_to_string(&mut text).ok()?;
    let mut lines = text.lines();
    let pid = lines.next()?.trim().parse().ok()?;
    let executable = executable_of(pid);
    let version = lines
        .next()
        .map(|line| line.trim().to_owned())
        .filter(|line| !line.is_empty())
        .or_else(|| {
            executable
                .as_deref()
                .filter(|binary| trustworthy(binary))
                .and_then(version_of)
        });
    Some(RunningCore {
        pid,
        version,
        executable,
    })
}

/// Whether `running` should give way to a core of version `own`: only when it is strictly older. A pre-release
/// (`0.3.0-dev`) is older than its release, and a version that cannot be read is never replaced.
pub fn should_replace(running: Option<&str>, own: &str) -> bool {
    match (running.and_then(version_key), version_key(own)) {
        (Some(running), Some(own)) => running < own,
        _ => false,
    }
}

/// Holds `run/upgrade.lock`, so one bridge at a time decides to replace the core and stops it (US-2.5.3); waits while
/// another bridge holds it. The lock is released when the file is dropped.
pub fn lock_upgrades(run: &RunDir) -> io::Result<File> {
    let mut options = std::fs::OpenOptions::new();
    options.create(true).truncate(false).write(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let file = options.open(run.upgrade_lock())?;
    crate::lock::lock_exclusive(&file)?;
    Ok(file)
}

/// Stops the running core so a newer one can take over. Refuses a process whose executable lies outside this
/// install's `versions/`, as given or with every symbolic link resolved, as the OS reports it, so a stale PID never
/// gets another program killed, and stops nothing once another process
/// holds the core's lock: a newer core already took over. Holders keep running.
pub fn stop_core(core: &RunningCore, layout: &InstallLayout, run: &RunDir) -> io::Result<()> {
    let versions = std::fs::canonicalize(&layout.versions).unwrap_or_else(|_| layout.versions.clone());
    if let Some(executable) = &core.executable
        && !in_folder(executable, &versions)
        && !in_folder(executable, &layout.versions)
    {
        return Err(io::Error::other(format!(
            "the core's executable {} is not in this install",
            executable.display()
        )));
    }
    if !holds_lock(run, core.pid) {
        return Ok(());
    }
    ask_to_stop(layout, run);
    if wait_unlocked(run, Duration::from_millis(200)) {
        return Ok(());
    }
    platform::force_stop(core.pid, run)
}

/// Whether `path` lies inside `folder`; on Windows without regard to case or the `\\?\` prefix.
fn in_folder(path: &Path, folder: &Path) -> bool {
    if cfg!(windows) {
        let plain = |path: &Path| {
            let text = path.to_string_lossy().to_lowercase();
            text.strip_prefix(r"\\?\").map_or_else(|| text.clone(), str::to_owned)
        };
        let folder = plain(folder);
        return plain(path).starts_with(&format!("{}\\", folder.trim_end_matches('\\')));
    }
    path.starts_with(folder)
}

/// Asks the core's service manager to stop it: its systemd unit, OpenRC service or LaunchAgent on Unix, the core itself over its
/// pipe on Windows, where nothing else can ask a process with no console or window.
#[cfg(unix)]
fn ask_to_stop(layout: &InstallLayout, _run: &RunDir) {
    match crate::registration::find(&layout.root).filter(crate::registration::Registration::is_registered) {
        Some(service) => service.stop(),
        None => crate::service::stop_unit(&layout.root),
    }
    crate::launchd::stop_agent(&layout.root);
}

/// Asks the core to restart, as Restart daemon does (US-3.3.2): it ends, and every holder keeps running. The request
/// runs on a thread of its own with its own runtime, as the bridge calls this from inside its runtime.
#[cfg(windows)]
fn ask_to_stop(_layout: &InstallLayout, run: &RunDir) {
    let pipe = run.core_socket();
    std::thread::scope(|scope| {
        scope.spawn(|| {
            let Ok(runtime) = tokio::runtime::Builder::new_current_thread().enable_all().build() else {
                return;
            };
            runtime.block_on(async {
                let _ = tokio::time::timeout(STOP_TIMEOUT, request_restart(&pipe)).await;
            });
        });
    });
}

/// Says hello as an app would, then sends `restartDaemon` and waits for the core to answer or close.
#[cfg(windows)]
async fn request_restart(pipe: &Path) -> io::Result<()> {
    use tokio::io::AsyncWriteExt;
    use trc_protocol::frame::{self, FrameKind};
    use trc_protocol::{ClientMessage, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION};

    let stream = crate::ipc::connect(pipe).await?;
    if !crate::ipc::is_same_user(&stream) {
        return Err(io::Error::other("the core pipe is served by another user"));
    }
    let (read, mut write) = stream.into_split();
    let messages = [
        ClientMessage::Hello {
            min_proto: MIN_PROTOCOL_VERSION,
            max_proto: PROTOCOL_VERSION,
            app_version: format!("trcd {}", env!("CARGO_PKG_VERSION")),
            caps: Vec::new(),
            desktop: None,
        },
        ClientMessage::RestartDaemon { request_id: 1 },
    ];
    for message in &messages {
        let payload = serde_json::to_vec(message).map_err(io::Error::other)?;
        let encoded = frame::encode(FrameKind::Control, 0, &payload).map_err(io::Error::other)?;
        write.write_all(&encoded).await?;
    }
    let mut reader = crate::frame_io::FrameReader::new(read);
    while reader.next().await?.is_some() {}
    Ok(())
}

#[cfg(unix)]
mod platform {
    use std::io;

    use rustix::process::{Pid, Signal};

    use super::{STOP_TIMEOUT, holds_lock, wait_unlocked};
    use crate::run_dir::RunDir;

    /// Sends SIGTERM, then SIGKILL, each only while `pid` still holds the lock.
    pub fn force_stop(pid: i32, run: &RunDir) -> io::Result<()> {
        let process = Pid::from_raw(pid).ok_or_else(|| io::Error::other("the core's PID is not valid"))?;
        for signal in [Signal::TERM, Signal::KILL] {
            if !holds_lock(run, pid) {
                return Ok(());
            }
            let _ = rustix::process::kill_process(process, signal);
            if wait_unlocked(run, STOP_TIMEOUT) {
                return Ok(());
            }
        }
        Err(io::Error::other("the core did not stop"))
    }
}

#[cfg(windows)]
mod platform {
    use std::io;

    use super::{STOP_TIMEOUT, holds_lock, wait_unlocked};
    use crate::run_dir::RunDir;

    /// Waits for the core it asked to restart, then ends it only while `pid` still holds the lock.
    pub fn force_stop(pid: i32, run: &RunDir) -> io::Result<()> {
        if wait_unlocked(run, STOP_TIMEOUT) {
            return Ok(());
        }
        if holds_lock(run, pid) {
            let pid = u32::try_from(pid).map_err(|_| io::Error::other("the core's PID is not valid"))?;
            crate::win::process::terminate(pid, 1)?;
            if wait_unlocked(run, STOP_TIMEOUT) {
                return Ok(());
            }
        }
        if holds_lock(run, pid) {
            return Err(io::Error::other("the core did not stop"));
        }
        Ok(())
    }
}

/// The binary a new core should run: this one, unless a newer version is installed beside it whose checksum still
/// matches its folder's name, so starting a core never downgrades the daemon (US-1.4.6).
pub fn newest_core_binary(layout: &InstallLayout) -> PathBuf {
    let own = env!("CARGO_PKG_VERSION");
    let Ok(entries) = std::fs::read_dir(&layout.versions) else {
        return layout.binary.clone();
    };
    let newest = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path().join(BINARY_NAME))
        .filter(|binary| binary != &layout.binary && binary.is_file() && trustworthy(binary))
        .filter_map(|binary| version_of(&binary).map(|version| (binary, version)))
        .filter(|(_, version)| should_replace(Some(own), version))
        .max_by(|(_, a), (_, b)| version_key(a).cmp(&version_key(b)));
    newest.map_or_else(|| layout.binary.clone(), |(binary, _)| binary)
}

/// Whether another installed binary may be run, even just for `--version`: it passes the integrity check that every
/// other subcommand runs on itself (SEC-04.4), and its SHA-256 still matches its folder's name, `versions/<sha256>/`,
/// as when the app verified it (SEC-04.3). `--version` answers before that check, so this is its only guard. The
/// bootstrap holds installed versions to the same rules when it lists them.
pub fn trustworthy(binary: &Path) -> bool {
    let Ok(user) = crate::user::current() else {
        return false;
    };
    let intact = InstallLayout::from_binary(binary)
        .and_then(|layout| layout.check_integrity(&user))
        .is_ok();
    let named = binary.parent().and_then(Path::file_name).and_then(|name| name.to_str());
    intact && named.is_some_and(|name| sha256_file(binary).is_ok_and(|sha| sha == name))
}

/// Whether the core that holds the lock is still process `pid`.
fn holds_lock(run: &RunDir, pid: i32) -> bool {
    running_core(run).is_some_and(|core| core.pid == pid)
}

/// Waits until no core holds the lock.
fn wait_unlocked(run: &RunDir, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    loop {
        if running_core(run).is_none() {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// The executable of a process, from `/proc` on Linux.
#[cfg(target_os = "linux")]
fn executable_of(pid: i32) -> Option<PathBuf> {
    std::fs::read_link(format!("/proc/{pid}/exe")).ok()
}

/// The executable of a process, from `proc_pidpath` on macOS.
#[cfg(target_os = "macos")]
fn executable_of(pid: i32) -> Option<PathBuf> {
    use std::os::unix::ffi::OsStrExt;

    let mut buffer = vec![0_u8; 4 * 1024];
    let size = u32::try_from(buffer.len()).ok()?;
    // SAFETY: `buffer` is writable for `size` bytes, the most `proc_pidpath` writes; it returns the length written.
    let written = unsafe { libc::proc_pidpath(pid, buffer.as_mut_ptr().cast(), size) };
    let length = usize::try_from(written).ok().filter(|length| *length > 0)?;
    let path = std::ffi::OsStr::from_bytes(buffer.get(..length)?);
    Some(PathBuf::from(path))
}

/// The executable of a process, from Windows.
#[cfg(windows)]
fn executable_of(pid: i32) -> Option<PathBuf> {
    crate::win::process::executable_of(u32::try_from(pid).ok()?)
}

/// The version an installed binary reports through `trcd --version`: `trcd <version> <sha256>`.
pub fn version_of(binary: &Path) -> Option<String> {
    let mut command = Command::new(binary);
    command.arg("--version").stdin(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(
        &mut command,
        windows_sys::Win32::System::Threading::CREATE_NO_WINDOW,
    );
    let output = command.output().ok()?;
    let text = String::from_utf8(output.stdout).ok()?;
    let mut words = text.split_whitespace();
    (words.next() == Some("trcd"))
        .then(|| words.next().map(str::to_owned))
        .flatten()
}

/// Orders versions: the numeric parts, then a release above its pre-releases.
fn version_key(version: &str) -> Option<(Vec<u64>, bool)> {
    let (numbers, pre_release) = match version.split_once('-') {
        Some((numbers, _)) => (numbers, true),
        None => (version, false),
    };
    let parts: Option<Vec<u64>> = numbers.split('.').map(|part| part.parse().ok()).collect();
    let mut parts = parts?;
    while parts.last() == Some(&0) {
        parts.pop();
    }
    Some((parts, !pre_release))
}

#[cfg(all(test, windows))]
mod windows_tests {
    use std::io::Write;

    use super::*;

    #[test]
    fn orders_versions_and_finds_paths_in_the_install_without_regard_to_case() {
        assert!(should_replace(Some("0.7.0"), "0.8.0"));
        assert!(!should_replace(Some("0.8.0"), "0.8.0-dev"));
        assert!(in_folder(
            Path::new(r"\\?\C:\Accounts\U\.trc\versions\ab\trcd.exe"),
            Path::new(r"c:\accounts\u\.trc\versions")
        ));
        assert!(!in_folder(
            Path::new(r"C:\Accounts\U\.trc\versions2\trcd.exe"),
            Path::new(r"C:\Accounts\U\.trc\versions")
        ));
    }

    #[test]
    fn reads_the_core_from_a_lock_only_while_it_is_held() {
        let user = crate::user::current().unwrap();
        let root = crate::test_support::temp_dir("upgrade-lock");
        let run = RunDir::for_root(&root, &user);
        std::fs::create_dir_all(&run.dir).unwrap();
        let mut held = File::create(run.core_lock()).unwrap();
        held.write_all(lock_contents(std::process::id(), "0.8.0", "ab").as_bytes())
            .unwrap();
        assert_eq!(running_core(&run), None);
        assert!(crate::lock::try_lock_exclusive(&held).unwrap());
        let core = running_core(&run).unwrap();
        assert_eq!(core.pid, i32::try_from(std::process::id()).unwrap());
        assert_eq!(core.version.as_deref(), Some("0.8.0"));
        assert!(core.executable.is_some());
        drop(held);
        assert!(wait_unlocked(&run, Duration::from_millis(200)));
    }
}

#[cfg(all(test, unix))]
mod tests {
    use std::io::Write;
    use std::os::unix::fs::PermissionsExt;

    use rustix::fs::FlockOperation;
    use rustix::process::Pid;

    use super::*;
    use crate::test_support::temp_dir;

    #[test]
    fn finds_the_executable_of_a_running_process() {
        let pid = i32::try_from(std::process::id()).unwrap();
        let found = executable_of(pid).and_then(|path| path.canonicalize().ok());
        let expected = std::env::current_exe().unwrap().canonicalize().unwrap();
        assert_eq!(found, Some(expected));
        assert_eq!(executable_of(i32::MAX), None);
    }

    #[test]
    fn replaces_only_a_strictly_older_core_d_46() {
        assert!(should_replace(Some("0.2.0"), "0.3.0"));
        assert!(should_replace(Some("0.2.0"), "0.3.0-dev"));
        assert!(should_replace(Some("0.3.0-dev"), "0.3.0"));
        assert!(should_replace(Some("0.9.9"), "0.10.0"));
        assert!(!should_replace(Some("0.3.0"), "0.3.0"));
        assert!(!should_replace(Some("0.3.0"), "0.3.0-dev"));
        assert!(!should_replace(Some("0.4.0"), "0.3.0"));
        assert!(!should_replace(Some("0.3"), "0.3.0"));
    }

    #[test]
    fn never_replaces_a_core_whose_version_is_unknown() {
        assert!(!should_replace(None, "9.0.0"));
        assert!(!should_replace(Some("garbage"), "9.0.0"));
    }

    #[test]
    fn writes_the_pid_version_and_checksum() {
        assert_eq!(lock_contents(42, "0.3.0", "ab"), "42\n0.3.0\nab\n");
    }

    /// An install root around this build's binary, an empty file at `versions/own/trcd`.
    fn install(label: &str) -> InstallLayout {
        let version_dir = temp_dir(label).join("versions").join("own");
        std::fs::create_dir_all(&version_dir).unwrap();
        let binary = version_dir.join("trcd");
        std::fs::write(&binary, "").unwrap();
        InstallLayout::from_binary(&binary).unwrap()
    }

    /// Installs a binary that reports `version` in `versions/<folder>/`, or in a folder named by its SHA-256.
    fn install_version(layout: &InstallLayout, version: &str, folder: Option<&str>) -> PathBuf {
        let staging = layout.versions.join("staging");
        std::fs::create_dir_all(&staging).unwrap();
        let binary = staging.join("trcd");
        std::fs::write(&binary, format!("#!/bin/sh\necho trcd {version} x\n")).unwrap();
        std::fs::set_permissions(&binary, std::fs::Permissions::from_mode(0o700)).unwrap();
        let name = folder.map_or_else(|| sha256_file(&binary).unwrap(), str::to_owned);
        let dir = layout.versions.join(name);
        std::fs::rename(&staging, &dir).unwrap();
        dir.join("trcd")
    }

    fn alive(child: &std::process::Child) -> bool {
        let pid = Pid::from_raw(i32::try_from(child.id()).unwrap()).unwrap();
        rustix::process::test_kill_process(pid).is_ok()
    }

    fn sleeper() -> std::process::Child {
        Command::new("sleep").arg("30").spawn().unwrap()
    }

    /// Holds `core.lock` in `run` as a core would, naming `pid`.
    fn hold_lock(run: &RunDir, contents: &str) -> File {
        std::fs::create_dir_all(&run.dir).unwrap();
        let mut file = File::create(run.core_lock()).unwrap();
        rustix::fs::flock(&file, FlockOperation::NonBlockingLockExclusive).unwrap();
        file.write_all(contents.as_bytes()).unwrap();
        file
    }

    #[test]
    fn runs_a_newer_installed_core_that_is_intact_and_named_by_its_checksum_sec_04_3() {
        let layout = install("newest");
        let newer = install_version(&layout, "99.0.0", None);
        assert_eq!(newest_core_binary(&layout), newer);
    }

    #[test]
    fn never_runs_a_binary_whose_folder_does_not_name_its_checksum() {
        for folder in ["not-its-checksum", ".staging.12345"] {
            let layout = install("misnamed");
            install_version(&layout, "99.0.0", Some(folder));
            assert_eq!(newest_core_binary(&layout), layout.binary, "{folder}");
        }
    }

    #[test]
    fn never_runs_a_binary_others_could_have_changed_sec_04_4() {
        let layout = install("writable");
        let newer = install_version(&layout, "99.0.0", None);
        std::fs::set_permissions(&newer, std::fs::Permissions::from_mode(0o720)).unwrap();
        assert_eq!(newest_core_binary(&layout), layout.binary);
    }

    #[test]
    fn refuses_to_stop_a_process_outside_this_install() {
        let layout = install("foreign");
        let run = RunDir {
            dir: layout.root.join("run"),
        };
        let mut process = sleeper();
        let core = RunningCore {
            pid: i32::try_from(process.id()).unwrap(),
            version: Some("0.1.0".into()),
            executable: Some("/bin/sleep".into()),
        };
        assert!(stop_core(&core, &layout, &run).is_err());
        assert!(alive(&process));
        process.kill().unwrap();
        process.wait().unwrap();
    }

    #[test]
    fn leaves_a_stale_pid_alone_once_another_core_holds_the_lock() {
        let layout = install("stale");
        let run = RunDir {
            dir: layout.root.join("run"),
        };
        let _lock = hold_lock(&run, &lock_contents(std::process::id(), "9.0.0", "x"));
        let mut stale = sleeper();
        let core = RunningCore {
            pid: i32::try_from(stale.id()).unwrap(),
            version: Some("0.1.0".into()),
            executable: None,
        };
        assert!(stop_core(&core, &layout, &run).is_ok());
        assert!(alive(&stale));
        stale.kill().unwrap();
        stale.wait().unwrap();
    }

    #[test]
    fn reads_no_core_from_a_lock_it_cannot_parse() {
        let run = RunDir {
            dir: temp_dir("garbage").join("run"),
        };
        let _lock = hold_lock(&run, "garbage");
        assert_eq!(running_core(&run), None);
    }

    #[test]
    fn lets_one_bridge_at_a_time_replace_the_core() {
        let run = RunDir {
            dir: temp_dir("upgrade-lock").join("run"),
        };
        std::fs::create_dir_all(&run.dir).unwrap();
        let held = lock_upgrades(&run).unwrap();
        let other = File::open(run.dir.join("upgrade.lock")).unwrap();
        assert!(rustix::fs::flock(&other, FlockOperation::NonBlockingLockExclusive).is_err());
        drop(held);
        let started = std::time::Instant::now();
        while rustix::fs::flock(&other, FlockOperation::NonBlockingLockExclusive).is_err() {
            assert!(
                started.elapsed() < std::time::Duration::from_secs(5),
                "the lock stayed held after its owner dropped it"
            );
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
    }
}
