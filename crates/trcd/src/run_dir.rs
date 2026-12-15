//! The run directory: the core's endpoint and lock, and one endpoint per holder. On Unix the endpoints are sockets in
//! the run directory; on Windows they are named pipes named after the user and the install root, and the run
//! directory keeps only the locks.

use std::path::{Path, PathBuf};

use trc_protocol::SessionId;

#[cfg(unix)]
use crate::session_id::SESSION_ID_LEN;
#[cfg(unix)]
use crate::session_id::is_session_id;
use crate::user::UserId;

/// The longest socket path the OS accepts, without the terminating NUL (`sun_path` is 104 bytes on macOS).
#[cfg(target_os = "macos")]
pub const MAX_SOCKET_PATH: usize = 103;
/// The longest socket path the OS accepts, without the terminating NUL (`sun_path` is 108 bytes on Linux).
#[cfg(all(unix, not(target_os = "macos")))]
pub const MAX_SOCKET_PATH: usize = 107;

/// Where the daemon's endpoints and locks live.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunDir {
    /// The directory itself: `<root>/run`, or `/tmp/trc-<uid>` when that path is too long for a socket.
    pub dir: PathBuf,
    /// The prefix of every pipe name, `\\.\pipe\trc-<hash>-`, from the user's SID and the install root.
    #[cfg(windows)]
    pub pipes: String,
}

impl RunDir {
    /// Picks the run directory for an install root.
    #[cfg(unix)]
    pub fn for_root(root: &Path, uid: &UserId) -> Self {
        let preferred = Self { dir: root.join("run") };
        let longest = preferred.holders().join(format!("{}.sock", "0".repeat(SESSION_ID_LEN)));
        if longest.as_os_str().len() <= MAX_SOCKET_PATH {
            preferred
        } else {
            Self {
                dir: PathBuf::from(format!("/tmp/trc-{uid}")),
            }
        }
    }

    /// Picks the run directory and pipe names for an install root: two users, or two roots, never share a name.
    #[cfg(windows)]
    pub fn for_root(root: &Path, user: &UserId) -> Self {
        use std::fmt::Write as _;

        use sha2::{Digest, Sha256};

        let mut hasher = Sha256::new();
        hasher.update(user.text().as_bytes());
        hasher.update([0]);
        hasher.update(normalized_root(root).as_bytes());
        let hash = hasher.finalize()[..8].iter().fold(String::new(), |mut hex, byte| {
            let _ = write!(hex, "{byte:02x}");
            hex
        });
        Self {
            dir: root.join("run"),
            pipes: format!("{}trc-{hash}-", crate::win::pipe::PIPE_NAMESPACE),
        }
    }

    /// The core's endpoint.
    #[cfg(unix)]
    pub fn core_socket(&self) -> PathBuf {
        self.dir.join("core.sock")
    }

    /// The core's endpoint.
    #[cfg(windows)]
    pub fn core_socket(&self) -> PathBuf {
        PathBuf::from(format!("{}core", self.pipes))
    }

    /// The lock the running core holds.
    pub fn core_lock(&self) -> PathBuf {
        self.dir.join("core.lock")
    }

    /// The lock one bridge at a time holds while it decides whether to replace the core.
    pub fn upgrade_lock(&self) -> PathBuf {
        self.dir.join("upgrade.lock")
    }

    /// The directory of holder sockets.
    #[cfg(unix)]
    pub fn holders(&self) -> PathBuf {
        self.dir.join("holders")
    }

    /// The folders the core creates and keeps private: on Windows only the run directory, as pipes are no files.
    pub fn private_dirs(&self) -> Vec<PathBuf> {
        #[cfg(unix)]
        {
            vec![self.dir.clone(), self.holders()]
        }
        #[cfg(windows)]
        {
            vec![self.dir.clone()]
        }
    }

    /// One holder's endpoint.
    #[cfg(unix)]
    pub fn holder_socket(&self, session: &SessionId) -> PathBuf {
        self.holders().join(format!("{}.sock", session.0))
    }

    /// One holder's endpoint.
    #[cfg(windows)]
    pub fn holder_socket(&self, session: &SessionId) -> PathBuf {
        PathBuf::from(format!("{}holder-{}", self.pipes, session.0))
    }

    /// The endpoints of every holder that may still run, with their sessions: the sockets in the holders' directory
    /// on Unix, the pipes named for holders on Windows.
    #[cfg(unix)]
    pub fn holder_endpoints(&self) -> Vec<(PathBuf, SessionId)> {
        let Ok(entries) = std::fs::read_dir(self.holders()) else {
            return Vec::new();
        };
        entries
            .filter_map(|entry| entry.ok().map(|entry| entry.path()))
            .filter_map(|path| {
                let name = path.file_name()?.to_str()?.strip_suffix(".sock")?;
                is_session_id(name).then(|| (path.clone(), SessionId(name.to_owned())))
            })
            .collect()
    }

    /// The endpoints of every holder that may still run, with their sessions: the sockets in the holders' directory
    /// on Unix, the pipes named for holders on Windows.
    #[cfg(windows)]
    pub fn holder_endpoints(&self) -> Vec<(PathBuf, SessionId)> {
        let namespace = crate::win::pipe::PIPE_NAMESPACE;
        let prefix = format!("{}holder-", &self.pipes[namespace.len()..]);
        crate::win::pipe::pipes_named(&prefix)
            .into_iter()
            .filter_map(|path| {
                let name = path
                    .to_str()?
                    .strip_prefix(namespace)?
                    .strip_prefix(&prefix)?
                    .to_owned();
                crate::session_id::is_session_id(&name).then(|| (path.clone(), SessionId(name)))
            })
            .collect()
    }
}

