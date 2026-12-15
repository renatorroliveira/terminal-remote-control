//! Security identifiers: the current user's, a process's, and the well-known ones the daemon trusts (SEC-02).

use std::ffi::c_void;
use std::fmt;
use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::null_mut;

use windows_sys::Win32::Foundation::{HLOCAL, LocalFree};
use windows_sys::Win32::Security::Authorization::{ConvertSidToStringSidW, ConvertStringSidToSidW};
use windows_sys::Win32::Security::{
    CopySid, EqualSid, GetLengthSid, GetTokenInformation, IsValidSid, TOKEN_QUERY, TOKEN_USER, TokenUser,
};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
};

/// `NT AUTHORITY\SYSTEM`.
pub const LOCAL_SYSTEM: &str = "S-1-5-18";
/// `BUILTIN\Administrators`.
pub const ADMINISTRATORS: &str = "S-1-5-32-544";
/// `NT SERVICE\TrustedInstaller`, which owns Windows' own folders.
pub const TRUSTED_INSTALLER: &str = "S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464";

/// A copy of a security identifier, in a buffer aligned as a SID must be.
#[derive(Clone)]
pub struct Sid {
    buffer: Vec<u32>,
}

impl Sid {
    /// The user the current process runs as.
    pub fn current() -> io::Result<Self> {
        let mut token = null_mut();
        // SAFETY: the pseudo-handle of the current process needs no closing, and `token` is a valid out-pointer.
        if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &raw mut token) } == 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: OpenProcessToken returned a handle this function now owns.
        let token = unsafe { OwnedHandle::from_raw_handle(token) };
        Self::of_token(&token)
    }

    /// The user process `pid` runs as; fails when the process is gone or its token cannot be read.
    pub fn of_process(pid: u32) -> io::Result<Self> {
        // SAFETY: OpenProcess takes no pointers; a null result is checked below.
        let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if process.is_null() {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: OpenProcess returned a handle this function now owns.
        let process = unsafe { OwnedHandle::from_raw_handle(process) };
        let mut token = null_mut();
        // SAFETY: `process` is a valid process handle and `token` a valid out-pointer.
        if unsafe { OpenProcessToken(process.as_raw_handle(), TOKEN_QUERY, &raw mut token) } == 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: OpenProcessToken returned a handle this function now owns.
        let token = unsafe { OwnedHandle::from_raw_handle(token) };
        Self::of_token(&token)
    }

    /// The user a token belongs to.
    pub fn of_token(token: &OwnedHandle) -> io::Result<Self> {
        let mut length = 0_u32;
        // SAFETY: a null buffer of length 0 asks only for the size needed.
        unsafe { GetTokenInformation(token.as_raw_handle(), TokenUser, null_mut(), 0, &raw mut length) };
        let mut buffer = vec![0_u64; (length as usize).div_ceil(size_of::<u64>())];
        // SAFETY: `buffer` holds at least `length` bytes, aligned for TOKEN_USER.
        let ok = unsafe {
            GetTokenInformation(
                token.as_raw_handle(),
                TokenUser,
                buffer.as_mut_ptr().cast::<c_void>(),
                length,
                &raw mut length,
            )
        };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: the buffer holds the TOKEN_USER GetTokenInformation wrote, whose SID points into it.
        let sid = unsafe { (*buffer.as_ptr().cast::<TOKEN_USER>()).User.Sid };
        // SAFETY: the SID is valid while `buffer` lives, which it does until the copy is made.
        unsafe { Self::copy_of(sid) }
    }

    /// A SID from its string form, such as `S-1-5-18`.
    pub fn parse(text: &str) -> io::Result<Self> {
        let wide: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
        let mut sid = null_mut();
        // SAFETY: `wide` is NUL-terminated and `sid` is a valid out-pointer; the SID is freed below.
        if unsafe { ConvertStringSidToSidW(wide.as_ptr(), &raw mut sid) } == 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: ConvertStringSidToSidW returned a valid SID.
        let copy = unsafe { Self::copy_of(sid) };
        // SAFETY: the SID was allocated by ConvertStringSidToSidW, which asks for LocalFree.
        unsafe { LocalFree(sid as HLOCAL) };
        copy
    }

    /// Copies the SID at `sid`.
    ///
    /// # Safety
    ///
    /// `sid` must point to a valid SID.
    pub unsafe fn copy_of(sid: *mut c_void) -> io::Result<Self> {
        // SAFETY: the caller passes a valid SID.
        if unsafe { IsValidSid(sid) } == 0 {
            return Err(io::Error::other("not a valid SID"));
        }
        // SAFETY: the SID is valid.
        let length = unsafe { GetLengthSid(sid) };
        let mut buffer = vec![0_u32; (length as usize).div_ceil(size_of::<u32>())];
        // SAFETY: `buffer` holds `length` bytes, aligned for a SID.
        if unsafe { CopySid(length, buffer.as_mut_ptr().cast::<c_void>(), sid) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(Self { buffer })
    }

    /// The SID, for Win32 calls that read it.
    pub fn as_ptr(&self) -> *mut c_void {
        self.buffer.as_ptr().cast_mut().cast::<c_void>()
    }

    /// Whether the SID at `other` is this one.
    ///
    /// # Safety
    ///
    /// `other` must point to a valid SID.
    pub unsafe fn equals(&self, other: *mut c_void) -> bool {
        // SAFETY: both SIDs are valid.
        unsafe { EqualSid(self.as_ptr(), other) != 0 }
    }

    /// The SID's string form, such as `S-1-5-21-…-1001`.
    pub fn text(&self) -> String {
        let mut text = null_mut();
        // SAFETY: the SID is valid and `text` a valid out-pointer; the string is freed below.
        if unsafe { ConvertSidToStringSidW(self.as_ptr(), &raw mut text) } == 0 {
            return String::new();
        }
        // SAFETY: ConvertSidToStringSidW wrote a NUL-terminated string.
        let length = (0..).take_while(|&index| unsafe { *text.add(index) } != 0).count();
        // SAFETY: `text` holds `length` UTF-16 units.
        let string = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(text, length) });
        // SAFETY: the string was allocated by ConvertSidToStringSidW, which asks for LocalFree.
        unsafe { LocalFree(text.cast::<c_void>() as HLOCAL) };
        string
    }
}

