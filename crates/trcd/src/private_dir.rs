//! Directories only the user can enter (SEC-02): on Unix mode 0700, owned by the user, never a symlink; on Windows a
//! folder the user owns whose DACL allows no one but the user and the system anything, never a link, and not content
//! indexed (D-68).

use std::io;
use std::path::Path;

use crate::user::UserId;

/// Creates `path` with mode 0700 when it is missing, then verifies it with [`verify_private_dir`].
#[cfg(unix)]
pub fn ensure_private_dir(path: &Path, uid: &UserId) -> io::Result<()> {
    use std::os::unix::fs::DirBuilderExt;

    match std::fs::DirBuilder::new().mode(0o700).create(path) {
        Err(error) if error.kind() != io::ErrorKind::AlreadyExists => return Err(error),
        _ => {}
    }
    verify_private_dir(path, uid)
}

/// Fails unless `path` is a real directory owned by `uid` that group and others cannot access.
#[cfg(unix)]
pub fn verify_private_dir(path: &Path, uid: &UserId) -> io::Result<()> {
    use std::os::unix::fs::MetadataExt;

    let metadata = std::fs::symlink_metadata(path)?;
    let shown = path.display();
    if !metadata.file_type().is_dir() {
        return Err(io::Error::other(format!("{shown} is not a directory")));
    }
    if metadata.uid() != *uid {
        return Err(io::Error::other(format!(
            "{shown} is owned by uid {}, not {uid}",
            metadata.uid()
        )));
    }
    let mode = metadata.mode() & 0o7777;
    if mode & 0o077 != 0 {
        return Err(io::Error::other(format!("{shown} has mode {mode:o}; it must be 700")));
    }
    Ok(())
}

/// Creates `path` when it is missing and makes it private unless it already is: a folder created inside a private
/// one inherits its permissions and needs no change, so a check at every write costs only a read. A folder 0.8.0 made
/// private for the user alone is made private again, as Windows 11 build 26300 refuses to rename a folder inside it.
#[cfg(windows)]
pub fn ensure_private_dir(path: &Path, user: &UserId) -> io::Result<()> {
    match std::fs::create_dir(path) {
        Err(error) if error.kind() != io::ErrorKind::AlreadyExists => return Err(error),
        _ => {}
    }
    if verify_private_dir(path, user).is_ok() && lets_the_system_in(path)? {
        return Ok(());
    }
    if std::fs::symlink_metadata(path)?.file_type().is_dir() {
        crate::windows_acl::make_private(path)?;
    }
    verify_private_dir(path, user)
}

/// Fails unless `path` is a real folder, not a link, whose DACL allows no one but `user` and the system anything,
/// owned by `user` or by an account that can change anything anyway: the system or the administrators, who own what
/// an elevated process creates.
#[cfg(windows)]
pub fn verify_private_dir(path: &Path, user: &UserId) -> io::Result<()> {
    use crate::win::security::FileSecurity;
    use crate::win::sid::{LOCAL_SYSTEM, Sid, trusted_others};

    let metadata = std::fs::symlink_metadata(path)?;
    let shown = path.display();
    if !metadata.file_type().is_dir() {
        return Err(io::Error::other(format!("{shown} is not a folder")));
    }
    let security = FileSecurity::of(path)?;
    if security.owner != *user && !trusted_others().contains(&security.owner) {
        return Err(io::Error::other(format!(
            "{shown} is owned by {}, not {user}",
            security.owner
        )));
    }
    if let Some(other) = security.other_with(u32::MAX, user, &[Sid::parse(LOCAL_SYSTEM)?]) {
        return Err(io::Error::other(format!(
            "{shown} lets {other} in; it must let in only you and the system"
        )));
    }
    Ok(())
}

