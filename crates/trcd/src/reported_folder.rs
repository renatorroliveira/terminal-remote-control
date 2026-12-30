//! Folders a shell reports with OSC 7, which terminal output can also send (SEC-06). On Windows, looking at a folder
//! off this computer's drives connects to the computer that holds it, so before a restore, a restart, a Duplicate or a
//! new session in the open session's folder starts a shell in a reported folder, it looks at it only when it is on a
//! drive letter and every link on its path, a symbolic link or a junction, leads to a drive letter too; Windows
//! reaches a share through many spellings and through links, so no list of shares can close that off.

use std::io;
use std::path::{Component, Path, PathBuf};

/// How many links a path may pass through, as Windows follows at most 63.
const MAX_LINKS: usize = 63;

/// Where looking at a folder leads, judged from its path and the links on it, without looking at anything off the
/// drive letters.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reach {
    /// Only this computer's drive letters.
    Drives,
    /// Off them: a share, a device, or a link to one.
    Elsewhere,
    /// Unknown: a part of its path could not be read, it passes more than 63 links, or it is a `\\?\` path with a `.`
    /// or `..` part, which Windows takes as it comes, after following any link before it.
    Unchecked,
}

/// Where looking at `folder` leads, reading the links on its path.
pub fn reach(folder: &str) -> Reach {
    reach_with(folder, &link_of)
}

/// The line that says why a shell starts in the home folder instead of `folder`, or `None` when `folder` reaches only
/// this computer's drive letters.
pub fn unreached_note(folder: &str) -> Option<String> {
    note_for(folder, reach(folder))
}

/// The line that says a shell starts in the home folder, as the folder the user asked for is not there: it may be
/// mistyped, and commands meant for it would run in the wrong place (US-1.7.2).
pub fn no_folder_note(folder: &str) -> String {
    format!("There is no folder {folder}, so the shell starts in your home folder.")
}

/// A folder as the user typed it, with `~` for the home folder at its start (US-1.7.2). Another user's, as in `~root`,
/// stays as it is.
pub fn from_home(folder: &str, home: &str) -> String {
    match folder.strip_prefix('~') {
        Some("") => home.to_owned(),
        Some(rest) if rest.starts_with(std::path::is_separator) => {
            let below = rest.trim_start_matches(std::path::is_separator);
            std::path::Path::new(home).join(below).to_string_lossy().into_owned()
        }
        _ => folder.to_owned(),
    }
}

/// The line that says a shell starts in the home folder, as its folder is gone (US-3.1.7).
pub fn missing_folder_note(folder: &str) -> String {
    format!("The folder {folder} no longer exists, so the shell starts in your home folder.")
}

/// Why a shell cannot start in `folder`, a folder a session reported, as the line to show, or `None` when it can. On
/// Windows only a folder that reaches only this computer's drives is looked at, and any other is refused unseen:
/// terminal output may have named it, and looking at a folder on a share connects to its server, which no escape
/// sequence may make happen without a user action (SEC-06).
pub fn folder_refusal(folder: &str, windows: bool, exists: impl FnOnce(&str) -> bool) -> Option<String> {
    if let Some(note) = windows.then(|| unreached_note(folder)).flatten() {
        Some(note)
    } else if exists(folder) {
        None
    } else {
        Some(missing_folder_note(folder))
    }
}

/// Why a session whose holder speaks a holder protocol before 5 may not restart, as the reason to give, or `None` when
/// it may: such a holder, from TRC 0.8.0, starts the shell again in the folder its shell last reported without
/// checking it, so on Windows a folder that leads off this computer's drive letters, or cannot be checked, refuses the
/// restart (SEC-06). It looks at the folder's path and links, so it runs off the core's event loop.
pub fn unchecked_restart_refusal(folder: &str) -> Option<String> {
    restart_refusal_for(folder, reach(folder))
}

/// The reason a restart in `folder`, which reaches `reach`, is refused, none when that is only the drive letters.
pub fn restart_refusal_for(folder: &str, reach: Reach) -> Option<String> {
    (reach != Reach::Drives).then(|| {
        format!(
            "This session started before TRC 0.8.1, which would start its shell again in {folder} without checking it, and that folder leads off this computer's drive letters or could not be checked; duplicate the session instead."
        )
    })
}

/// The line for a folder that reaches `reach`, none when that is only the drive letters.
fn note_for(folder: &str, reach: Reach) -> Option<String> {
    match reach {
        Reach::Drives => None,
        Reach::Elsewhere => Some(format!(
            "The folder {folder} is outside this computer's drive letters, which TRC never looks beyond on its own, so the shell starts in your home folder."
        )),
        Reach::Unchecked => Some(format!(
            "TRC could not check that the folder {folder} stays on this computer's drive letters, so the shell starts in your home folder."
        )),
    }
}

