//! `trcd bootstrap`: This computer's install on Windows (US-6.2.1, P-101), the counterpart of `bootstrap.sh`, which
//! needs a POSIX shell Windows lacks. The app starts the `trcd.exe` bundled with it, sends `TRC_NONCE` and `TRC_ROOT`
//! as the script's first two lines would set them, and then speaks the same line protocol: every line for the app
//! starts with the nonce, and the app sends one command per line, `UPLOAD <size> <sha256> <version>` then exactly
//! `<size>` bytes, `RUN <sha256>`, `REMOVE` or `EXIT`. Errors are `ERROR <code> <detail>`, and a failed run leaves
//! nothing behind.
//!
//! The upload is the bundled `trcd.exe`, verified by its SHA-256 as on a remote host (SEC-04.2, SEC-04.3); the
//! pseudoconsole files beside the bootstrap are copied in with it and checked against the hashes pinned in this
//! binary. Nothing under the install location runs, or is even reported, unless it passes the integrity check every
//! subcommand runs (SEC-04.4). `RUN` makes this process the bridge, as `exec trcd bridge` does in the script.

use std::fs::File;
use std::io::{self, Read, Write};
use std::mem::ManuallyDrop;
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use crate::digest::sha256_file;
use crate::install::{BINARY_NAME, InstallError, InstallLayout};
use crate::private_dir::ensure_private_dir;
use crate::upgrade::{trustworthy, version_of};
use crate::user::UserId;

/// The files of Microsoft's pseudoconsole that run beside the binary (P-99), with their SHA-256 for this architecture.
#[cfg(target_arch = "x86_64")]
pub const COMPANIONS: [(&str, &str); 2] = [
    (
        "conpty.dll",
        "e971856f89748dc3b458125e9afdd79b5e9574a7c937676116d3cbbd3b71f492",
    ),
    (
        "OpenConsole.exe",
        "b17e48b07ef153b420f0a6e178bacd31fb4c3390e21ae746586213fc0719a775",
    ),
];
/// The files of Microsoft's pseudoconsole that run beside the binary (P-99), with their SHA-256 for this architecture.
#[cfg(target_arch = "aarch64")]
pub const COMPANIONS: [(&str, &str); 2] = [
    (
        "conpty.dll",
        "3608cef830a1c4fbbf3981594ad3f64ebe2df6db98fe43a48a4ca7d2875d8959",
    ),
    (
        "OpenConsole.exe",
        "c04334f450b5731930b63a28ac4da8a058367242dbcf2fb9b323ea25e5a23252",
    ),
];

/// How long an install waits for another one in the same location.
const LOCK_WAIT: Duration = Duration::from_secs(60);
/// The longest command line the bootstrap reads.
const MAX_LINE: usize = 8 * 1024;

/// A failure, as the app reads it: `ERROR <code> <detail>`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Failure {
    /// The error code the app knows (`root-unsafe`, `checksum-mismatch`, ...).
    pub code: &'static str,
    /// What went wrong, for the user.
    pub detail: String,
}

impl Failure {
    fn new(code: &'static str, detail: impl Into<String>) -> Self {
        Self {
            code,
            detail: detail.into(),
        }
    }
}

type Step<T> = Result<T, Failure>;

/// What the app asked for first.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Parameters {
    nonce: String,
    root: String,
}

/// Runs the bootstrap on this process's standard input and output; the process exit status is returned.
pub fn run() -> u8 {
    let stdin = io::stdin();
    // SAFETY: the standard input handle stays open for the process's life, and ManuallyDrop never closes it.
    let mut input = ManuallyDrop::new(unsafe { File::from_raw_handle(stdin.as_raw_handle()) });
    let mut output = io::stdout();
    let mut session = Session {
        input: &mut *input,
        output: &mut output,
        nonce: String::new(),
    };
    session.serve()
}

struct Session<'a> {
    input: &'a mut dyn Read,
    output: &'a mut dyn Write,
    nonce: String,
}

