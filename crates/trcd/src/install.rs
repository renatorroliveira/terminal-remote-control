//! The install layout `<root>/versions/<version>/trcd` and the integrity check every subcommand runs first (SEC-04.4).
//! Every folder above the root counts too: one that another user can change lets them swap the install between
//! the check and a run, as OpenSSH reasons about the folders above a key file.

use std::path::{Path, PathBuf};

use thiserror::Error;

use crate::user::UserId;

/// The daemon binary's file name in its version folder.
#[cfg(unix)]
pub const BINARY_NAME: &str = "trcd";
/// The daemon binary's file name in its version folder.
#[cfg(windows)]
pub const BINARY_NAME: &str = "trcd.exe";

/// Where the running binary sits inside its install root.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstallLayout {
    /// The install root, `~/.trc` by default.
    pub root: PathBuf,
    /// `<root>/versions`.
    pub versions: PathBuf,
    /// `<root>/versions/<version>`.
    pub version_dir: PathBuf,
    /// The binary itself.
    pub binary: PathBuf,
}

/// Why the install cannot be trusted.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum InstallError {
    /// The binary is not at `<root>/versions/<version>/trcd`.
    #[error("{0} is not inside an install root (<root>/versions/<version>/trcd)")]
    Layout(String),
    /// A path belongs to another user.
    #[cfg(unix)]
    #[error("{path} is owned by uid {owner}, not {expected}")]
    ForeignOwner {
        /// The offending path.
        path: String,
        /// Its owner.
        owner: u32,
        /// The user running `trcd`.
        expected: u32,
    },
    /// A path is writable by group or others.
    #[cfg(unix)]
    #[error("{path} is writable by group or others (mode {mode:o})")]
    Writable {
        /// The offending path.
        path: String,
        /// Its permission bits.
        mode: u32,
    },
    /// A folder above the install root lets another user rename or replace what is in it.
    #[cfg(unix)]
    #[error("{path}, above the install root, can be changed by other users (owner uid {owner}, mode {mode:o})")]
    UnsafeParent {
        /// The offending folder.
        path: String,
        /// Its owner.
        owner: u32,
        /// Its permission bits.
        mode: u32,
    },
    /// A path belongs to another account.
    #[cfg(windows)]
    #[error("{path} is owned by {owner}, not by you")]
    ForeignOwner {
        /// The offending path.
        path: String,
        /// Its owner's SID.
        owner: String,
    },
    /// Another account may change a path.
    #[cfg(windows)]
    #[error("{path} can be changed by {account}")]
    Writable {
        /// The offending path.
        path: String,
        /// The account's SID.
        account: String,
    },
    /// A folder above the install root lets another account rename or replace what is in it.
    #[cfg(windows)]
    #[error("{path}, above the install root, can be changed by {account}")]
    UnsafeParent {
        /// The offending folder.
        path: String,
        /// The account's SID.
        account: String,
    },
    /// A path is a link, which could point anywhere.
    #[cfg(windows)]
    #[error("{path} is a link")]
    Link {
        /// The offending path.
        path: String,
    },
    /// A path could not be examined.
    #[error("{path}: {reason}")]
    Unreadable {
        /// The offending path.
        path: String,
        /// The OS error.
        reason: String,
    },
}

impl InstallLayout {
    /// The layout of the running executable.
    pub fn current() -> Result<Self, InstallError> {
        let unreadable = |error: std::io::Error| InstallError::Unreadable {
            path: "trcd".into(),
            reason: error.to_string(),
        };
        let binary = std::env::current_exe()
            .and_then(std::fs::canonicalize)
            .map_err(unreadable)?;
        Self::from_binary(&binary)
    }

    /// The layout around `binary`, which must be `<root>/versions/<version>/<file>`.
    pub fn from_binary(binary: &Path) -> Result<Self, InstallError> {
        let layout_error = || InstallError::Layout(binary.display().to_string());
        let version_dir = binary
            .parent()
            .filter(|dir| dir.file_name().is_some())
            .ok_or_else(layout_error)?;
        let versions = version_dir
            .parent()
            .filter(|dir| dir.ends_with("versions"))
            .ok_or_else(layout_error)?;
        let root = versions
            .parent()
            .filter(|dir| dir.file_name().is_some())
            .ok_or_else(layout_error)?;
        Ok(Self {
            root: root.to_path_buf(),
            versions: versions.to_path_buf(),
            version_dir: version_dir.to_path_buf(),
            binary: binary.to_path_buf(),
        })
    }

