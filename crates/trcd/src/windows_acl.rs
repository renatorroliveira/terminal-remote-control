//! Private folders on Windows (SEC-02, SEC-05, D-68): a protected DACL that grants full control to the current user's
//! SID and to the system's (`NT AUTHORITY\SYSTEM`) alone, inherited by everything inside, and the not-content-indexed
//! attribute, so Windows Search keeps no copy of state files or scrollback. The system is Windows itself, which reaches
//! every file anyway; Windows 11 build 26300 refuses to rename a folder whose DACL leaves it out, which broke the local
//! install of the 0.8.1 release candidate (E6 plan). `trcd private-dir <folder>` applies it for the app.

use std::ffi::c_void;
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr::{null, null_mut};

use windows_sys::Win32::Foundation::{ERROR_SUCCESS, HLOCAL, LocalFree};
use windows_sys::Win32::Security::Authorization::{GetNamedSecurityInfoW, SE_FILE_OBJECT, SetNamedSecurityInfoW};
use windows_sys::Win32::Security::{
    ACCESS_ALLOWED_ACE, ACE_HEADER, ACL, ACL_REVISION, ACL_SIZE_INFORMATION, AclSizeInformation, AddAccessAllowedAceEx,
    CONTAINER_INHERIT_ACE, DACL_SECURITY_INFORMATION, GetAce, GetAclInformation, GetLengthSid,
    GetSecurityDescriptorControl, InitializeAcl, OBJECT_INHERIT_ACE, PROTECTED_DACL_SECURITY_INFORMATION,
    PSECURITY_DESCRIPTOR, SE_DACL_PROTECTED,
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ALL_ACCESS, FILE_ATTRIBUTE_NOT_CONTENT_INDEXED, GetFileAttributesW, INVALID_FILE_ATTRIBUTES,
    SetFileAttributesW,
};
use windows_sys::Win32::System::SystemServices::ACCESS_ALLOWED_ACE_TYPE;

use crate::win::sid::{LOCAL_SYSTEM, Sid};

/// Makes the folder at `path` private unless it already is, as a check at every launch should cost nothing when
/// nothing changed: returns whether it had to change anything.
pub fn ensure_private(path: &Path) -> io::Result<bool> {
    if is_private(path)? && not_indexed(&wide(path))? {
        return Ok(false);
    }
    make_private(path)?;
    Ok(true)
}

/// Gives the folder at `path` a protected DACL that grants full control to the current user and the system alone,
/// inherited by every file and folder inside, and marks it and everything already inside not content indexed. Links
/// inside are left alone, so nothing outside the folder changes.
pub fn make_private(path: &Path) -> io::Result<()> {
    let accounts = private_accounts()?;
    let mut acl = full_control_acl(&accounts)?;
    let name = wide(path);
    // SAFETY: `name` is NUL-terminated, `acl` is an initialized ACL that outlives the call, and no owner, group or
    // SACL is passed.
    let status = unsafe {
        SetNamedSecurityInfoW(
            name.as_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            acl.as_mut_ptr().cast::<ACL>(),
            null(),
        )
    };
    if status != ERROR_SUCCESS {
        return Err(io::Error::from_raw_os_error(status as i32));
    }
    mark_tree_not_indexed(path)?;
    mark_not_indexed(&name)
}

/// The accounts a private folder lets in: the current user, then the system.
fn private_accounts() -> io::Result<[Sid; 2]> {
    Ok([Sid::current()?, Sid::parse(LOCAL_SYSTEM)?])
}

/// Marks everything inside `folder` not content indexed, as far as it can: a child that vanished meanwhile is
/// skipped, and any other failure stops only its own subtree and is returned once the rest is marked. The folder
/// itself is marked only after a complete pass, so [`ensure_private`] tries again after a failed one.
fn mark_tree_not_indexed(folder: &Path) -> io::Result<()> {
    let mut first = None;
    for entry in std::fs::read_dir(folder)? {
        if let Err(error) = entry.and_then(|entry| mark_entry(&entry))
            && error.kind() != io::ErrorKind::NotFound
        {
            first.get_or_insert(error);
        }
    }
    first.map_or(Ok(()), Err)
}

fn mark_entry(entry: &std::fs::DirEntry) -> io::Result<()> {
    let kind = entry.file_type()?;
    if kind.is_symlink() {
        return Ok(());
    }
    mark_not_indexed(&wide(&entry.path()))?;
    if kind.is_dir() {
        mark_tree_not_indexed(&entry.path())?;
    }
    Ok(())
}

fn not_indexed(name: &[u16]) -> io::Result<bool> {
    // SAFETY: `name` is NUL-terminated.
    let attributes = unsafe { GetFileAttributesW(name.as_ptr()) };
    if attributes == INVALID_FILE_ATTRIBUTES {
        return Err(io::Error::last_os_error());
    }
    Ok(attributes & FILE_ATTRIBUTE_NOT_CONTENT_INDEXED != 0)
}

