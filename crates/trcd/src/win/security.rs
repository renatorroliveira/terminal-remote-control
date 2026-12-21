//! Who can change a file or folder, from its owner and DACL: what the install's integrity check (SEC-04.4) and the
//! private folders (SEC-02) ask of every path on Windows, as the mode bits do on Unix.

use std::ffi::c_void;
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr::null_mut;

use windows_sys::Win32::Foundation::{ERROR_SUCCESS, GENERIC_ALL, GENERIC_WRITE, HLOCAL, LocalFree};
use windows_sys::Win32::Security::Authorization::{GetNamedSecurityInfoW, SE_FILE_OBJECT};
use windows_sys::Win32::Security::{
    ACCESS_ALLOWED_ACE, ACE_HEADER, ACL, ACL_SIZE_INFORMATION, AclSizeInformation, DACL_SECURITY_INFORMATION, GetAce,
    GetAclInformation, INHERIT_ONLY_ACE, OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR,
};
use windows_sys::Win32::Storage::FileSystem::{
    DELETE, FILE_ALL_ACCESS, FILE_APPEND_DATA, FILE_DELETE_CHILD, FILE_GENERIC_WRITE, FILE_WRITE_DATA, WRITE_DAC,
    WRITE_OWNER,
};
use windows_sys::Win32::System::SystemServices::ACCESS_ALLOWED_ACE_TYPE;

use super::sid::Sid;

/// The rights that let an account change what a file holds, or what a folder holds or is called: writing or adding,
/// deleting or renaming, and taking over the permissions.
pub const CHANGE_RIGHTS: u32 =
    FILE_WRITE_DATA | FILE_APPEND_DATA | FILE_DELETE_CHILD | DELETE | WRITE_DAC | WRITE_OWNER;
/// The rights on a folder above an install that let an account swap what is in it: renaming or deleting it or what it
/// holds, and taking over its permissions. Adding a new entry alone cannot, as the sticky bit has it on Unix.
pub const SWAP_RIGHTS: u32 = FILE_DELETE_CHILD | DELETE | WRITE_DAC | WRITE_OWNER;

/// A path's owner and the accounts its DACL allows something.
pub struct FileSecurity {
    /// The owner, who can always change the permissions.
    pub owner: Sid,
    /// Each effective allow entry: the account and the rights, generic rights mapped to file rights. `None` when
    /// the path has no DACL at all, which grants everyone everything.
    pub allowed: Option<Vec<(Sid, u32)>>,
}

impl FileSecurity {
    /// Reads the owner and DACL of `path`, without following a link at its end.
    pub fn of(path: &Path) -> io::Result<Self> {
        let name: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut owner: *mut c_void = null_mut();
        let mut dacl: *mut ACL = null_mut();
        let mut descriptor: PSECURITY_DESCRIPTOR = null_mut();
        // SAFETY: `name` is NUL-terminated and the out-pointers are valid; the descriptor is freed below.
        let status = unsafe {
            GetNamedSecurityInfoW(
                name.as_ptr(),
                SE_FILE_OBJECT,
                OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
                &raw mut owner,
                null_mut(),
                &raw mut dacl,
                null_mut(),
                &raw mut descriptor,
            )
        };
        if status != ERROR_SUCCESS {
            return Err(io::Error::from_raw_os_error(status as i32));
        }
        // SAFETY: `owner` and `dacl` point into `descriptor`, which is still alive.
        let read = unsafe { Sid::copy_of(owner) }.map(|owner| Self {
            owner,
            allowed: (!dacl.is_null()).then(|| allow_entries(dacl)),
        });
        // SAFETY: `descriptor` was allocated by GetNamedSecurityInfoW, which asks for LocalFree.
        unsafe { LocalFree(descriptor as HLOCAL) };
        read
    }