/// Whether the DACL of `path` gives the system full control, which a folder 0.8.0 made private did not (D-68).
#[cfg(windows)]
fn lets_the_system_in(path: &Path) -> io::Result<bool> {
    use windows_sys::Win32::Storage::FileSystem::FILE_ALL_ACCESS;

    use crate::win::security::FileSecurity;
    use crate::win::sid::{LOCAL_SYSTEM, Sid};

    let system = Sid::parse(LOCAL_SYSTEM)?;
    let allowed = FileSecurity::of(path)?.allowed.unwrap_or_default();
    Ok(allowed
        .iter()
        .any(|(sid, rights)| *sid == system && rights & FILE_ALL_ACCESS == FILE_ALL_ACCESS))
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::{MetadataExt, PermissionsExt};

    use super::*;

    fn uid() -> u32 {
        rustix::process::geteuid().as_raw()
    }

    #[test]
    fn creates_a_missing_directory_with_mode_0700() {
        let dir = crate::test_support::temp_dir("private").join("run");
        ensure_private_dir(&dir, &uid()).unwrap();
        assert_eq!(std::fs::metadata(&dir).unwrap().mode() & 0o777, 0o700);
        ensure_private_dir(&dir, &uid()).unwrap();
    }

    #[test]
    fn refuses_a_directory_others_can_enter() {
        let dir = crate::test_support::temp_dir("private").join("open");
        std::fs::create_dir(&dir).unwrap();
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o755)).unwrap();
        let error = ensure_private_dir(&dir, &uid()).unwrap_err();
        assert!(error.to_string().contains("mode 755;"), "{error}");
    }

    #[test]
    fn refuses_a_symlink() {
        let base = crate::test_support::temp_dir("private");
        std::fs::create_dir(base.join("real")).unwrap();
        std::os::unix::fs::symlink(base.join("real"), base.join("link")).unwrap();
        let error = verify_private_dir(&base.join("link"), &uid()).unwrap_err();
        assert!(error.to_string().contains("not a directory"), "{error}");
    }

    #[test]
    fn refuses_a_directory_of_another_user() {
        let dir = crate::test_support::temp_dir("private").join("theirs");
        ensure_private_dir(&dir, &uid()).unwrap();
        let error = verify_private_dir(&dir, &uid().wrapping_add(1)).unwrap_err();
        assert!(error.to_string().contains("owned by uid"), "{error}");
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use crate::win::sid::Sid;

    #[test]
    fn makes_a_new_folder_private_and_leaves_one_inside_it_alone() {
        let user = Sid::current().unwrap();
        let base = crate::test_support::temp_dir("private");
        assert!(verify_private_dir(&base, &user).is_err());
        let root = base.join("root");
        ensure_private_dir(&root, &user).unwrap();
        verify_private_dir(&root, &user).unwrap();
        let inside = root.join("run");
        ensure_private_dir(&inside, &user).unwrap();
        assert!(
            !crate::windows_acl::is_private(&inside).unwrap(),
            "the inherited DACL was rewritten"
        );
        verify_private_dir(&inside, &user).unwrap();
    }

    #[test]
    fn refuses_a_file_and_another_users_folder() {
        let user = Sid::current().unwrap();
        let base = crate::test_support::temp_dir("private");
        std::fs::write(base.join("file"), b"x").unwrap();
        let error = verify_private_dir(&base.join("file"), &user).unwrap_err();
        assert!(error.to_string().contains("not a folder"), "{error}");
        let root = base.join("mine");
        ensure_private_dir(&root, &user).unwrap();
        let system = Sid::parse(crate::win::sid::LOCAL_SYSTEM).unwrap();
        let error = verify_private_dir(&root, &system).unwrap_err().to_string();
        // Checked as the system: refused as another account's folder, or, where an elevated administrator made it and
        // Administrators owns it, which the check trusts, because its creator may still use it (as on CI's runners).
        let owner = crate::win::security::FileSecurity::of(&root).unwrap().owner;
        let expected = if owner == user {
            "is owned by".to_owned()
        } else {
            format!("lets {user} in")
        };
        assert!(error.contains(&expected), "{error}");
    }
}
