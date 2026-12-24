//! `uia-probe`: prints, as JSON, what Windows UI Automation reports for an app (PRD §11.2, D-69), as `ax-probe` does
//! with macOS's AX API. `focused <pid> <timeout-ms>` waits until the focused element belongs to `pid` and reports its
//! control type, name, keyboard focus, text and the bounds of its selection and caret (A11Y-01, A11Y-04, A11Y-06);
//! `at <x> <y>` reports the line of text under a screen point, the call a client reading from the pointer makes (A11Y-06.5);
//! `msaa-focused <pid> <timeout-ms>` reports the focused object, its text, caret and selection through MSAA and
//! IAccessible2, and the MSAA system caret (A11Y-13); `msaa-at <x> <y>` reports the object MSAA finds under a screen point and the text IAccessible2 reads there, the
//! calls NVDA's and JAWS' mouse tracking make (A11Y-06.5);
//! `announcements <pid> <ms>` listens that long for what the app asks a screen reader to say, as NVDA does (A11Y-02,
//! A11Y-12.1);
//! `foreground <pid>` brings the process's window to the foreground, which a test's app can't take by itself.
//! Exit status 0 on success, 1 when nothing could be read, 64 for a malformed command line.

// The `implement` macro names `::windows_core`, which this crate has only as `windows::core`: this makes the two one,
// without a dependency of its own.
#[cfg(windows)]
extern crate self as windows_core;
#[cfg(windows)]
use windows::core::*;

#[cfg(windows)]
mod accessible_text;
#[cfg(windows)]
mod announcements;
#[cfg(windows)]
mod foreground;
#[cfg(windows)]
mod json;
#[cfg(windows)]
mod msaa;
#[cfg(windows)]
mod msaa_focus;
#[cfg(windows)]
mod probe;

/// Exit status for a malformed command line (`EX_USAGE`).
const EXIT_USAGE: u8 = 64;

fn main() -> std::process::ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    #[cfg(windows)]
    use_physical_pixels();
    run(&args)
}

/// Makes the probe aware of each monitor's scale, so the points it takes and the bounds it reports are in physical
/// screen pixels, as the tests compute them, rather than scaled for a process unaware of DPI.
#[cfg(windows)]
fn use_physical_pixels() {
    use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
    // SAFETY: sets this process's own DPI awareness once, before it creates or reads any window; a failure, as when
    // something set it already, leaves the default.
    let _ = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
}

#[cfg(windows)]
fn run(args: &[String]) -> std::process::ExitCode {
    let report = match args {
        [command, pid, timeout] if command == "focused" => match (pid.parse(), timeout.parse()) {
            (Ok(pid), Ok(timeout)) => probe::focused(pid, std::time::Duration::from_millis(timeout)),
            _ => return usage(),
        },
        [command, pid, timeout] if command == "msaa-focused" => match (pid.parse(), timeout.parse()) {
            (Ok(pid), Ok(timeout)) => msaa_focus::focused(pid, std::time::Duration::from_millis(timeout)),
            _ => return usage(),
        },
        [command, pid, time] if command == "announcements" => match (pid.parse(), time.parse()) {
            (Ok(pid), Ok(time)) => announcements::announcements(pid, std::time::Duration::from_millis(time)),
            _ => return usage(),
        },
        [command, x, y] if command == "at" => match (x.parse(), y.parse()) {
            (Ok(x), Ok(y)) => probe::at(x, y),
            _ => return usage(),
        },
        [command, x, y] if command == "msaa-at" => match (x.parse(), y.parse()) {
            (Ok(x), Ok(y)) => msaa::at(x, y),
            _ => return usage(),
        },
        [command, pid] if command == "foreground" => match pid.parse() {
            Ok(pid) => foreground::foreground(pid),
            Err(_) => return usage(),
        },
        _ => return usage(),
    };
    println!("{}", report.text);
    std::process::ExitCode::from(if report.ok { 0 } else { 1 })
}

#[cfg(not(windows))]
fn run(_args: &[String]) -> std::process::ExitCode {
    eprintln!("uia-probe: UI Automation exists only on Windows");
    std::process::ExitCode::from(EXIT_USAGE)
}

#[cfg(windows)]
fn usage() -> std::process::ExitCode {
    eprintln!(
        "usage: uia-probe focused <pid> <timeout-ms> | uia-probe msaa-focused <pid> <timeout-ms> | uia-probe announcements <pid> <ms> | uia-probe at <x> <y> | uia-probe msaa-at <x> <y> | uia-probe foreground <pid>"
    );
    std::process::ExitCode::from(EXIT_USAGE)
}
