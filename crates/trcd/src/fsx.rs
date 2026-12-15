//! File operations the daemon's state needs on every OS (SEC-05, NFR-08): private files that never follow a planted
//! link, replacing a file by renaming over it, and syncing a folder so a rename survives a crash. On Unix files are
//! created 0600 with `O_NOFOLLOW`; on Windows they inherit the private folder's DACL, a link is opened as itself, a
//! rename an antivirus or the indexer briefly blocks is tried again (P-95), and NTFS journals renames itself.

use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;

/// How long a rename blocked by another process holding the file is tried again.
#[cfg(windows)]
const RENAME_RETRY: std::time::Duration = std::time::Duration::from_secs(1);

/// Opens `path` for writing, creating it private when missing and never following a link at its end; `append` writes
/// at the end on Unix, `truncate` empties it. Windows opens an appending file for plain writing, as an append-only
/// handle cannot cut the file back; the caller seeks to the end.
pub fn open_private(path: &Path, append: bool, truncate: bool) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.create(true).write(true).truncate(truncate);
    #[cfg(unix)]
    options.append(append);
    #[cfg(windows)]
    let _ = append;
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options
            .mode(0o600)
            .custom_flags(rustix::fs::OFlags::NOFOLLOW.bits().cast_signed());
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT);
    }
    options.open(path)
}

/// Renames `from` over `to`.
pub fn replace(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        std::fs::rename(from, to)
    }
    #[cfg(windows)]
    {
        let started = std::time::Instant::now();
        loop {
            match std::fs::rename(from, to) {
                Err(error) if sharing_violation(&error) && started.elapsed() < RENAME_RETRY => {
                    std::thread::sleep(std::time::Duration::from_millis(20));
                }
                result => return result,
            }
        }
    }
}

#[cfg(windows)]
fn sharing_violation(error: &io::Error) -> bool {
    use windows_sys::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION};
    [ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION, ERROR_ACCESS_DENIED]
        .iter()
        .any(|code| error.raw_os_error() == Some(*code as i32))
}

/// Syncs the folder `dir`, so a rename in it survives a crash. Windows has no such call for folders; NTFS journals
/// the rename itself.
pub fn sync_dir(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        File::open(dir)?.sync_all()
    }
    #[cfg(windows)]
    {
        let _ = dir;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};

    use super::*;

    #[test]
    fn writes_privately_and_replaces_a_file() {
        let dir = crate::test_support::temp_dir("fsx");
        let path = dir.join("meta.json");
        let temporary = dir.join("meta.json.new");
        open_private(&path, false, true).unwrap().write_all(b"old").unwrap();
        open_private(&temporary, false, true)
            .unwrap()
            .write_all(b"new")
            .unwrap();
        let held = File::open(&path).unwrap();
        replace(&temporary, &path).unwrap();
        drop(held);
        let mut text = String::new();
        File::open(&path).unwrap().read_to_string(&mut text).unwrap();
        assert_eq!(text, "new");
        assert!(!temporary.exists());
        sync_dir(&dir).unwrap();
        let mut appended = open_private(&path, true, false).unwrap();
        std::io::Seek::seek(&mut appended, std::io::SeekFrom::End(0)).unwrap();
        appended.write_all(b"!").unwrap();
        drop(appended);
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "new!");
    }
}
