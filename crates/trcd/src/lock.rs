//! Advisory file locks that end with the process holding them: `flock` on Unix, `LockFileEx` on Windows. The Windows
//! lock covers one byte far past the end of the file, so a lock file's contents stay readable while it is held, as
//! the core's lock records the running core (D-46).

use std::fs::File;
use std::io;

/// Takes an exclusive lock on `file` without waiting: `Ok(false)` when another holder has it.
pub fn try_lock_exclusive(file: &File) -> io::Result<bool> {
    imp::lock(file, true, false)
}

/// Takes an exclusive lock on `file`, waiting while another holder has it.
pub fn lock_exclusive(file: &File) -> io::Result<()> {
    imp::lock(file, true, true).map(drop)
}

/// Whether another holder has an exclusive lock on `file`.
pub fn is_locked(file: &File) -> bool {
    match imp::lock(file, false, false) {
        Ok(true) => {
            imp::unlock(file);
            false
        }
        _ => true,
    }
}

#[cfg(unix)]
mod imp {
    use std::fs::File;
    use std::io;

    use rustix::fs::FlockOperation;

    pub fn lock(file: &File, exclusive: bool, wait: bool) -> io::Result<bool> {
        let operation = match (exclusive, wait) {
            (true, true) => FlockOperation::LockExclusive,
            (true, false) => FlockOperation::NonBlockingLockExclusive,
            (false, true) => FlockOperation::LockShared,
            (false, false) => FlockOperation::NonBlockingLockShared,
        };
        match rustix::fs::flock(file, operation) {
            Ok(()) => Ok(true),
            Err(rustix::io::Errno::WOULDBLOCK) => Ok(false),
            Err(error) => Err(error.into()),
        }
    }

    pub fn unlock(file: &File) {
        let _ = rustix::fs::flock(file, FlockOperation::Unlock);
    }
}

#[cfg(windows)]
mod imp {
    use std::fs::File;
    use std::io;
    use std::os::windows::io::AsRawHandle;

    use windows_sys::Win32::Foundation::ERROR_LOCK_VIOLATION;
    use windows_sys::Win32::Storage::FileSystem::{
        LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY, LockFileEx, UnlockFileEx,
    };
    use windows_sys::Win32::System::IO::OVERLAPPED;

    /// The byte locked: far past any contents.
    const LOCKED_OFFSET_HIGH: u32 = 0x7fff_ffff;

    fn overlapped() -> OVERLAPPED {
        // SAFETY: OVERLAPPED is plain data; zero is its initial state.
        let mut overlapped: OVERLAPPED = unsafe { std::mem::zeroed() };
        overlapped.Anonymous.Anonymous.OffsetHigh = LOCKED_OFFSET_HIGH;
        overlapped
    }

    pub fn lock(file: &File, exclusive: bool, wait: bool) -> io::Result<bool> {
        let mut flags = 0;
        if exclusive {
            flags |= LOCKFILE_EXCLUSIVE_LOCK;
        }
        if !wait {
            flags |= LOCKFILE_FAIL_IMMEDIATELY;
        }
        let mut overlapped = overlapped();
        // SAFETY: the handle is an open file and `overlapped` names the byte to lock; the file was opened for
        // synchronous I/O, so the call completes before it returns.
        let ok = unsafe { LockFileEx(file.as_raw_handle(), flags, 0, 1, 0, &raw mut overlapped) };
        if ok != 0 {
            return Ok(true);
        }
        let error = io::Error::last_os_error();
        if error.raw_os_error() == Some(ERROR_LOCK_VIOLATION as i32) {
            return Ok(false);
        }
        Err(error)
    }

    pub fn unlock(file: &File) {
        let mut overlapped = overlapped();
        // SAFETY: the handle is an open file and `overlapped` names the byte this handle locked.
        unsafe { UnlockFileEx(file.as_raw_handle(), 0, 1, 0, &raw mut overlapped) };
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};

    use super::*;

    fn open(path: &std::path::Path) -> File {
        std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(path)
            .unwrap()
    }

    #[test]
    fn one_holder_at_a_time_and_the_contents_stay_readable() {
        let path = crate::test_support::temp_dir("lock").join("core.lock");
        let mut held = open(&path);
        assert!(try_lock_exclusive(&held).unwrap());
        held.write_all(b"1234\n").unwrap();
        let other = open(&path);
        assert!(!try_lock_exclusive(&other).unwrap());
        assert!(is_locked(&other));
        let mut text = String::new();
        open(&path).read_to_string(&mut text).unwrap();
        assert_eq!(text, "1234\n");
        drop(held);
        assert!(!is_locked(&other));
        assert!(try_lock_exclusive(&other).unwrap());
    }
}