impl Session<'_> {
    fn serve(&mut self) -> u8 {
        let parameters = match self.parameters() {
            Ok(parameters) => parameters,
            Err(failure) => return self.fail(&failure),
        };
        self.nonce = parameters.nonce.clone();
        let user = match crate::user::current() {
            Ok(user) => user,
            Err(error) => return self.fail(&Failure::new("root-unusable", error.to_string())),
        };
        let root = match resolve_root(&parameters.root).and_then(|root| check_location(&root, &user).map(|()| root)) {
            Ok(root) => root,
            Err(failure) => return self.fail(&failure),
        };
        let arch = match std::env::consts::ARCH {
            "aarch64" => "arm64",
            other => other,
        };
        self.say(&format!(
            "HELLO os=Windows arch={arch} checksum=builtin installed={}",
            installed_versions(&root)
        ));
        loop {
            let Ok(line) = self.read_line() else {
                return 0;
            };
            let words: Vec<&str> = line.split(' ').collect();
            let result = match words.as_slice() {
                ["UPLOAD", size, sha256, version] => self.upload(&root, &user, size, sha256, version),
                ["RUN", sha256] => return self.run_bridge(&root, &user, sha256),
                ["REMOVE"] => self.remove(&root),
                ["EXIT"] => return 0,
                _ => Err(Failure::new("protocol", "unknown command")),
            };
            if let Err(failure) = result {
                return self.fail(&failure);
            }
        }
    }

    /// Reads `TRC_NONCE='…'` and `TRC_ROOT='…'`, the two lines the app puts before the script.
    fn parameters(&mut self) -> Step<Parameters> {
        let (mut nonce, mut root) = (None, None);
        while nonce.is_none() || root.is_none() {
            let line = self
                .read_line()
                .map_err(|_| Failure::new("protocol", "the parameters never arrived"))?;
            let Some((name, value)) = line.split_once('=') else {
                continue;
            };
            let value = unquote(value).ok_or_else(|| Failure::new("protocol", format!("{name} is not quoted")))?;
            match name {
                "TRC_NONCE" => nonce = Some(value),
                "TRC_ROOT" => root = Some(value),
                _ => {}
            }
        }
        let nonce = nonce.unwrap_or_default();
        if nonce.is_empty() || !nonce.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return Err(Failure::new("protocol", "the nonce is not hexadecimal"));
        }
        Ok(Parameters {
            nonce,
            root: root.unwrap_or_default(),
        })
    }

    fn upload(&mut self, root: &Path, user: &UserId, size: &str, sha256: &str, version: &str) -> Step<()> {
        let size: u64 = size
            .parse()
            .map_err(|_| Failure::new("protocol", format!("bad size {size}")))?;
        if !is_hex(sha256, 64) {
            return Err(Failure::new("protocol", "bad checksum"));
        }
        let mut install = Install::prepare(root, user)?;
        let _lock = install.lock()?;
        let staging = install.staging()?;
        self.say("PROGRESS receiving");
        let binary = staging.join(BINARY_NAME);
        let received = self.receive(&binary, size)?;
        if received != size {
            return Err(Failure::new(
                "short-upload",
                format!("received {received} of {size} bytes"),
            ));
        }
        self.say("PROGRESS verifying");
        if sha256_file(&binary).ok().as_deref() != Some(sha256) {
            return Err(Failure::new("checksum-mismatch", "the upload's SHA-256 does not match"));
        }
        copy_companions(&staging)?;
        self.say("PROGRESS testing");
        self_test(&binary, sha256)?;
        install.finish(&staging, sha256)?;
        self.say(&format!("INSTALLED {sha256} {version}"));
        Ok(())
    }

    /// Writes exactly `size` bytes of standard input to `path`; returns how many arrived.
    fn receive(&mut self, path: &Path, size: u64) -> Step<u64> {
        let mut file = File::create(path).map_err(|error| unusable(path, &error))?;
        let mut remaining = size;
        let mut buffer = vec![0_u8; 64 * 1024];
        while remaining > 0 {
            let wanted = usize::try_from(remaining.min(buffer.len() as u64)).unwrap_or(buffer.len());
            let read = match self.input.read(&mut buffer[..wanted]) {
                Ok(0) | Err(_) => break,
                Ok(read) => read,
            };
            file.write_all(&buffer[..read])
                .map_err(|error| unusable(path, &error))?;
            remaining -= read as u64;
        }
        file.sync_all().map_err(|error| unusable(path, &error))?;
        Ok(size - remaining)
    }

    /// Checks the installed daemon, says `RUNNING`, then serves as its bridge until either side closes.
    fn run_bridge(&mut self, root: &Path, user: &UserId, sha256: &str) -> u8 {
        if !is_hex(sha256, 64) {
            return self.fail(&Failure::new("protocol", "bad checksum"));
        }
        let binary = root.join("versions").join(sha256).join(BINARY_NAME);
        let Ok(binary) = std::fs::canonicalize(&binary)
            .map_err(drop)
            .and_then(|binary| if binary.is_file() { Ok(binary) } else { Err(()) })
        else {
            return self.fail(&Failure::new("not-installed", sha256.to_owned()));
        };
        let layout = match InstallLayout::from_binary(&binary).and_then(|layout| {
            layout.check_integrity(user)?;
            Ok(layout)
        }) {
            Ok(layout) => layout,
            Err(error) => return self.fail(&install_failure(&error)),
        };
        self.say("RUNNING");
        match crate::bridge::run(&layout, true) {
            Ok(()) => 0,
            Err(error) => {
                eprintln!("trcd: {error}");
                71
            }
        }
    }

    /// Removes the daemon (US-3.3.3, P-46): unregisters it from sign-in, ends its processes, then deletes only the
    /// entries TRC creates in the install location, and the location itself once it is empty.
    fn remove(&mut self, root: &Path) -> Step<()> {
        let root = &resolved_location(root);
        let _ = crate::autostart::unregister(root);
        if !root.is_dir() {
            self.say("REMOVED");
            return Ok(());
        }
        stop_processes(&root.join("versions"));
        for (kind, folder) in [
            ("run", "run"),
            ("versions", "versions"),
            ("sessions", "sessions"),
            ("shell-integration", "shell-integration"),
            ("logs", "logs"),
        ] {
            remove_owned(kind, &root.join(folder));
        }
        let _ = std::fs::remove_file(root.join("install.lock"));
        let _ = std::fs::remove_dir(root);
        let kept: Vec<String> = std::fs::read_dir(root)
            .map(|entries| {
                entries
                    .filter_map(Result::ok)
                    .map(|entry| entry.file_name().to_string_lossy().into_owned())
                    .collect()
            })
            .unwrap_or_default();
        if kept.is_empty() {
            self.say("REMOVED");
        } else {
            self.say(&format!("REMOVED kept={}", kept.join("/")));
        }
        Ok(())
    }

    /// One line of standard input, read a byte at a time so nothing after it is taken from the next reader.
    fn read_line(&mut self) -> io::Result<String> {
        let mut line = Vec::new();
        let mut byte = [0_u8; 1];
        loop {
            match self.input.read(&mut byte)? {
                0 if line.is_empty() => return Err(io::ErrorKind::UnexpectedEof.into()),
                0 => break,
                _ if byte[0] == b'\n' => break,
                _ if line.len() >= MAX_LINE => return Err(io::Error::other("line too long")),
                _ => line.push(byte[0]),
            }
        }
        if line.last() == Some(&b'\r') {
            line.pop();
        }
        String::from_utf8(line).map_err(io::Error::other)
    }

    fn say(&mut self, text: &str) {
        let _ = writeln!(self.output, "{} {text}", self.nonce);
        let _ = self.output.flush();
    }

    fn fail(&mut self, failure: &Failure) -> u8 {
        if self.nonce.is_empty() {
            eprintln!("trcd: {} {}", failure.code, failure.detail);
        } else {
            self.say(&format!("ERROR {} {}", failure.code, failure.detail));
        }
        1
    }
}

