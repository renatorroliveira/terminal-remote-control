//! `atspi-probe`: prints, as JSON, what AT-SPI2 reports for an app (PRD §11.2, D-76), as `uia-probe` does with UI
//! Automation. `focused <pid> <timeout-ms>` waits until an element of `pid` has the focus and reports its role, name,
//! text, caret, selection and their bounds, the calls Orca makes (A11Y-01, A11Y-04, A11Y-06); `caret <pid> <ms>`
//! listens that long for the caret to move and reports what GNOME Magnifier then asks of the element that said so, to
//! follow it (A11Y-06.3); `focus-moves <pid> <ms>` listens that long for elements that take the focus, asking the app
//! nothing before, as KMag and KDE's Zoom on X11 do; `announcements <pid> <ms>` listens that long for what the app asks a screen reader to say, as
//! Orca does (A11Y-02, A11Y-12.1);
//! `at <pid> <x> <y>` reports the element and the line of text under a point of the app's window, as Orca's mouse
//! review does (A11Y-06.5); `tree <pid>` lists the app's elements, to find out why one of the others failed.
//! Exit status 0 on success, 1 when nothing could be read, 64 for a malformed command line.

#[cfg(target_os = "linux")]
mod accessible;
#[cfg(target_os = "linux")]
mod probe;

/// Exit status for a malformed command line (`EX_USAGE`).
const EXIT_USAGE: u8 = 64;

fn main() -> std::process::ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    run(&args)
}

#[cfg(target_os = "linux")]
fn run(args: &[String]) -> std::process::ExitCode {
    let parts: Vec<&str> = args.iter().map(String::as_str).collect();
    let report = match parts.as_slice() {
        ["focused", pid, timeout] => match (pid.parse(), timeout.parse()) {
            (Ok(pid), Ok(timeout)) => probe::focused(pid, std::time::Duration::from_millis(timeout)),
            _ => return usage(),
        },
        ["caret", pid, time] => match (pid.parse(), time.parse()) {
            (Ok(pid), Ok(time)) => probe::caret(pid, std::time::Duration::from_millis(time)),
            _ => return usage(),
        },
        ["focus-moves", pid, time] => match (pid.parse(), time.parse()) {
            (Ok(pid), Ok(time)) => probe::focus_moves(pid, std::time::Duration::from_millis(time)),
            _ => return usage(),
        },
        ["announcements", pid, time] => match (pid.parse(), time.parse()) {
            (Ok(pid), Ok(time)) => probe::announcements(pid, std::time::Duration::from_millis(time)),
            _ => return usage(),
        },
        ["at", pid, x, y] => match (pid.parse(), x.parse(), y.parse()) {
            (Ok(pid), Ok(x), Ok(y)) => probe::at(pid, x, y),
            _ => return usage(),
        },
        ["tree", pid] => match pid.parse() {
            Ok(pid) => probe::tree(pid),
            Err(_) => return usage(),
        },
        _ => return usage(),
    };
    let (report, status) = match report {
        Ok(report) => (report, 0),
        Err(error) => (serde_json::json!({ "error": error }), 1),
    };
    println!("{report}");
    std::process::ExitCode::from(status)
}

#[cfg(target_os = "linux")]
fn usage() -> std::process::ExitCode {
    eprintln!(
        "usage: atspi-probe focused <pid> <ms> | caret <pid> <ms> | focus-moves <pid> <ms> | announcements <pid> <ms> | at <pid> <x> <y> | tree <pid>"
    );
    std::process::ExitCode::from(EXIT_USAGE)
}

#[cfg(not(target_os = "linux"))]
fn run(_args: &[String]) -> std::process::ExitCode {
    eprintln!("atspi-probe: AT-SPI2 exists only on Linux");
    std::process::ExitCode::from(EXIT_USAGE)
}