/// The install root as one text for every spelling of it: lowercase, without the `\\\\?\\` prefix a canonical path has, and
/// without a trailing separator, so the bridge and the core always name the same pipes and Run value.
#[cfg(windows)]
pub fn normalized_root(root: &Path) -> String {
    let text = root.to_string_lossy().to_lowercase();
    let text = if let Some(share) = text.strip_prefix(r"\\?\unc\") {
        format!(r"\\{share}")
    } else {
        text.strip_prefix(r"\\?\").map_or_else(|| text.clone(), str::to_owned)
    };
    let trimmed = text.trim_end_matches(['\\', '/']);
    if trimmed.len() == 2 && trimmed.ends_with(':') {
        return format!(r"{trimmed}\");
    }
    trimmed.replace('/', r"\")
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn uses_the_install_root_when_paths_fit() {
        let run = RunDir::for_root(Path::new("/home/u/.trc"), &1000);
        assert_eq!(run.dir, Path::new("/home/u/.trc/run"));
        assert_eq!(run.core_socket(), Path::new("/home/u/.trc/run/core.sock"));
        assert_eq!(run.core_lock(), Path::new("/home/u/.trc/run/core.lock"));
        assert_eq!(run.upgrade_lock(), Path::new("/home/u/.trc/run/upgrade.lock"));
        let id = SessionId("0123456789abcdef".into());
        assert_eq!(
            run.holder_socket(&id),
            Path::new("/home/u/.trc/run/holders/0123456789abcdef.sock")
        );
    }

    #[test]
    fn falls_back_to_tmp_when_a_holder_socket_path_would_be_too_long() {
        let suffix_len = "/run/holders/0123456789abcdef.sock".len();
        let fits = format!("/{}", "a".repeat(MAX_SOCKET_PATH - suffix_len - 1));
        assert_eq!(
            RunDir::for_root(Path::new(&fits), &1000).dir,
            Path::new(&fits).join("run")
        );
        let too_long = format!("{fits}a");
        assert_eq!(
            RunDir::for_root(Path::new(&too_long), &1000).dir,
            Path::new("/tmp/trc-1000")
        );
    }

    #[test]
    fn lists_holder_sockets_with_their_sessions() {
        let root = crate::test_support::temp_dir("run-dir");
        let run = RunDir::for_root(&root, &1000);
        std::fs::create_dir_all(run.holders()).unwrap();
        let id = SessionId("0123456789abcdef".into());
        std::fs::write(run.holder_socket(&id), b"").unwrap();
        std::fs::write(run.holders().join("not-a-session.sock"), b"").unwrap();
        assert_eq!(run.holder_endpoints(), [(run.holder_socket(&id), id)]);
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use crate::win::sid::Sid;

    #[test]
    fn names_pipes_after_the_user_and_the_root() {
        let user = Sid::current().unwrap();
        let run = RunDir::for_root(Path::new(r"C:\Accounts\u\.trc"), &user);
        assert_eq!(run.dir, Path::new(r"C:\Accounts\u\.trc\run"));
        assert_eq!(run.core_lock(), Path::new(r"C:\Accounts\u\.trc\run\core.lock"));
        assert!(
            run.pipes.starts_with(r"\\.\pipe\trc-") && run.pipes.ends_with('-'),
            "{}",
            run.pipes
        );
        let id = SessionId("0123456789abcdef".into());
        assert_eq!(
            run.holder_socket(&id),
            PathBuf::from(format!("{}holder-0123456789abcdef", run.pipes))
        );
        assert_eq!(run.core_socket(), PathBuf::from(format!("{}core", run.pipes)));
    }

    #[test]
    fn names_the_same_pipes_for_every_spelling_of_the_root() {
        let user = Sid::current().unwrap();
        let run = RunDir::for_root(Path::new(r"C:\Accounts\u\.trc"), &user);
        let other_root = RunDir::for_root(Path::new(r"C:\Accounts\u\other"), &user);
        assert_ne!(other_root.pipes, run.pipes);
        let same_root_other_case = RunDir::for_root(Path::new(r"c:\accounts\U\.TRC"), &user);
        assert_eq!(same_root_other_case.pipes, run.pipes);
        let canonical = RunDir::for_root(Path::new(r"\\?\C:\Accounts\u\.trc\"), &user);
        assert_eq!(canonical.pipes, run.pipes);
        assert_eq!(normalized_root(Path::new(r"\\?\UNC\srv\share\x")), r"\\srv\share\x");
        assert_eq!(normalized_root(Path::new(r"D:/")), r"d:\");
    }

    #[tokio::test]
    async fn lists_the_pipes_of_live_holders() {
        let user = Sid::current().unwrap();
        let root = crate::test_support::temp_dir("run-dir");
        let run = RunDir::for_root(&root, &user);
        let id = SessionId("0123456789abcdef".into());
        assert!(run.holder_endpoints().is_empty());
        let _listener = crate::ipc::Listener::bind(&run.holder_socket(&id)).unwrap();
        assert_eq!(run.holder_endpoints(), [(run.holder_socket(&id), id)]);
    }
}