/// The value of a shell single-quoted word, `'a'\''b'`, as the app quotes its parameters.
fn unquote(value: &str) -> Option<String> {
    let mut text = String::new();
    let mut rest = value;
    while !rest.is_empty() {
        let inner = rest.strip_prefix('\'')?;
        let end = inner.find('\'')?;
        text.push_str(&inner[..end]);
        rest = &inner[end + 1..];
        if let Some(after) = rest.strip_prefix("\\'") {
            text.push('\'');
            rest = after;
        }
    }
    Some(text)
}

/// The install location as the app gave it: absolute, or under the profile folder with `~`.
fn resolve_root(root: &str) -> Step<PathBuf> {
    let unusable = || {
        Failure::new(
            "root-unusable",
            format!("the install location must be absolute: {root}"),
        )
    };
    let resolved = match root.strip_prefix('~') {
        Some(rest) if rest.is_empty() || rest.starts_with(['/', '\\']) => {
            let home = crate::win::account::profile_folder().ok_or_else(unusable)?;
            PathBuf::from(home).join(rest.trim_start_matches(['/', '\\']))
        }
        Some(_) => return Err(unusable()),
        None => PathBuf::from(root),
    };
    if !resolved.is_absolute() || resolved.parent().is_none() {
        return Err(unusable());
    }
    Ok(resolved)
}

