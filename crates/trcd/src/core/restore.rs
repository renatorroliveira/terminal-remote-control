//! What the core does with a session whose holder is gone (US-3.1, P-40, P-41): restore it in a new shell below its
//! saved scrollback and a marker, or keep it listed as it was, with its saved scrollback.

use trc_protocol::{EndCause, ExitStatus, SessionState};

use super::store::SessionMeta;
use crate::time::format_utc;

/// What happens to a session whose holder is gone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Recovery {
    /// The same shell starts again below the saved scrollback and a marker.
    Restore {
        /// Whether the host restarted since the session last ran.
        after_host_restart: bool,
    },
    /// The session stays ended, with its saved scrollback.
    Keep {
        /// What ended its processes, when they were running; none for one that had exited or been stopped.
        ended: Option<EndCause>,
    },
}

/// Decides a session's recovery from its record and the host's boot ID now: one that was running and that the user
/// had not stopped or closed is restored unless its restore is off, however recently it was last restored (US-3.1.3).
/// A holder that keeps ending while the core runs is stopped by [`super::relaunch`] instead.
pub fn recovery(meta: &SessionMeta, boot_id: Option<&str>) -> Recovery {
    let after_host_restart = matches!((meta.boot_id.as_deref(), boot_id), (Some(then), Some(now)) if then != now);
    let was_running = matches!(meta.info.state, SessionState::Starting | SessionState::Running);
    if !was_running {
        return Recovery::Keep { ended: None };
    }
    if meta.spec.options.restore {
        return Recovery::Restore { after_host_restart };
    }
    Recovery::Keep {
        ended: Some(if after_host_restart {
            EndCause::HostRestart
        } else {
            EndCause::ProcessesEnded
        }),
    }
}

/// The line below a restored session's saved scrollback (US-3.1.4).
pub fn restore_marker(after_host_restart: bool, at: u64) -> String {
    if after_host_restart {
        format!(
            "Session restored after restart on {}. Previous processes ended.",
            format_utc(at)
        )
    } else {
        format!("Session restored on {}. Previous processes ended.", format_utc(at))
    }
}

/// The line below the saved scrollback of a session started again after its holder was gone, as the holder's own
/// restart marks it (US-1.10.3).
pub fn restart_marker(at: u64) -> String {
    format!("[Restarted at {}]", format_utc(at))
}

/// The line below the saved scrollback of a session that stays ended because its processes ended (P-41).
pub fn ended_marker(cause: EndCause, at: u64) -> String {
    match cause {
        EndCause::HostRestart => format!("Session ended by a restart of the host on {}.", format_utc(at)),
        EndCause::ProcessesEnded | EndCause::Unspecified => {
            format!("Session ended on {}: its processes ended.", format_utc(at))
        }
    }
}

/// The line that says a restored shell starts in the home folder, as its folder is gone (US-3.1.7).
pub fn missing_folder_note(folder: &str) -> String {
    format!("The folder {folder} no longer exists, so the shell starts in your home folder.")
}

/// The line that says a restored shell starts in the home folder, as its folder is on none of this computer's drives.
pub fn unreached_folder_note(folder: &str) -> String {
    format!(
        "The folder {folder} is not on one of this computer's drives, and a restore reaches no other computer, so the shell starts in your home folder."
    )
}

/// Why a restored shell cannot start in `folder`, as the line to show, or `None` when it can. On Windows only a
/// folder on a drive letter is looked at, and any other is refused unseen: the shell reported it, so terminal output
/// may have named it, and looking at a folder on a share connects to its server, which no escape sequence may make
/// happen without a user action (SEC-06). Windows reaches a share through many spellings, so none is listed.
pub fn folder_refusal(folder: &str, windows: bool, exists: impl FnOnce(&str) -> bool) -> Option<String> {
    if windows && !is_drive_path(folder) {
        Some(unreached_folder_note(folder))
    } else if exists(folder) {
        None
    } else {
        Some(missing_folder_note(folder))
    }
}

