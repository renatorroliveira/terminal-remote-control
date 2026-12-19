//! Folders a shell reports with OSC 7, which terminal output can also send (SEC-06). On Windows, looking at a folder
//! off this computer's drives connects to the computer that holds it, so before a restore or a restart starts a shell
//! in a reported folder, it looks at it only when it is on a drive letter and every link on its path, a symbolic link
//! or a junction, leads to a drive letter too; Windows reaches a share through many spellings and through links, so no
//! list of shares can close that off.

use std::io;
use std::path::{Component, Path, PathBuf};

/// How many links a path may pass through, as Windows follows at most 63.
const MAX_LINKS: usize = 63;

/// The line that says a shell starts in the home folder, as its folder is on none of this computer's drives.
pub fn unreached_folder_note(folder: &str) -> String {
    format!(
        "The folder {folder} is outside this computer's drive letters, which TRC never looks beyond on its own, so the shell starts in your home folder."
    )
}

/// Whether looking at `folder` stays on this computer: it is on a drive letter, and so is every link on its path.
pub fn reaches_only_drives(folder: &str) -> bool {
    is_drive_path(folder) && stays_on_drives(folder, &link_of)
}

/// The folder a restarted shell starts in, the one its shell last reported, and the line to show when that cannot be:
/// on Windows a folder off this computer's drives gives way to the home folder.
pub fn restart_folder(reported: &str, home: &str, windows: bool) -> (String, Option<String>) {
    if windows && !reaches_only_drives(reported) {
        (home.to_owned(), Some(unreached_folder_note(reported)))
    } else {
        (reported.to_owned(), None)
    }
}

/// Whether a Windows path is on a drive letter, `C:\…` or `C:/…`, also behind `\\?\`. A letter mapped to a share
/// reaches only a server the user connected it to.
pub fn is_drive_path(path: &str) -> bool {
    let local = path.strip_prefix(r"\\?\").unwrap_or(path);
    let bytes = local.as_bytes();
    bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && (bytes[2] == b'\\' || bytes[2] == b'/')
}

/// Whether every link on `folder`'s path leads to a drive letter, following each link's target with the rest of the
/// path. `link_of` reads one component without following it: its target when it is a link, `None` when it is not or
/// does not exist. A component it cannot read, or more than 63 links, counts as leaving.
pub fn stays_on_drives(folder: &str, link_of: &dyn Fn(&Path) -> io::Result<Option<PathBuf>>) -> bool {
    let mut path = lexical(Path::new(folder));
    for _ in 0..=MAX_LINKS {
        if !is_drive_path(&path.to_string_lossy()) {
            return false;
        }
        match first_link(&path, link_of) {
            Ok(None) => return true,
            Ok(Some((link, target, rest))) => {
                // A relative target is relative to the link's folder; joining keeps an absolute one as it is.
                let base = link.parent().unwrap_or(&link);
                path = lexical(&base.join(target).join(rest));
            }
            Err(_) => return false,
        }
    }
    false
}

/// The first component of `path`, from its root down, that is a link: the link, its target, and the path below it.
fn first_link(
    path: &Path,
    link_of: &dyn Fn(&Path) -> io::Result<Option<PathBuf>>,
) -> io::Result<Option<(PathBuf, PathBuf, PathBuf)>> {
    let mut walked = PathBuf::new();
    let mut rest = path.components();
    while let Some(component) = rest.next() {
        walked.push(component);
        if matches!(component, Component::Normal(_))
            && let Some(target) = link_of(&walked)?
        {
            return Ok(Some((walked, target, rest.as_path().to_path_buf())));
        }
    }
    Ok(None)
}

/// A path without its `.` components and with each `..` taken back, as Windows resolves them before it follows any
/// link.
fn lexical(path: &Path) -> PathBuf {
    let mut resolved = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                resolved.pop();
            }
            other => resolved.push(other),
        }
    }
    resolved
}

