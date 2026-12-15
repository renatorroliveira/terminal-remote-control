//! Private Unix sockets, bound with mode 0600 (SEC-02); [`crate::ipc`] connects to them.

use std::io;
use std::os::unix::net::UnixListener;
use std::path::Path;

use rustix::fs::Mode;

/// Binds a new socket at `path` with mode 0600, then restores the process's umask.
pub fn bind_private(path: &Path) -> io::Result<UnixListener> {
    let inherited = rustix::process::umask(Mode::from_raw_mode(0o177));
    let bound = UnixListener::bind(path);
    rustix::process::umask(inherited);
    bound
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::PermissionsExt;

    use super::*;

    #[test]
    fn binds_with_mode_0600_and_keeps_the_umask() {
        let path = crate::test_support::temp_dir("socket").join("s.sock");
        let before = rustix::process::umask(Mode::from_raw_mode(0o022));
        let _listener = bind_private(&path).unwrap();
        let after = rustix::process::umask(before);
        assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(after, Mode::from_raw_mode(0o022));
    }
}