/// Whether a Windows path is on a drive letter, `C:\…` or `C:/…`, also behind `\\?\`. A letter mapped to a share
/// reaches only a server the user connected it to.
pub fn is_drive_path(path: &str) -> bool {
    let local = path.strip_prefix(r"\\?\").unwrap_or(path);
    let bytes = local.as_bytes();
    bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && (bytes[2] == b'\\' || bytes[2] == b'/')
}

/// The exit status of a session its processes ended without (P-41).
pub fn ended_exit(cause: EndCause) -> ExitStatus {
    ExitStatus {
        code: None,
        signal: None,
        ended: Some(cause),
    }
}

#[cfg(test)]
mod tests {
    use trc_protocol::RestoreInfo;

    use super::*;
    use crate::core::store::sample_meta;

    const NOW: u64 = 1_794_400_000_000;

    fn meta(state: SessionState, restore: bool) -> SessionMeta {
        sample_meta("0123456789abcdef", 0, state, restore)
    }

    #[test]
    fn restores_a_running_session_and_says_whether_the_host_restarted() {
        let running = meta(SessionState::Running, true);
        assert_eq!(
            recovery(&running, Some("boot-1")),
            Recovery::Restore {
                after_host_restart: false
            }
        );
        assert_eq!(
            recovery(&running, Some("boot-2")),
            Recovery::Restore {
                after_host_restart: true
            }
        );
        assert_eq!(
            recovery(&running, None),
            Recovery::Restore {
                after_host_restart: false
            }
        );
    }

    #[test]
    fn keeps_a_session_ended_when_its_restore_is_off() {
        assert_eq!(
            recovery(&meta(SessionState::Running, false), Some("boot-2")),
            Recovery::Keep {
                ended: Some(EndCause::HostRestart)
            }
        );
        assert_eq!(
            recovery(&meta(SessionState::Starting, false), Some("boot-1")),
            Recovery::Keep {
                ended: Some(EndCause::ProcessesEnded)
            }
        );
    }

    #[test]
    fn keeps_a_session_that_had_exited_or_been_stopped_as_it_was() {
        for state in [SessionState::Exited, SessionState::Stopped, SessionState::FailedToStart] {
            assert_eq!(
                recovery(&meta(state, true), Some("boot-2")),
                Recovery::Keep { ended: None }
            );
        }
    }

    #[test]
    fn restores_a_session_again_however_recently_it_was_restored() {
        let mut again = meta(SessionState::Running, true);
        again.info.restored = Some(RestoreInfo {
            at: NOW - 1_000,
            after_host_restart: false,
        });
        assert_eq!(
            recovery(&again, Some("boot-1")),
            Recovery::Restore {
                after_host_restart: false
            }
        );
    }

    #[test]
    fn writes_the_prd_marker_lines() {
        assert_eq!(
            restore_marker(true, 0),
            "Session restored after restart on 1970-01-01 00:00:00 UTC. Previous processes ended."
        );
        assert_eq!(
            restore_marker(false, 0),
            "Session restored on 1970-01-01 00:00:00 UTC. Previous processes ended."
        );
        assert_eq!(
            ended_marker(EndCause::HostRestart, 0),
            "Session ended by a restart of the host on 1970-01-01 00:00:00 UTC."
        );
        assert!(missing_folder_note("/gone").contains("/gone"));
    }

    /// Spellings Windows resolves to a share, review round 2 found, besides the plain ones (SEC-06).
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
        for other in SHARES
            .iter()
            .copied()
            .chain([r"\\.\C:\x", "C:", "C:x", r"Accounts\me", "/home/me", ""])
        {
            assert!(!is_drive_path(other), "{other}");
        }
    }

    #[test]
    fn refuses_a_folder_off_the_drives_on_windows_without_looking_at_it_sec_06() {
        for share in SHARES {
            let note = folder_refusal(share, true, |folder| panic!("looked at {folder}")).unwrap();
            assert!(note.contains("not on one of this computer's drives"), "{note}");
        }
        assert_eq!(folder_refusal("//files/team", false, |_| true), None);
        assert_eq!(folder_refusal(r"C:\Accounts\me", true, |_| true), None);
        assert_eq!(
            folder_refusal(r"C:\gone", true, |_| false),
            Some(missing_folder_note(r"C:\gone"))
        );
    }
}