/// Whether the DACL of `path` is protected from inheritance and grants full control, inherited inside, to the current
/// user and the system and to no one else. A folder 0.8.0 made private, which left the system out, is not.
pub fn is_private(path: &Path) -> io::Result<bool> {
    let accounts = private_accounts()?;
    let name = wide(path);
    let mut dacl: *mut ACL = null_mut();
    let mut descriptor: PSECURITY_DESCRIPTOR = null_mut();
    // SAFETY: `name` is NUL-terminated and the out-pointers are valid; the descriptor is freed below.
    let status = unsafe {
        GetNamedSecurityInfoW(
            name.as_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            &raw mut dacl,
            null_mut(),
            &raw mut descriptor,
        )
    };
    if status != ERROR_SUCCESS {
        return Err(io::Error::from_raw_os_error(status as i32));
    }
    let private = protected(descriptor) && !dacl.is_null() && grants_exactly(dacl, &accounts);
    // SAFETY: `descriptor` was allocated by GetNamedSecurityInfoW, which asks for LocalFree.
    unsafe { LocalFree(descriptor as HLOCAL) };
    Ok(private)
}

/// An ACL with one inheritable ACE granting full control to each of `accounts`, in a buffer aligned for `ACL`.
fn full_control_acl(accounts: &[Sid]) -> io::Result<Vec<u32>> {
    let ace_header = size_of::<ACCESS_ALLOWED_ACE>() - size_of::<u32>();
    // SAFETY: each SID is valid while `accounts` lives.
    let sids: usize = accounts
        .iter()
        .map(|sid| unsafe { GetLengthSid(sid.as_ptr()) } as usize)
        .sum();
    let size = size_of::<ACL>() + ace_header * accounts.len() + sids;
    let mut acl = vec![0_u32; size.div_ceil(size_of::<u32>())];
    let acl_pointer = acl.as_mut_ptr().cast::<ACL>();
    let length = u32::try_from(acl.len() * size_of::<u32>()).map_err(io::Error::other)?;
    // SAFETY: `acl` holds `length` bytes, enough for the header and one ACE per SID.
    if unsafe { InitializeAcl(acl_pointer, length, ACL_REVISION) } == 0 {
        return Err(io::Error::last_os_error());
    }
    for sid in accounts {
        // SAFETY: `acl` was initialized above with room for this ACE, and the SID is valid.
        let added = unsafe {
            AddAccessAllowedAceEx(
                acl_pointer,
                ACL_REVISION,
                OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE,
                FILE_ALL_ACCESS,
                sid.as_ptr(),
            )
        };
        if added == 0 {
            return Err(io::Error::last_os_error());
        }
    }
    Ok(acl)
}