/// Refuses a location another account could swap or change: a folder above it, or the location itself when it
/// exists, as the script's `check_parents` and `check_root` do.
fn check_location(root: &Path, user: &UserId) -> Step<()> {
    let parent = root
        .parent()
        .ok_or_else(|| Failure::new("root-unusable", "the install location cannot be a drive's root"))?;
    let parent = std::fs::canonicalize(parent).map_err(|_| {
        Failure::new(
            "root-unusable",
            format!("{} is missing or cannot be entered", parent.display()),
        )
    })?;
    crate::install::check_ancestors(&parent.join("probe"), user).map_err(|error| install_failure(&error))?;
    if root.exists() {
        crate::install::check_path(root, user).map_err(|error| install_failure(&error))?;
    }
    Ok(())
}

/// The install location as Windows resolves it, as the bridge registered it from its binary's path and as the
/// daemon's processes name their programs: a short (8.3) name or a junction above it would name another Run value
/// and match no process. A missing location keeps its name below its resolved parent, so its Run value still goes.
fn resolved_location(root: &Path) -> PathBuf {
    std::fs::canonicalize(root)
        .or_else(|_| match (root.parent(), root.file_name()) {
            (Some(parent), Some(name)) => std::fs::canonicalize(parent).map(|parent| parent.join(name)),
            _ => Err(io::ErrorKind::NotFound.into()),
        })
        .unwrap_or_else(|_| root.to_path_buf())
}

fn install_failure(error: &InstallError) -> Failure {
    match error {
        InstallError::Unreadable { .. } | InstallError::Layout(_) => Failure::new("root-unusable", error.to_string()),
        _ => Failure::new("root-unsafe", error.to_string()),
    }
}

fn unusable(path: &Path, error: &io::Error) -> Failure {
    Failure::new("root-unusable", format!("{}: {error}", path.display()))
}

fn is_hex(text: &str, length: usize) -> bool {
    text.len() == length && text.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

/// Every installed version that passes the integrity check, whose folder names its checksum and that answers
/// `--version`: `<sha256>:<version>` entries joined by commas, or `-`.
fn installed_versions(root: &Path) -> String {
    let Ok(entries) = std::fs::read_dir(root.join("versions")) else {
        return "-".into();
    };
    let list: Vec<String> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let sha256 = entry.file_name().to_str()?.to_owned();
            let binary = entry.path().join(BINARY_NAME);
            (is_hex(&sha256, 64) && binary.is_file() && trustworthy(&binary))
                .then(|| version_of(&binary).map(|version| format!("{sha256}:{version}")))
                .flatten()
        })
        .collect();
    if list.is_empty() { "-".into() } else { list.join(",") }
}

/// The install location being written: the folders it created, so a failure removes them again.
struct Install {
    root: PathBuf,
    versions: PathBuf,
    created_root: bool,
    created_versions: bool,
    staging: Option<PathBuf>,
}

impl Install {
    fn prepare(root: &Path, user: &UserId) -> Step<Self> {
        let created_root = !root.exists();
        ensure_private_dir(root, user).map_err(|error| unusable(root, &error))?;
        crate::install::check_path(root, user).map_err(|error| install_failure(&error))?;
        let versions = root.join("versions");
        let created_versions = !versions.exists();
        let install = Self {
            root: root.to_path_buf(),
            versions: versions.clone(),
            created_root,
            created_versions,
            staging: None,
        };
        std::fs::create_dir_all(&versions).map_err(|error| unusable(&versions, &error))?;
        crate::install::check_path(&versions, user).map_err(|error| install_failure(&error))?;
        Ok(install)
    }