/// Whether a Windows path is on a drive letter, `C:\…` or `C:/…`, or `\\?\C:\…`, where the file system takes the rest
/// as it is and `/` separates nothing. A letter mapped to a share reaches only a server the user connected it to.
pub fn is_drive_path(path: &str) -> bool {
    match path.strip_prefix(r"\\?\") {
        Some(local) => drive_root(local.as_bytes(), br"\"),
        None => drive_root(path.as_bytes(), br"\/"),
    }
}

/// Whether `path` starts with a drive letter, a colon and one of `separators`.
fn drive_root(path: &[u8], separators: &[u8]) -> bool {
    path.len() >= 3 && path[0].is_ascii_alphabetic() && path[1] == b':' && separators.contains(&path[2])
}

/// Where looking at `folder` leads, following each link on its path to its target with the rest of the path. `link_of`
/// reads one component without following it: its target when it is a link, `None` when it is not or does not exist.
pub fn reach_with(folder: &str, link_of: &dyn Fn(&Path) -> io::Result<Option<PathBuf>>) -> Reach {
    let mut path = PathBuf::from(folder);
    for _ in 0..=MAX_LINKS {
        let text = path.to_string_lossy();
        if text.starts_with(r"\\?\Volume{") {
            // A folder mounted from a volume, local or not: its path cannot say which.
            return Reach::Unchecked;
        }
        if !is_drive_path(&text) {
            return Reach::Elsewhere;
        }
        if has_verbatim_dots(&text) {
            return Reach::Unchecked;
        }
        path = lexical(&path);
        match first_link(&path, link_of) {
            Ok(None) => return Reach::Drives,
            Ok(Some((link, target, rest))) => {
                // A relative target is relative to the link's folder; joining keeps an absolute one as it is.
                let base = link.parent().unwrap_or(&link);
                path = base.join(target).join(rest);
            }
            Err(_) => return Reach::Unchecked,
        }
    }
    Reach::Unchecked
}

/// Whether a `\\?\` path has a `.` or `..` part, which Windows leaves for the file system, so `link\..` follows `link`
/// first: its text cannot say where it leads.
fn has_verbatim_dots(path: &str) -> bool {
    path.strip_prefix(r"\\?\")
        .is_some_and(|local| local.split(['\\', '/']).any(|part| part == "." || part == ".."))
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

/// A path without its `.` components and with each `..` taken back, as Windows resolves them in a path that is not
/// `\\?\` before it follows any link.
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
        let others = [r"\\.\C:\x", r"\\?\C:/x", "C:", "C:x", r"Accounts\me", "/home/me", ""];
        for other in SHARES.iter().copied().chain(others) {
            assert!(!is_drive_path(other), "{other}");
            assert_eq!(reach(other), Reach::Elsewhere, "{other}");
        }
        let mounted = r"\\?\Volume{0b9d2e5a-1c2d-4e5f-8a9b-0c1d2e3f4a5b}\x";
        assert_eq!(
            reach(mounted),
            Reach::Unchecked,
            "a volume's own path cannot say whether it is local"
        );
    }

    #[test]
    fn refuses_a_folder_off_the_drives_on_windows_without_looking_at_it_sec_06() {
        for share in [
            r"\\files\team",
            r"\\.\GLOBALROOT\Device\Mup\files\team",
            r"\\.\\UNC\files\team",
        ] {
            let note = folder_refusal(share, true, |folder| panic!("looked at {folder}"));
            assert_eq!(note, unreached_note(share));
        }
        assert_eq!(folder_refusal("//files/team", false, |_| true), None);
        assert_eq!(folder_refusal(r"C:\Accounts\me", true, |_| true), None);
        let gone = folder_refusal(r"C:\gone", true, |_| false);
        assert_eq!(gone, Some(missing_folder_note(r"C:\gone")));
        assert!(missing_folder_note("/gone").contains("/gone"));
    }

    /// A holder from TRC 0.8.0 restarts in the folder its shell reported unchecked, so the core refuses that restart
    /// when the folder leads off the drive letters or cannot be checked (review round 5).
    #[test]
    fn refuses_an_unchecked_restart_off_the_drives_sec_06() {
        assert_eq!(restart_refusal_for(r"C:\x", Reach::Drives), None);
        for reach in [Reach::Elsewhere, Reach::Unchecked] {
            let reason = restart_refusal_for(r"\\files\team", reach).unwrap();
            assert!(reason.contains(r"in \\files\team without checking it"), "{reason}");
            assert!(reason.contains("duplicate the session instead"), "{reason}");
        }
        assert!(unchecked_restart_refusal(r"\\files\team").is_some());
    }

    #[test]
    fn starts_in_the_home_folder_off_the_drives_on_windows_and_says_why_sec_06() {
        let note = folder_refusal(r"\\files\team", true, |_| true);
        assert_eq!(note, note_for(r"\\files\team", Reach::Elsewhere));
        assert!(note.unwrap().contains("outside this computer's drive letters"));
        let unchecked = note_for(r"C:\x", Reach::Unchecked).unwrap();
        assert!(
            unchecked.contains(r"could not check that the folder C:\x stays"),
            "{unchecked}"
        );
        assert_eq!(note_for(r"C:\x", Reach::Drives), None);
        assert_eq!(folder_refusal("/srv/app", false, |_| true), None);
    }

    #[test]
    fn puts_the_home_folder_where_the_user_typed_a_tilde_us_1_7_2() {
        let home = Path::new("/home/me");
        let below = |folder: &str| home.join(folder).to_string_lossy().into_owned();
        assert_eq!(from_home("~", "/home/me"), "/home/me");
        assert_eq!(from_home("~/", "/home/me"), below(""));
        assert_eq!(from_home("~/src", "/home/me"), below("src"));
        assert_eq!(from_home("~//etc", "/home/me"), below("etc"));
        for unchanged in ["~root/src", "/srv/~", "src", ""] {
            assert_eq!(from_home(unchanged, "/home/me"), unchanged);
        }
    }

    /// A link table for `reach_with`, keyed by the link's path.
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
        assert_eq!(reach_with(r"C:\repo\plain\x", &read), Reach::Drives);
        assert_eq!(reach_with(r"C:\repo\local\x", &read), Reach::Drives);
        assert_eq!(reach_with(r"C:\repo\local\up\x", &read), Reach::Drives);
        assert_eq!(reach_with(r"C:\repo\share\x", &read), Reach::Elsewhere);
        assert_eq!(reach_with(r"C:\repo\verbatim", &read), Reach::Elsewhere);
        assert_eq!(reach_with(r"C:\repo\local\up\out\x", &read), Reach::Elsewhere);
        let back = reach_with(r"C:\repo\x\..\share\x", &read);
        assert_eq!(back, Reach::Elsewhere, "`..` is taken back before links are followed");
        let looped = reach_with(r"C:\loop\x", &read);
        assert_eq!(
            looped,
            Reach::Unchecked,
            "a link to itself is followed at most 63 times"
        );
        let unreadable = |_: &Path| -> io::Result<Option<PathBuf>> { Err(io::ErrorKind::PermissionDenied.into()) };
        assert_eq!(reach_with(r"C:\repo\x", &unreadable), Reach::Unchecked);
    }

    /// A folder mounted from a volume is a link to `\\?\Volume{…}\`, local or not, which its path cannot say (review
    /// round 5).
    #[cfg(windows)]
    #[test]
    fn cannot_check_a_folder_mounted_from_a_volume() {
        let table: &'static [(&str, &str)] = &[(r"C:\mnt\data", r"\\?\Volume{0b9d2e5a-1c2d-4e5f-8a9b-0c1d2e3f4a5b}\")];
        assert_eq!(reach_with(r"C:\mnt\data\x", &links(table)), Reach::Unchecked);
    }

    /// In a `\\?\` path Windows follows a link before the `..` after it, so `\\?\C:\repo\share\..\x` reaches the share
    /// (review round 4); outside one, Windows takes `..` back first, as `lexical` does. A relative link target is taken
    /// from the link's folder, a junction's `\\?\` target too, where joining it takes its `..` back.
    #[cfg(windows)]
    #[test]
    fn refuses_dots_in_a_verbatim_path_unseen_sec_06() {
        let table: &'static [(&str, &str)] = &[
            (r"C:\repo\share", r"\\files\team"),
            (r"C:\repo\junction", r"\\?\C:\real"),
            (r"\\?\C:\real\up", r"..\out"),
            (r"\\?\C:\out", r"\\files\team"),
            (r"\\?\C:\real\side", r"..\other"),
        ];
        let read = links(table);
        for verbatim in [
            r"\\?\C:\repo\share\..\x",
            r"\\?\C:\repo\x\.\y",
            r"\\?\C:\repo\x\..",
            r"\\?\C:\a/../b",
        ] {
            let looked = |_: &Path| -> io::Result<Option<PathBuf>> { panic!("looked at {verbatim}") };
            assert_eq!(reach_with(verbatim, &looked), Reach::Unchecked, "{verbatim}");
        }
        assert_eq!(reach_with(r"C:\repo\share\..\x", &read), Reach::Drives);
        assert_eq!(reach_with(r"C:\repo\junction\x", &read), Reach::Drives);
        assert_eq!(reach_with(r"C:\repo\junction\side\x", &read), Reach::Drives);
        assert_eq!(reach_with(r"C:\repo\junction\up\x", &read), Reach::Elsewhere);
    }

    /// Reads a real junction, as `mklink /J` makes one, through the standard library, as `reach` does.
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
        assert_eq!(reach(&junction.join("inside").to_string_lossy()), Reach::Drives);
        std::fs::remove_dir(&junction).unwrap();
        std::fs::remove_dir_all(&root).unwrap();
    }
}