    /// Fails when the binary, its version directory, `versions` or the root is owned by anyone but `uid` or is
    /// writable by group or others, or when a folder above the root is owned by anyone but `uid` or root, or is
    /// writable by group or others without the sticky bit. On Windows the owner may also be the system or the
    /// administrators, and no account but those and `uid` may change any of them, nor rename or delete a folder above
    /// the root or what it holds.
    pub fn check_integrity(&self, uid: &UserId) -> Result<(), InstallError> {
        [&self.binary, &self.version_dir, &self.versions, &self.root]
            .into_iter()
            .try_for_each(|path| check_owned_and_protected(path, uid))?;
        check_ancestors(&self.root, uid)
    }

    /// Where the core writes its logs.
    pub fn logs_dir(&self) -> PathBuf {
        self.root.join("logs")
    }
}

/// Fails when a folder above `root` lets another account swap it, as [`InstallLayout::check_integrity`] checks.
pub fn check_ancestors(root: &Path, uid: &UserId) -> Result<(), InstallError> {
    root.ancestors().skip(1).try_for_each(|path| check_parent(path, uid))
}

/// Fails when `path` is not the user's own or another account may change it, as every path of an install must be.
pub fn check_path(path: &Path, uid: &UserId) -> Result<(), InstallError> {
    check_owned_and_protected(path, uid)
}

#[cfg(windows)]
fn check_owned_and_protected(path: &Path, user: &UserId) -> Result<(), InstallError> {
    use crate::win::security::CHANGE_RIGHTS;

    let shown = path.display().to_string();
    if examine(path)?.file_type().is_symlink() {
        return Err(InstallError::Link { path: shown });
    }
    let (security, trusted) = security_of(path)?;
    if security.owner != *user && !trusted.contains(&security.owner) {
        return Err(InstallError::ForeignOwner {
            path: shown,
            owner: security.owner.text(),
        });
    }
    match security.other_with(CHANGE_RIGHTS, user, &trusted) {
        Some(account) => Err(InstallError::Writable { path: shown, account }),
        None => Ok(()),
    }
}

/// A folder above the root: owned by the user or a trusted account, and no other account may rename or delete it or
/// what it holds. A drive's root cannot be renamed, so only who may delete or take over what it holds counts there.
#[cfg(windows)]
fn check_parent(path: &Path, user: &UserId) -> Result<(), InstallError> {
    use windows_sys::Win32::Storage::FileSystem::DELETE;

    use crate::win::security::SWAP_RIGHTS;

    let (security, trusted) = security_of(path)?;
    let shown = path.display().to_string();
    if security.owner != *user && !trusted.contains(&security.owner) {
        return Err(InstallError::UnsafeParent {
            path: shown,
            account: security.owner.text(),
        });
    }
    let rights = if path.parent().is_none() {
        SWAP_RIGHTS & !DELETE
    } else {
        SWAP_RIGHTS
    };
    match security.other_with(rights, user, &trusted) {
        Some(account) => Err(InstallError::UnsafeParent { path: shown, account }),
        None => Ok(()),
    }
}

#[cfg(windows)]
fn security_of(path: &Path) -> Result<(crate::win::security::FileSecurity, Vec<crate::win::sid::Sid>), InstallError> {
    let security = crate::win::security::FileSecurity::of(path).map_err(|error| InstallError::Unreadable {
        path: path.display().to_string(),
        reason: error.to_string(),
    })?;
    Ok((security, crate::win::sid::trusted_others()))
}

#[cfg(unix)]
fn check_owned_and_protected(path: &Path, uid: &UserId) -> Result<(), InstallError> {
    use std::os::unix::fs::MetadataExt;

    let uid = *uid;
    let shown = path.display().to_string();
    let metadata = examine(path)?;
    if metadata.uid() != uid {
        return Err(InstallError::ForeignOwner {
            path: shown,
            owner: metadata.uid(),
            expected: uid,
        });
    }
    let mode = metadata.mode() & 0o7777;
    if mode & 0o022 != 0 {
        return Err(InstallError::Writable { path: shown, mode });
    }
    Ok(())
}

#[cfg(unix)]
fn check_parent(path: &Path, uid: &UserId) -> Result<(), InstallError> {
    use std::os::unix::fs::MetadataExt;

    let uid = *uid;
    let metadata = examine(path)?;
    let mode = metadata.mode() & 0o7777;
    let owned = metadata.uid() == uid || metadata.uid() == 0;
    let changeable = mode & 0o022 != 0 && mode & 0o1000 == 0;
    if owned && !changeable {
        return Ok(());
    }
    Err(InstallError::UnsafeParent {
        path: path.display().to_string(),
        owner: metadata.uid(),
        mode,
    })
}

