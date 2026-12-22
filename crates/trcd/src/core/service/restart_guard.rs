//! Restarts of a session whose holder predates holder protocol 5, TRC 0.8.0's: such a holder starts the shell again in
//! the folder its shell last reported without checking it, and terminal output can forge that folder (SEC-06). So on
//! Windows the core restarts such a session only once its processes ended, after it checked the folder, and only when
//! the folder did not change meanwhile: output the shell wrote as it ended reaches the holder for up to a second after
//! the end, as ConPTY passes the last frames on, and the core a second later at the holder's next status.

use std::time::Duration;

use tokio::sync::oneshot;
use tokio::time::Instant;

use crate::reported_folder::{Reach, restart_refusal_for};

/// How long the core waits for the check of an older holder's folder before it refuses the restart as unchecked.
pub const CHECK_TIMEOUT: Duration = Duration::from_secs(5);
/// How long after the request the core answers at the soonest, so output the shell wrote as it ended has reached it.
pub const SETTLE: Duration = Duration::from_secs(3);
/// Why the core refuses to restart a running session whose holder predates holder protocol 5.
pub const LIVE_REFUSAL: &str = "This session started before TRC 0.8.1, which restarts a running session in whatever folder its output last named without checking it; stop the session first, or duplicate it.";

/// The reason a restart in `folder` is refused, from `check`, or `None` when it may go ahead; no folder needs no
/// check. `check` runs on a thread of its own, which the runtime never waits for, as a dead drive may hold it up for
/// good, and no answer within `timeout` counts as unchecked. It answers no sooner than `settle` after it began.
pub async fn settled_check(
    folder: Option<String>,
    check: impl FnOnce(&str) -> Option<String> + Send + 'static,
    timeout: Duration,
    settle: Duration,
) -> Option<String> {
    let settled = Instant::now() + settle;
    let refusal = match folder {
        None => None,
        Some(folder) => {
            let (checked, answer) = oneshot::channel();
            let shown = folder.clone();
            std::thread::spawn(move || {
                let _ = checked.send(check(&folder));
            });
            match tokio::time::timeout(timeout, answer).await {
                Ok(Ok(refusal)) => refusal,
                Ok(Err(_)) | Err(_) => restart_refusal_for(&shown, Reach::Unchecked),
            }
        }
    };
    tokio::time::sleep_until(settled).await;
    refusal
}

/// Whether a checked restart may go ahead, given the session now, as whether its processes run and its folder, or
/// `None` when it is gone: not when they run again, nor when its folder is no longer the one checked, which output the
/// shell wrote as it ended may have changed; otherwise as the check said.
pub fn verdict(
    now: Option<(bool, Option<&str>)>,
    checked: Option<&str>,
    refusal: Option<String>,
) -> Result<(), String> {
    let Some((live, folder)) = now else {
        return Ok(());
    };
    if live {
        return Err(LIVE_REFUSAL.to_owned());
    }
    if folder != checked {
        let shown = folder.or(checked).unwrap_or_default();
        return Err(restart_refusal_for(shown, Reach::Unchecked).unwrap_or_default());
    }
    refusal.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHARE: &str = r"\\files\team";
    const HOME: &str = r"C:\Accounts\me";

    #[tokio::test]
    async fn answers_with_the_check_no_sooner_than_it_settled() {
        let started = Instant::now();
        let refusal = settled_check(Some(SHARE.into()), |_| Some("refused".into()), CHECK_TIMEOUT, ms(300)).await;
        assert_eq!(refusal.as_deref(), Some("refused"));
        assert!(started.elapsed() >= ms(300));
        let started = Instant::now();
        assert_eq!(
            settled_check(None, |_| panic!("checked no folder"), CHECK_TIMEOUT, ms(200)).await,
            None
        );
        assert!(started.elapsed() >= ms(200));
    }

    /// A check a dead drive holds up gives way to a refusal as unchecked once the timeout passed (review round 7).
    #[tokio::test]
    async fn refuses_as_unchecked_when_the_check_takes_too_long() {
        let slow = |_: &str| {
            std::thread::sleep(Duration::from_secs(2));
            None
        };
        let started = Instant::now();
        let refusal = settled_check(Some(SHARE.into()), slow, ms(100), ms(0)).await.unwrap();
        assert!(
            started.elapsed() < Duration::from_secs(1),
            "the timeout let the answer go"
        );
        assert!(
            refusal.contains(SHARE) && refusal.contains("could not be checked"),
            "{refusal}"
        );
    }

    /// The session as it is when the check answers decides: running again, or a folder output changed meanwhile,
    /// refuses the restart (review round 7).
    #[test]
    fn decides_by_the_session_as_it_is_when_the_check_answers() {
        assert_eq!(verdict(Some((false, Some(HOME))), Some(HOME), None), Ok(()));
        assert_eq!(
            verdict(None, Some(HOME), None),
            Ok(()),
            "a session gone is restart's to answer"
        );
        assert_eq!(verdict(Some((false, None)), None, None), Ok(()));
        assert_eq!(
            verdict(Some((true, Some(HOME))), Some(HOME), None),
            Err(LIVE_REFUSAL.to_owned())
        );
        let changed = verdict(Some((false, Some(SHARE))), Some(HOME), None).unwrap_err();
        assert!(
            changed.contains(SHARE) && changed.contains("could not be checked"),
            "{changed}"
        );
        let appeared = verdict(Some((false, Some(SHARE))), None, None).unwrap_err();
        assert!(appeared.contains(SHARE), "{appeared}");
        let refused = verdict(Some((false, Some(SHARE))), Some(SHARE), Some("refused".into()));
        assert_eq!(refused, Err("refused".to_owned()));
    }

    fn ms(millis: u64) -> Duration {
        Duration::from_millis(millis)
    }
}
