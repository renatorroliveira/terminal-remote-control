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

/// The line that says a restored shell starts in the home folder, as its folder is on a network share.
pub fn network_folder_note(folder: &str) -> String {
    format!(
        "The folder {folder} is on a network share, which a restore does not connect to, so the shell starts in your home folder."
    )
}

/// Why a restored shell cannot start in `folder`, as the line to show, or `None` when it can. On Windows a folder on
/// a network share is refused without being looked at: the shell reported it, so terminal output may have named it,
/// and looking at it connects to its server, which no escape sequence may make happen without a user action (SEC-06).
pub fn folder_refusal(folder: &str, windows: bool, exists: impl FnOnce(&str) -> bool) -> Option<String> {
    if windows && is_share_path(folder) {
        Some(network_folder_note(folder))
    } else if exists(folder) {
        None
    } else {
        Some(missing_folder_note(folder))
    }
}

/// Whether a Windows path names a folder on a network share, `\\server\share\…` or `//server/share/…`; a `\\?\` or
/// `\\.\` path does only through `UNC`.
pub fn is_share_path(path: &str) -> bool {
    let bytes = path.as_bytes();
    let separator = |byte: u8| byte == b'\\' || byte == b'/';
    if bytes.len() < 3 || !separator(bytes[0]) || !separator(bytes[1]) {
        return false;
    }
    match bytes[2] {
        b'?' | b'.' => path
            .get(4..8)
            .is_some_and(|unc| unc.eq_ignore_ascii_case("UNC\\") || unc.eq_ignore_ascii_case("UNC/")),
        byte => !separator(byte),
    }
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

    #[test]
    fn knows_a_share_path_from_a_local_one() {
        for share in [
            r"\\files\team",
            "//files/team/x",
            r"\\?\UNC\files\team",
            r"\\?\unc\files\team",
        ] {
            assert!(is_share_path(share), "{share}");
        }
        for local in [
            r"C:\Accounts\me",
            "/home/me",
            r"\\?\C:\Accounts\me",
            r"\\.\C:\x",
            "///x",
            r"\\",
            "",
        ] {
            assert!(!is_share_path(local), "{local}");
        }
    }

    #[test]
    fn refuses_a_share_folder_on_windows_without_looking_at_it_sec_06() {
        let never = |folder: &str| -> bool { panic!("looked at {folder}") };
        let note = folder_refusal(r"\\attacker\share\x", true, never).unwrap();
        assert!(note.contains("network share"), "{note}");
        assert_eq!(folder_refusal("//attacker/share", false, |_| true), None);
        assert_eq!(folder_refusal(r"C:\Accounts\me", true, |_| true), None);
        assert_eq!(
            folder_refusal(r"C:\gone", true, |_| false),
            Some(missing_folder_note(r"C:\gone"))
        );
    }
}