fn examine(path: &Path) -> Result<std::fs::Metadata, InstallError> {
    std::fs::symlink_metadata(path).map_err(|error| InstallError::Unreadable {
        path: path.display().to_string(),
        reason: error.to_string(),
    })
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};

    use super::*;

    fn installed(mode: u32) -> InstallLayout {
        let base = crate::test_support::temp_dir("install");
        let version_dir = base.join("root/versions/0123");
        std::fs::DirBuilder::new()
            .mode(0o700)
            .recursive(true)
            .create(&version_dir)
            .unwrap();
        let binary = version_dir.join("trcd");
        std::fs::write(&binary, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&binary, std::fs::Permissions::from_mode(mode)).unwrap();
        InstallLayout::from_binary(&binary).unwrap()
    }

    #[test]
    fn derives_the_root_from_the_binary_path() {
        let layout = InstallLayout::from_binary(Path::new("/home/u/.trc/versions/abc/trcd")).unwrap();
        assert_eq!(layout.root, Path::new("/home/u/.trc"));
        assert_eq!(layout.versions, Path::new("/home/u/.trc/versions"));
        assert_eq!(layout.version_dir, Path::new("/home/u/.trc/versions/abc"));
        assert_eq!(layout.logs_dir(), Path::new("/home/u/.trc/logs"));
    }

    #[test]
    fn rejects_a_binary_outside_an_install_root() {
        for path in ["/usr/local/bin/trcd", "/trcd", "/home/u/.trc/other/abc/trcd"] {
            assert_eq!(
                InstallLayout::from_binary(Path::new(path)),
                Err(InstallError::Layout(path.into()))
            );
        }
    }

    #[test]
    fn accepts_an_install_owned_by_the_user() {
        let uid = rustix::process::geteuid().as_raw();
        assert_eq!(installed(0o700).check_integrity(&uid), Ok(()));
        assert_eq!(installed(0o755).check_integrity(&uid), Ok(()));
    }

    #[test]
    fn rejects_a_binary_writable_by_others() {
        let layout = installed(0o722);
        let uid = rustix::process::geteuid().as_raw();
        let expected = InstallError::Writable {
            path: layout.binary.display().to_string(),
            mode: 0o722,
        };
        assert_eq!(layout.check_integrity(&uid), Err(expected));
    }

    #[test]
    fn rejects_a_group_writable_version_directory() {
        let layout = installed(0o700);
        std::fs::set_permissions(&layout.version_dir, std::fs::Permissions::from_mode(0o770)).unwrap();
        let uid = rustix::process::geteuid().as_raw();
        let expected = InstallError::Writable {
            path: layout.version_dir.display().to_string(),
            mode: 0o770,
        };
        assert_eq!(layout.check_integrity(&uid), Err(expected));
    }

    #[test]
    fn rejects_an_install_owned_by_someone_else() {
        let layout = installed(0o700);
        let uid = rustix::process::geteuid().as_raw();
        let other = uid.wrapping_add(1);
        let expected = InstallError::ForeignOwner {
            path: layout.binary.display().to_string(),
            owner: uid,
            expected: other,
        };
        assert_eq!(layout.check_integrity(&other), Err(expected));
    }

    fn installed_under(parent_mode: u32) -> (InstallLayout, PathBuf) {
        let base = crate::test_support::temp_dir("install-parent");
        let shared = base.join("shared");
        let version_dir = shared.join("root/versions/0123");
        std::fs::DirBuilder::new()
            .mode(0o700)
            .recursive(true)
            .create(&version_dir)
            .unwrap();
        let binary = version_dir.join("trcd");
        std::fs::write(&binary, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&binary, std::fs::Permissions::from_mode(0o700)).unwrap();
        std::fs::set_permissions(&shared, std::fs::Permissions::from_mode(parent_mode)).unwrap();
        (InstallLayout::from_binary(&binary).unwrap(), shared)
    }

    #[test]
    fn rejects_an_install_under_a_folder_others_can_change() {
        let uid = rustix::process::geteuid().as_raw();
        for mode in [0o777, 0o770, 0o2775] {
            let (layout, shared) = installed_under(mode);
            let owner = std::fs::metadata(&shared).unwrap().uid();
            let expected = InstallError::UnsafeParent {
                path: shared.display().to_string(),
                owner,
                mode,
            };
            assert_eq!(layout.check_integrity(&uid), Err(expected));
        }
    }

    #[test]
    fn accepts_an_install_under_a_sticky_shared_folder() {
        let uid = rustix::process::geteuid().as_raw();
        let (layout, _) = installed_under(0o1777);
        assert_eq!(layout.check_integrity(&uid), Ok(()));
    }

    #[test]
    fn rejects_a_folder_above_the_root_owned_by_another_user() {
        let dir = crate::test_support::temp_dir("install-owner");
        let uid = rustix::process::geteuid().as_raw();
        let other = uid.wrapping_add(1);
        let metadata = std::fs::metadata(&dir).unwrap();
        let expected = InstallError::UnsafeParent {
            path: dir.display().to_string(),
            owner: metadata.uid(),
            mode: metadata.mode() & 0o7777,
        };
        if uid != 0 {
            assert_eq!(check_parent(&dir, &other), Err(expected));
        }
        assert_eq!(check_parent(&dir, &uid), Ok(()));
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use crate::win::sid::Sid;

    /// An install in a private root under the system temporary folder, whose own folders above it a test may not
    /// control, so only the four paths of the layout are checked.
    fn installed() -> InstallLayout {
        let user = Sid::current().unwrap();
        let base = crate::test_support::temp_dir("install");
        let root = base.join("root");
        crate::private_dir::ensure_private_dir(&root, &user).unwrap();
        let version_dir = root.join("versions").join("0123");
        std::fs::create_dir_all(&version_dir).unwrap();
        let binary = version_dir.join(BINARY_NAME);
        std::fs::write(&binary, b"MZ").unwrap();
        InstallLayout::from_binary(&binary).unwrap()
    }

    fn check_layout(layout: &InstallLayout, user: &UserId) -> Result<(), InstallError> {
        [&layout.binary, &layout.version_dir, &layout.versions, &layout.root]
            .into_iter()
            .try_for_each(|path| check_owned_and_protected(path, user))
    }

    #[test]
    fn derives_the_root_from_a_windows_binary_path() {
        let layout = InstallLayout::from_binary(Path::new(r"C:\Accounts\u\.trc\versions\abc\trcd.exe")).unwrap();
        assert_eq!(layout.root, Path::new(r"C:\Accounts\u\.trc"));
        assert_eq!(layout.logs_dir(), Path::new(r"C:\Accounts\u\.trc\logs"));
        assert!(InstallLayout::from_binary(Path::new(r"C:\trcd.exe")).is_err());
    }

    #[test]
    fn accepts_an_install_only_the_user_can_change() {
        let user = Sid::current().unwrap();
        assert_eq!(check_layout(&installed(), &user), Ok(()));
    }

    #[test]
    fn rejects_a_binary_another_account_may_change() {
        let user = Sid::current().unwrap();
        let layout = installed();
        let icacls = std::path::Path::new(&std::env::var("SystemRoot").unwrap()).join(r"System32\icacls.exe");
        let status = std::process::Command::new(icacls)
            .arg(&layout.binary)
            .args(["/grant", "*S-1-5-32-545:(M)"])
            .output()
            .unwrap()
            .status;
        assert!(status.success());
        assert_eq!(
            check_layout(&layout, &user),
            Err(InstallError::Writable {
                path: layout.binary.display().to_string(),
                account: "S-1-5-32-545".into(),
            })
        );
    }

    /// Checked as another account: the install is refused because that account does not own it, or, where an elevated
    /// administrator created it and Administrators owns it, which the check trusts as it trusts SYSTEM, because the
    /// creator may still change it (as on CI's runners).
    #[test]
    fn rejects_an_install_owned_by_someone_else() {
        let creator = Sid::current().unwrap();
        let layout = installed();
        let other = Sid::parse("S-1-5-32-545").unwrap();
        let (security, _) = security_of(&layout.root).unwrap();
        let error = check_layout(&layout, &other).unwrap_err();
        if security.owner == creator {
            assert!(matches!(error, InstallError::ForeignOwner { .. }), "{error}");
        } else {
            assert!(
                matches!(&error, InstallError::Writable { account, .. } if *account == creator.text()),
                "{error}"
            );
        }
    }

    #[test]
    fn the_folders_above_the_profile_let_no_one_else_swap_them() {
        let user = Sid::current().unwrap();
        let home = std::path::PathBuf::from(std::env::var("USERPROFILE").unwrap());
        assert_eq!(home.ancestors().try_for_each(|path| check_parent(path, &user)), Ok(()));
    }
}