impl PartialEq for Sid {
    fn eq(&self, other: &Self) -> bool {
        // SAFETY: both SIDs are valid.
        unsafe { self.equals(other.as_ptr()) }
    }
}

impl Eq for Sid {}

impl fmt::Debug for Sid {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.text())
    }
}

impl fmt::Display for Sid {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.text())
    }
}

/// The accounts besides the user that may own or change Windows' own folders, and so the folders above an install:
/// the system, the administrators and TrustedInstaller, as an administrator can change anything anyway.
pub fn trusted_others() -> Vec<Sid> {
    [LOCAL_SYSTEM, ADMINISTRATORS, TRUSTED_INSTALLER]
        .iter()
        .filter_map(|text| Sid::parse(text).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_current_user_and_compares_sids() {
        let user = Sid::current().unwrap();
        assert!(user.text().starts_with("S-1-5-"), "{user}");
        assert_eq!(Sid::of_process(std::process::id()).unwrap(), user);
        assert_eq!(Sid::parse(&user.text()).unwrap(), user);
        assert_ne!(Sid::parse(LOCAL_SYSTEM).unwrap(), user);
        assert_eq!(trusted_others().len(), 3);
    }

    #[test]
    fn refuses_a_malformed_sid_and_a_missing_process() {
        assert!(Sid::parse("not a sid").is_err());
        assert!(Sid::of_process(u32::MAX - 3).is_err());
    }
}
