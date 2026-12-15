//! A job object per session (P-99): every process the session's shell starts joins it, so Stop can end the whole tree
//! after the grace period, as killing the process group does on Unix (US-1.10.2, US-6.2.4).

use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::null;

use windows_sys::Win32::System::JobObjects::{AssignProcessToJobObject, CreateJobObjectW, TerminateJobObject};

/// A job the session's processes run in.
pub struct Job {
    handle: OwnedHandle,
}

impl Job {
    /// An unnamed job with no limits: closing it ends nothing, so a holder that ends leaves the shell's GUI programs
    /// running, as closing a console window does.
    pub fn new() -> io::Result<Self> {
        // SAFETY: no security attributes and no name; a null result is checked below.
        let handle = unsafe { CreateJobObjectW(null(), null()) };
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: CreateJobObjectW returned a handle this job now owns.
        Ok(Self {
            handle: unsafe { OwnedHandle::from_raw_handle(handle) },
        })
    }

    /// Puts `process` in the job, with every process it starts from then on.
    pub fn assign(&self, process: &OwnedHandle) -> io::Result<()> {
        // SAFETY: both handles are open.
        if unsafe { AssignProcessToJobObject(self.handle.as_raw_handle(), process.as_raw_handle()) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }

    /// Ends every process in the job with `exit_code`.
    pub fn terminate(&self, exit_code: u32) -> io::Result<()> {
        // SAFETY: the handle is an open job.
        if unsafe { TerminateJobObject(self.handle.as_raw_handle(), exit_code) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}