    /// Holds `install.lock`, waiting while another install holds it.
    fn lock(&self) -> Step<File> {
        let path = self.root.join("install.lock");
        let file = std::fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(&path)
            .map_err(|error| unusable(&path, &error))?;
        let started = Instant::now();
        while !crate::lock::try_lock_exclusive(&file).map_err(|error| unusable(&path, &error))? {
            if started.elapsed() >= LOCK_WAIT {
                return Err(Failure::new(
                    "lock-busy",
                    format!("another install is running in {}", self.root.display()),
                ));
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        Ok(file)
    }

    fn staging(&mut self) -> Step<PathBuf> {
        let mut random = [0_u8; 6];
        crate::win::account::random_bytes(&mut random).map_err(|error| unusable(&self.versions, &error))?;
        let suffix: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
        let staging = self.versions.join(format!(".staging.{suffix}"));
        std::fs::create_dir(&staging).map_err(|error| unusable(&staging, &error))?;
        self.staging = Some(staging.clone());
        Ok(staging)
    }

    /// Moves the staged version to `versions/<sha256>`, or its files into that folder when it exists.
    fn finish(&mut self, staging: &Path, sha256: &str) -> Step<()> {
        let target = self.versions.join(sha256);
        if target.is_dir() {
            for entry in std::fs::read_dir(staging).map_err(|error| unusable(staging, &error))? {
                let entry = entry.map_err(|error| unusable(staging, &error))?;
                let destination = target.join(entry.file_name());
                crate::fsx::replace(&entry.path(), &destination).map_err(|error| unusable(&destination, &error))?;
            }
            let _ = std::fs::remove_dir(staging);
        } else {
            crate::fsx::replace(staging, &target).map_err(|error| unusable(&target, &error))?;
        }
        self.staging = None;
        self.created_root = false;
        self.created_versions = false;
        Ok(())
    }
}

impl Drop for Install {
    fn drop(&mut self) {
        if let Some(staging) = self.staging.take() {
            let _ = std::fs::remove_dir_all(staging);
        }
        if self.created_versions {
            let _ = std::fs::remove_dir(&self.versions);
        }
        if self.created_root {
            let _ = std::fs::remove_dir(&self.root);
        }
    }
}

/// Copies the pseudoconsole's files from beside this binary into `staging`, each checked against its pinned SHA-256.
/// A build without them, such as a test build, installs none, and sessions use Windows' own pseudoconsole.
fn copy_companions(staging: &Path) -> Step<()> {
    let Some(folder) = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
    else {
        return Ok(());
    };
    for (name, expected) in COMPANIONS {
        let source = folder.join(name);
        if !source.is_file() {
            continue;
        }
        let destination = staging.join(name);
        std::fs::copy(&source, &destination).map_err(|error| unusable(&destination, &error))?;
        if sha256_file(&destination).ok().as_deref() != Some(expected) {
            return Err(Failure::new(
                "checksum-mismatch",
                format!("{name} does not match its pinned SHA-256"),
            ));
        }
    }
    Ok(())
}

/// Runs the staged binary's `--version`, which must name the checksum it was uploaded with.
fn self_test(binary: &Path, sha256: &str) -> Step<()> {
    let output = std::process::Command::new(binary)
        .arg("--version")
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .output()
        .map_err(|error| Failure::new("self-test", format!("the daemon did not run: {error}")))?;
    let text = String::from_utf8_lossy(&output.stdout);
    let words: Vec<&str> = text.split_whitespace().collect();
    if !output.status.success() {
        return Err(Failure::new(
            "self-test",
            format!("the daemon exited with status {}", output.status),
        ));
    }
    if words.first() != Some(&"trcd") || words.get(2) != Some(&sha256) {
        return Err(Failure::new(
            "self-test",
            format!("the daemon reported checksum {}", words.get(2).unwrap_or(&"none")),
        ));
    }
    Ok(())
}

/// Ends every process run from this install's `versions` folder: the core and the holders, whose sessions Remove
/// daemon already ended.
fn stop_processes(versions: &Path) {
    for _ in 0..2 {
        let running = crate::win::process::processes_under(versions);
        if running.is_empty() {
            return;
        }
        for pid in running {
            let _ = crate::win::process::terminate(pid, 1);
        }
        std::thread::sleep(Duration::from_secs(1));
    }
}

/// Whether the entry `name` in TRC's folder of kind `kind` is one TRC creates.
fn owned(kind: &str, name: &str) -> bool {
    match kind {
        "versions" => name.starts_with(".staging.") || is_hex(name, 64),
        "sessions" | "shell-integration" => is_hex(name, 16),
        "logs" => name.starts_with("core.") && name.ends_with("log"),
        "run" => matches!(name, "core.lock" | "upgrade.lock"),
        _ => false,
    }
}

/// Deletes the entries TRC creates in `folder`, then the folder once it is empty; anything else stays.
fn remove_owned(kind: &str, folder: &Path) {
    let Ok(metadata) = std::fs::symlink_metadata(folder) else {
        return;
    };
    if !metadata.is_dir() {
        return;
    }
    for entry in std::fs::read_dir(folder).into_iter().flatten().filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !owned(kind, &name) {
            continue;
        }
        let path = entry.path();
        let link = entry.file_type().is_ok_and(|kind| kind.is_symlink());
        let _ = if path.is_dir() && !link {
            std::fs::remove_dir_all(&path)
        } else {
            std::fs::remove_file(&path).or_else(|_| std::fs::remove_dir(&path))
        };
    }
    let _ = std::fs::remove_dir(folder);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_a_location_as_windows_names_it() {
        let base = crate::test_support::temp_dir("location");
        let real = base.join("real");
        std::fs::create_dir(&real).unwrap();
        let via = base.join("via");
        let made = std::process::Command::new("cmd")
            .args(["/d", "/c", "mklink", "/J"])
            .arg(&via)
            .arg(&real)
            .output()
            .unwrap();
        assert!(made.status.success(), "{made:?}");
        let resolved_real = std::fs::canonicalize(&real).unwrap();
        std::fs::create_dir(real.join("present")).unwrap();
        assert_eq!(resolved_location(&via.join("present")), resolved_real.join("present"));
        assert_eq!(
            resolved_location(&via.join("missing")),
            resolved_real.join("missing"),
            "a missing location keeps its name below its resolved parent"
        );
        let nowhere = base.join("absent").join(".trc");
        assert_eq!(resolved_location(&nowhere), nowhere);
        std::fs::remove_dir(&via).unwrap();
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn unquotes_the_app_s_parameters() {
        assert_eq!(unquote("'abc'").as_deref(), Some("abc"));
        assert_eq!(unquote(r"'it'\''s'").as_deref(), Some("it's"));
        assert_eq!(
            unquote(r"'C:\Accounts\a b\.trc'").as_deref(),
            Some(r"C:\Accounts\a b\.trc")
        );
        assert_eq!(unquote("unquoted"), None);
        assert_eq!(unquote("'open"), None);
    }

    #[test]
    fn resolves_absolute_and_home_locations() {
        assert_eq!(
            resolve_root(r"C:\Accounts\u\.trc").unwrap(),
            PathBuf::from(r"C:\Accounts\u\.trc")
        );
        let home = PathBuf::from(crate::win::account::profile_folder().unwrap());
        assert_eq!(resolve_root("~").unwrap(), home);
        assert_eq!(resolve_root("~/.trc").unwrap(), home.join(".trc"));
        assert_eq!(resolve_root(r"~\.trc").unwrap(), home.join(".trc"));
        assert_eq!(resolve_root("relative").unwrap_err().code, "root-unusable");
        assert_eq!(resolve_root(r"C:\").unwrap_err().code, "root-unusable");
        assert_eq!(resolve_root("~other").unwrap_err().code, "root-unusable");
    }

    #[test]
    fn knows_which_entries_it_created() {
        assert!(owned("versions", &"a".repeat(64)));
        assert!(owned("versions", ".staging.0a1b2c"));
        assert!(!owned("versions", "notes.txt"));
        assert!(owned("sessions", "0123456789abcdef"));
        assert!(owned("logs", "core.2026-12-14.log"));
        assert!(owned("run", "core.lock"));
        assert!(!owned("run", "core.sock"));
    }

    fn session(input: &[u8], output: &mut Vec<u8>) -> u8 {
        let mut input = input;
        let mut session = Session {
            input: &mut input,
            output,
            nonce: String::new(),
        };
        session.serve()
    }

    #[test]
    fn says_hello_with_nothing_installed_then_exits() {
        let base = crate::test_support::temp_dir("bootstrap-hello");
        let root = base.join(".trc");
        let script = format!("TRC_NONCE='beef'\nTRC_ROOT='{}'\nEXIT\n", root.display());
        let mut output = Vec::new();
        let status = session(script.as_bytes(), &mut output);
        let text = String::from_utf8(output).unwrap();
        assert_eq!(status, 0, "{text}");
        assert!(text.starts_with("beef HELLO os=Windows arch="), "{text}");
        assert!(text.trim_end().ends_with("checksum=builtin installed=-"), "{text}");
        assert!(!root.exists());
    }

    #[test]
    fn refuses_a_bad_nonce_and_an_unknown_command() {
        let mut output = Vec::new();
        assert_eq!(session(b"TRC_NONCE='xyz'\nTRC_ROOT='C:\\x'\n", &mut output), 1);
        let home = crate::win::account::profile_folder().unwrap();
        let script = format!("TRC_NONCE='ab'\nTRC_ROOT='{home}\\.trc-test-never'\nSERVE\n");
        let mut output = Vec::new();
        assert_eq!(session(script.as_bytes(), &mut output), 1);
        let text = String::from_utf8(output).unwrap();
        assert!(text.contains("ab ERROR protocol unknown command"), "{text}");
    }
}