fn mark_not_indexed(name: &[u16]) -> io::Result<()> {
    // SAFETY: `name` is NUL-terminated.
    let attributes = unsafe { GetFileAttributesW(name.as_ptr()) };
    if attributes == INVALID_FILE_ATTRIBUTES {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: `name` is NUL-terminated.
    if unsafe { SetFileAttributesW(name.as_ptr(), attributes | FILE_ATTRIBUTE_NOT_CONTENT_INDEXED) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

fn protected(descriptor: PSECURITY_DESCRIPTOR) -> bool {
    let mut control = 0_u16;
    let mut revision = 0_u32;
    // SAFETY: `descriptor` is a valid security descriptor and the out-pointers are valid.
    let ok = unsafe { GetSecurityDescriptorControl(descriptor, &raw mut control, &raw mut revision) };
    ok != 0 && control & SE_DACL_PROTECTED != 0
}

/// Whether every ACE of `dacl` grants inherited full control to one of `accounts`, and each of them has one.
fn grants_exactly(dacl: *const ACL, accounts: &[Sid]) -> bool {
    let mut size = ACL_SIZE_INFORMATION {
        AceCount: 0,
        AclBytesInUse: 0,
        AclBytesFree: 0,
    };
    let length = size_of::<ACL_SIZE_INFORMATION>() as u32;
    // SAFETY: `dacl` is a valid ACL and `size` is the structure AclSizeInformation fills.
    let ok = unsafe { GetAclInformation(dacl, (&raw mut size).cast::<c_void>(), length, AclSizeInformation) };
    if ok == 0 {
        return false;
    }
    let mut granted = vec![false; accounts.len()];
    for index in 0..size.AceCount {
        let Some(sid) = full_control_sid(dacl, index) else {
            return false;
        };
        // SAFETY: `sid` points into the ACL, which is alive.
        let Some(account) = accounts.iter().position(|account| unsafe { account.equals(sid) }) else {
            return false;
        };
        granted[account] = true;
    }
    granted.iter().all(|&granted| granted)
}

/// The SID of the ACE at `index` when it allows full control, inherited by files and folders inside.
fn full_control_sid(dacl: *const ACL, index: u32) -> Option<*mut c_void> {
    let mut ace: *mut c_void = null_mut();
    // SAFETY: `index` is below the ACL's ACE count, and `ace` points into the ACL afterwards.
    if unsafe { GetAce(dacl, index, &raw mut ace) } == 0 {
        return None;
    }
    // SAFETY: every ACE starts with an ACE_HEADER.
    let header = unsafe { *ace.cast::<ACE_HEADER>() };
    let inherited = OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE;
    if u32::from(header.AceType) != ACCESS_ALLOWED_ACE_TYPE || u32::from(header.AceFlags) & inherited != inherited {
        return None;
    }
    let allowed = ace.cast::<ACCESS_ALLOWED_ACE>();
    // SAFETY: an access-allowed ACE holds its mask after the header.
    if unsafe { (*allowed).Mask } != FILE_ALL_ACCESS {
        return None;
    }
    // SAFETY: an access-allowed ACE's SID starts at `SidStart`.
    Some(unsafe { (&raw mut (*allowed).SidStart).cast::<c_void>() })
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::win::security::FileSecurity;

    /// Runs Windows' icacls on `path` with `arguments`.
    fn icacls(path: &Path, arguments: &[&str]) {
        let system_root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let icacls_exe = Path::new(&system_root).join("System32").join("icacls.exe");
        let status = std::process::Command::new(icacls_exe)
            .arg(path)
            .args(arguments)
            .arg("/Q")
            .status()
            .unwrap();
        assert!(status.success(), "icacls {arguments:?}");
    }

    #[test]
    fn a_new_folder_inherits_more_than_the_user() {
        let folder = crate::test_support::temp_dir("acl-inherited");
        assert!(!is_private(&folder).unwrap());
    }

    #[test]
    fn make_private_lets_in_only_the_user_and_the_system_and_marks_the_folder_not_indexed() {
        let folder = crate::test_support::temp_dir("acl-private");
        std::fs::write(folder.join("before"), b"x").unwrap();
        make_private(&folder).unwrap();
        std::fs::write(folder.join("after"), b"x").unwrap();
        assert!(is_private(&folder).unwrap());
        assert!(not_indexed(&wide(&folder)).unwrap());
        let [user, system] = private_accounts().unwrap();
        for inside in ["before", "after"] {
            let allowed = FileSecurity::of(&folder.join(inside)).unwrap().allowed.unwrap();
            let accounts: Vec<&Sid> = allowed.iter().map(|(sid, _)| sid).collect();
            assert_eq!(accounts, [&user, &system], "{inside}");
        }
    }

    /// Windows 11 build 26300 refuses to rename a folder the system cannot open, which the install does last.
    #[test]
    fn a_folder_inside_a_private_one_can_be_renamed() {
        let folder = crate::test_support::temp_dir("acl-rename");
        make_private(&folder).unwrap();
        std::fs::create_dir(folder.join(".staging.1")).unwrap();
        std::fs::write(folder.join(".staging.1").join("trcd.exe"), b"x").unwrap();
        std::fs::rename(folder.join(".staging.1"), folder.join("version")).unwrap();
        assert!(folder.join("version").join("trcd.exe").is_file());
    }

    /// 0.8.0 made folders private for the user alone; such a folder is made private again, with the system let in.
    #[test]
    fn a_folder_private_to_the_user_alone_is_made_private_again() {
        let folder = crate::test_support::temp_dir("acl-user-only");
        std::fs::create_dir(folder.join("versions")).unwrap();
        let user = Sid::current().unwrap().text();
        icacls(&folder, &["/inheritance:r", "/grant:r", &format!("*{user}:(OI)(CI)F")]);
        assert!(!is_private(&folder).unwrap());
        assert!(ensure_private(&folder).unwrap());
        assert!(is_private(&folder).unwrap());
        let [_, system] = private_accounts().unwrap();
        let inside = FileSecurity::of(&folder.join("versions")).unwrap().allowed.unwrap();
        assert!(
            inside.iter().any(|(sid, _)| *sid == system),
            "the folder inside lets the system in"
        );
    }

    #[test]
    fn a_child_it_cannot_mark_leaves_the_folder_to_be_tried_again() {
        let folder = crate::test_support::temp_dir("acl-retry");
        let locked = folder.join("locked.txt");
        std::fs::write(&locked, b"x").unwrap();
        std::fs::write(folder.join("other.txt"), b"x").unwrap();
        let user = std::env::var("USERNAME").unwrap();
        icacls(&locked, &["/deny", &format!("{user}:(WA)")]);
        assert!(ensure_private(&folder).is_err());
        assert!(!not_indexed(&wide(&folder)).unwrap());
        assert!(not_indexed(&wide(&folder.join("other.txt"))).unwrap());
        icacls(&locked, &["/remove:d", &user]);
        assert!(ensure_private(&folder).unwrap());
        assert!(not_indexed(&wide(&locked)).unwrap());
    }

    #[test]
    fn ensure_private_changes_a_folder_once() {
        let folder = crate::test_support::temp_dir("acl-ensure");
        assert!(ensure_private(&folder).unwrap());
        assert!(!ensure_private(&folder).unwrap());
        assert!(is_private(&folder).unwrap());
    }
}