/// One component's link target, read without following it: symbolic links and junctions are links.
fn link_of(path: &Path) -> io::Result<Option<PathBuf>> {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => std::fs::read_link(path).map(Some),
        Ok(_) => Ok(None),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Spellings Windows resolves to a share, besides the plain ones (review round 2, SEC-06).
    const SHARES: [&str; 8] = [
        r"\\files\team",
        "//files/team/x",
        r"\\?\UNC\files\team",
        r"\\?\unc\files\team",
        r"\\.\UNC\files\team",
        r"\\.\\UNC\files\team",
        r"\\.\GLOBALROOT\Device\Mup\files\team",
        r"\\?\GLOBALROOT\Device\Mup\files\team",
    ];

    #[test]
    fn takes_only_drive_letters_for_local_folders() {
        for local in [r"C:\Accounts\me", "c:/x", r"\\?\C:\Accounts\me", r"D:\"] {
            assert!(is_drive_path(local), "{local}");
        }
        let others = [r"\\.\C:\x", "C:", "C:x", r"Accounts\me", "/home/me", ""];
        for other in SHARES.iter().copied().chain(others) {
            assert!(!is_drive_path(other), "{other}");
            assert!(!reaches_only_drives(other), "{other}");
        }
    }

    #[test]
    fn restarts_in_the_home_folder_off_the_drives_on_windows_sec_06() {
        let (folder, note) = restart_folder(r"\\files\team", r"C:\Accounts\me", true);
        assert_eq!(folder, r"C:\Accounts\me");
        assert!(note.unwrap().contains(r"\\files\team"));
        assert_eq!(
            restart_folder("/srv/app", "/home/me", false),
            ("/srv/app".to_owned(), None)
        );
    }

    /// A link table for `stays_on_drives`, keyed by the link's path.
    #[cfg(windows)]
    fn links(table: &'static [(&'static str, &'static str)]) -> impl Fn(&Path) -> io::Result<Option<PathBuf>> {
        move |path| {
            let found = table.iter().find(|(link, _)| Path::new(link) == path);
            Ok(found.map(|(_, target)| PathBuf::from(target)))
        }
    }

    #[cfg(windows)]
    #[test]
    fn follows_links_and_refuses_one_that_leaves_the_drives_sec_06() {
        let table: &'static [(&str, &str)] = &[
            (r"C:\repo\share", r"\\files\team"),
            (r"C:\repo\verbatim", r"\\?\UNC\files\team"),
            (r"C:\repo\local", r"D:\work"),
            (r"D:\work\up", r"..\elsewhere"),
            (r"D:\elsewhere\out", r"\\files\team"),
            (r"C:\loop", r"C:\loop"),
        ];
        let read = links(table);
        assert!(stays_on_drives(r"C:\repo\plain\x", &read));
        assert!(stays_on_drives(r"C:\repo\local\x", &read));
        assert!(stays_on_drives(r"C:\repo\local\up\x", &read));
        assert!(!stays_on_drives(r"C:\repo\share\x", &read));
        assert!(!stays_on_drives(r"C:\repo\verbatim", &read));
        assert!(!stays_on_drives(r"C:\repo\local\up\out\x", &read));
        assert!(
            !stays_on_drives(r"C:\repo\x\..\share\x", &read),
            "`..` is taken back before links are followed"
        );
        assert!(
            !stays_on_drives(r"C:\loop\x", &read),
            "a link to itself is followed at most 63 times"
        );
        let unreadable = |_: &Path| -> io::Result<Option<PathBuf>> { Err(io::ErrorKind::PermissionDenied.into()) };
        assert!(!stays_on_drives(r"C:\repo\x", &unreadable));
    }

    /// Reads a real junction, as `mklink /J` makes one, through the standard library, as `reaches_only_drives` does.
    #[cfg(windows)]
    #[test]
    fn reads_a_junction_as_a_link_to_its_drive_folder() {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("trc-junction-{}-{nanos}", std::process::id()));
        let target = root.join("target");
        let junction = root.join("junction");
        std::fs::create_dir_all(target.join("inside")).unwrap();
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&junction)
            .arg(&target)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .unwrap();
        assert!(made.status.success(), "{made:?}");
        let read = link_of(&junction).unwrap().expect("a junction is a link");
        assert!(is_drive_path(&read.to_string_lossy()), "{read:?}");
        assert!(reaches_only_drives(&junction.join("inside").to_string_lossy()));
        std::fs::remove_dir(&junction).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
    }
}
