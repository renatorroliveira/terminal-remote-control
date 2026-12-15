//! The account the daemon runs as, as the OS identifies it: a uid on Unix, a SID on Windows. Every private folder,
//! socket or pipe, and the install itself, must belong to it (SEC-02, SEC-04.4).

use std::io;

/// The user's identity: the effective uid.
#[cfg(unix)]
pub type UserId = u32;

/// The user's identity: the SID of the process token's user.
#[cfg(windows)]
pub type UserId = crate::win::sid::Sid;

/// The user the current process runs as.
#[cfg(unix)]
pub fn current() -> io::Result<UserId> {
    Ok(rustix::process::geteuid().as_raw())
}

/// The user the current process runs as.
#[cfg(windows)]
pub fn current() -> io::Result<UserId> {
    crate::win::sid::Sid::current()
}

/// Another copy of `id`, which on Unix is a plain number and on Windows owns its SID.
#[cfg(unix)]
pub fn copy_of(id: &UserId) -> UserId {
    *id
}

/// Another copy of `id`, which on Unix is a plain number and on Windows owns its SID.
#[cfg(windows)]
pub fn copy_of(id: &UserId) -> UserId {
    id.clone()
}