    /// The first account other than `user` and `trusted` that the DACL allows any of `rights`, or `Everyone` when
    /// there is no DACL at all.
    pub fn other_with(&self, rights: u32, user: &Sid, trusted: &[Sid]) -> Option<String> {
        let Some(allowed) = &self.allowed else {
            return Some("Everyone".into());
        };
        allowed
            .iter()
            .find(|(sid, mask)| mask & rights != 0 && sid != user && !trusted.contains(sid))
            .map(|(sid, _)| sid.text())
    }
}

/// The effective allow entries of `dacl`: an entry that only passes on to children is skipped.
fn allow_entries(dacl: *const ACL) -> Vec<(Sid, u32)> {
    let mut size = ACL_SIZE_INFORMATION {
        AceCount: 0,
        AclBytesInUse: 0,
        AclBytesFree: 0,
    };
    let length = size_of::<ACL_SIZE_INFORMATION>() as u32;
    // SAFETY: `dacl` is a valid ACL and `size` is the structure AclSizeInformation fills.
    let ok = unsafe { GetAclInformation(dacl, (&raw mut size).cast::<c_void>(), length, AclSizeInformation) };
    if ok == 0 {
        return Vec::new();
    }
    (0..size.AceCount)
        .filter_map(|index| allow_entry(dacl, index))
        .collect()
}

fn allow_entry(dacl: *const ACL, index: u32) -> Option<(Sid, u32)> {
    let mut ace: *mut c_void = null_mut();
    // SAFETY: `index` is below the ACL's ACE count, and `ace` points into the ACL afterwards.
    if unsafe { GetAce(dacl, index, &raw mut ace) } == 0 {
        return None;
    }
    // SAFETY: every ACE starts with an ACE_HEADER.
    let header = unsafe { *ace.cast::<ACE_HEADER>() };
    if u32::from(header.AceType) != ACCESS_ALLOWED_ACE_TYPE || u32::from(header.AceFlags) & INHERIT_ONLY_ACE != 0 {
        return None;
    }
    let allowed = ace.cast::<ACCESS_ALLOWED_ACE>();
    // SAFETY: an access-allowed ACE holds its mask after the header.
    let mask = unsafe { (*allowed).Mask };
    // SAFETY: an access-allowed ACE's SID starts at `SidStart`.
    let sid = unsafe { Sid::copy_of((&raw mut (*allowed).SidStart).cast::<c_void>()) }.ok()?;
    Some((sid, mapped(mask)))
}

/// Maps the generic rights an ACE may carry to the file rights they stand for.
fn mapped(mask: u32) -> u32 {
    let mut rights = mask;
    if mask & GENERIC_ALL != 0 {
        rights |= FILE_ALL_ACCESS;
    }
    if mask & GENERIC_WRITE != 0 {
        rights |= FILE_GENERIC_WRITE;
    }
    rights
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::win::sid::trusted_others;

    #[test]
    fn maps_generic_rights_to_file_rights() {
        assert_eq!(mapped(GENERIC_WRITE) & FILE_WRITE_DATA, FILE_WRITE_DATA);
        assert_eq!(mapped(GENERIC_ALL) & CHANGE_RIGHTS, CHANGE_RIGHTS);
        assert_eq!(mapped(FILE_APPEND_DATA), FILE_APPEND_DATA);
    }

    #[test]
    fn finds_who_else_may_change_a_folder() {
        let folder = crate::test_support::temp_dir("security");
        let user = Sid::current().unwrap();
        let security = FileSecurity::of(&folder).unwrap();
        assert!(security.allowed.is_some());
        crate::windows_acl::make_private(&folder).unwrap();
        let private = FileSecurity::of(&folder).unwrap();
        let system = Sid::parse("S-1-5-18").unwrap();
        assert_eq!(private.other_with(CHANGE_RIGHTS, &user, &[]), Some(system.text()));
        assert_eq!(private.other_with(CHANGE_RIGHTS, &user, &[system]), None);
        assert_eq!(
            private.other_with(CHANGE_RIGHTS, &Sid::parse("S-1-5-18").unwrap(), &trusted_others()),
            Some(user.text())
        );
    }
}
