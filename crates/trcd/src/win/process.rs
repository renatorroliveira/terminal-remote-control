//! Processes on Windows: starting the daemon's own processes outside the caller's job object and console (US-6.2.1,
//! P-99), and finding, checking and ending them by handle rather than by signals.

use std::ffi::OsStr;
use std::io;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::{Path, PathBuf};
use std::ptr::null;

use windows_sys::Win32::Foundation::{CloseHandle, ERROR_ACCESS_DENIED, INVALID_HANDLE_VALUE, WAIT_OBJECT_0};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    CREATE_BREAKAWAY_FROM_JOB, CREATE_NEW_PROCESS_GROUP, CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DETACHED_PROCESS,
    GetExitCodeProcess, OpenProcess, PROCESS_INFORMATION, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
    PROCESS_TERMINATE, QueryFullProcessImageNameW, STARTUPINFOW, TerminateProcess, WaitForSingleObject,
};

/// How a process the daemon starts got out of the caller's way.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Escape {
    /// It runs outside every job the caller is in.
    BrokeAway,
    /// A job the caller is in refused breakaway, so it runs inside it and ends when that job does.
    InsideJob,
}

/// A process started detached: no console, its own process group, and outside the caller's job objects when they
/// allow it.
pub struct Detached {
    /// The process.
    pub process: OwnedHandle,
    /// Its ID.
    pub pid: u32,
    /// Whether it left the caller's jobs.
    pub escape: Escape,
}

/// Starts `program` with `args` and, when given, the environment `env` (`NAME=value` entries) in `cwd`, detached.
/// It is created with `CREATE_BREAKAWAY_FROM_JOB`; a job that refuses breakaway gets it started inside instead.
pub fn spawn_detached(
    program: &Path,
    args: &[&OsStr],
    env: Option<&[(String, String)]>,
    cwd: &Path,
) -> io::Result<Detached> {
    let flags = DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_UNICODE_ENVIRONMENT;
    match create(program, args, env, cwd, flags | CREATE_BREAKAWAY_FROM_JOB) {
        Ok((process, pid)) => Ok(Detached {
            process,
            pid,
            escape: Escape::BrokeAway,
        }),
        Err(error) if error.raw_os_error() == Some(ERROR_ACCESS_DENIED as i32) => {
            let (process, pid) = create(program, args, env, cwd, flags)?;
            Ok(Detached {
                process,
                pid,
                escape: Escape::InsideJob,
            })
        }
        Err(error) => Err(error),
    }
}

fn create(
    program: &Path,
    args: &[&OsStr],
    env: Option<&[(String, String)]>,
    cwd: &Path,
    flags: u32,
) -> io::Result<(OwnedHandle, u32)> {
    let mut command_line = command_line(program.as_os_str(), args);
    let application: Vec<u16> = program.as_os_str().encode_wide().chain(Some(0)).collect();
    let directory: Vec<u16> = cwd.as_os_str().encode_wide().chain(Some(0)).collect();
    let block = env.map(environment_block);
    // SAFETY: STARTUPINFOW is plain data; zero with its size set is its default.
    let mut startup: STARTUPINFOW = unsafe { std::mem::zeroed() };
    startup.cb = size_of::<STARTUPINFOW>() as u32;
    // SAFETY: PROCESS_INFORMATION is plain data the call fills in.
    let mut information: PROCESS_INFORMATION = unsafe { std::mem::zeroed() };
    // SAFETY: every string is NUL-terminated, the command line is writable as CreateProcessW asks, the environment
    // block is double-NUL-terminated UTF-16, and no handle is inherited.
    let ok = unsafe {
        CreateProcessW(
            application.as_ptr(),
            command_line.as_mut_ptr(),
            null(),
            null(),
            0,
            flags,
            block.as_ref().map_or(null(), |block| block.as_ptr().cast()),
            directory.as_ptr(),
            &raw const startup,
            &raw mut information,
        )
    };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: CreateProcessW returned handles this function now owns; the thread's is not needed.
    unsafe { CloseHandle(information.hThread) };
    // SAFETY: as above.
    let process = unsafe { OwnedHandle::from_raw_handle(information.hProcess) };
    Ok((process, information.dwProcessId))
}

/// A command line `CommandLineToArgvW` and the C runtime split back into `program` and `args`.
pub fn command_line(program: &OsStr, args: &[&OsStr]) -> Vec<u16> {
    let mut line = Vec::new();
    quote_into(&mut line, program);
    for arg in args {
        line.push(u16::from(b' '));
        quote_into(&mut line, arg);
    }
    line.push(0);
    line
}

fn quote_into(line: &mut Vec<u16>, arg: &OsStr) {
    let units: Vec<u16> = arg.encode_wide().collect();
    let needs_quotes = units.is_empty()
        || units
            .iter()
            .any(|&unit| unit == u16::from(b' ') || unit == u16::from(b'\t') || unit == u16::from(b'"'));
    if !needs_quotes {
        line.extend(units);
        return;
    }
    line.push(u16::from(b'"'));
    let mut backslashes = 0;
    for unit in units {
        if unit == u16::from(b'\\') {
            backslashes += 1;
            continue;
        }
        let doubled = if unit == u16::from(b'"') {
            backslashes * 2 + 1
        } else {
            backslashes
        };
        line.extend(std::iter::repeat_n(u16::from(b'\\'), doubled));
        backslashes = 0;
        line.push(unit);
    }
    line.extend(std::iter::repeat_n(u16::from(b'\\'), backslashes * 2));
    line.push(u16::from(b'"'));
}

/// A `CreateProcessW` environment block, sorted by name without regard to case as Windows asks.
pub fn environment_block(env: &[(String, String)]) -> Vec<u16> {
    let mut sorted: Vec<&(String, String)> = env.iter().collect();
    sorted.sort_by_key(|(name, _)| name.to_uppercase());
    let mut block = Vec::new();
    for (name, value) in sorted {
        block.extend(format!("{name}={value}").encode_utf16());
        block.push(0);
    }
    if block.is_empty() {
        block.push(0);
    }
    block.push(0);
    block
}

/// The full path of process `pid`'s executable, when the process exists and may be queried.
pub fn executable_of(pid: u32) -> Option<PathBuf> {
    let process = open(pid, PROCESS_QUERY_LIMITED_INFORMATION).ok()?;
    let mut buffer = vec![0_u16; 32 * 1024];
    let mut length = buffer.len() as u32;
    // SAFETY: `buffer` holds `length` UTF-16 units, which the call updates to the length written.
    let ok = unsafe { QueryFullProcessImageNameW(process.as_raw_handle(), 0, buffer.as_mut_ptr(), &raw mut length) };
    if ok == 0 {
        return None;
    }
    Some(PathBuf::from(String::from_utf16_lossy(&buffer[..length as usize])))
}

/// Whether process `pid` still runs.
pub fn is_running(pid: u32) -> bool {
    let Ok(process) = open(pid, PROCESS_SYNCHRONIZE) else {
        return false;
    };
    // SAFETY: `process` is an open process handle; a zero timeout only asks whether it has ended.
    unsafe { WaitForSingleObject(process.as_raw_handle(), 0) != WAIT_OBJECT_0 }
}

/// Ends process `pid` with `exit_code`.
pub fn terminate(pid: u32, exit_code: u32) -> io::Result<()> {
    let process = open(pid, PROCESS_TERMINATE)?;
    // SAFETY: `process` is an open process handle with terminate access.
    if unsafe { TerminateProcess(process.as_raw_handle(), exit_code) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

/// The exit code of a process that has ended, or `None` while it runs. Whether it ended is asked of the process
/// itself, as a program may exit with 259, which `GetExitCodeProcess` also reports for one that still runs.
pub fn exit_code(process: &OwnedHandle) -> Option<u32> {
    // SAFETY: `process` is an open process handle; a zero timeout only asks whether it has ended.
    if unsafe { WaitForSingleObject(process.as_raw_handle(), 0) } != WAIT_OBJECT_0 {
        return None;
    }
    let mut code = 0_u32;
    // SAFETY: `process` is an open process handle and `code` a valid out-pointer.
    let ok = unsafe { GetExitCodeProcess(process.as_raw_handle(), &raw mut code) };
    (ok != 0).then_some(code)
}

/// The IDs of every process whose executable lies under `folder`.
pub fn processes_under(folder: &Path) -> Vec<u32> {
    let folder = folder.to_string_lossy().to_lowercase();
    let folder = folder
        .strip_prefix(r"\\?\")
        .unwrap_or(&folder)
        .trim_end_matches('\\')
        .to_owned();
    every_process()
        .into_iter()
        .filter(|&pid| {
            executable_of(pid).is_some_and(|exe| {
                let exe = exe.to_string_lossy().to_lowercase();
                let exe = exe.strip_prefix(r"\\?\").unwrap_or(&exe).to_owned();
                exe.starts_with(&format!("{folder}\\"))
            })
        })
        .collect()
}

fn every_process() -> Vec<u32> {
    // SAFETY: a process snapshot takes no pointers; an invalid result is checked below.
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE {
        return Vec::new();
    }
    // SAFETY: the snapshot handle is owned here and closed on drop.
    let snapshot = unsafe { OwnedHandle::from_raw_handle(snapshot) };
    // SAFETY: PROCESSENTRY32W is plain data with its size set.
    let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
    entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
    let mut pids = Vec::new();
    // SAFETY: `snapshot` is a process snapshot and `entry` a valid out-pointer with its size set.
    let mut more = unsafe { Process32FirstW(snapshot.as_raw_handle(), &raw mut entry) } != 0;
    while more {
        pids.push(entry.th32ProcessID);
        // SAFETY: as above.
        more = unsafe { Process32NextW(snapshot.as_raw_handle(), &raw mut entry) } != 0;
    }
    pids
}

fn open(pid: u32, access: u32) -> io::Result<OwnedHandle> {
    // SAFETY: OpenProcess takes no pointers; a null result is checked below.
    let process = unsafe { OpenProcess(access, 0, pid) };
    if process.is_null() {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: OpenProcess returned a handle this function now owns.
    Ok(unsafe { OwnedHandle::from_raw_handle(process) })
}

/// Waits up to `timeout_ms` for `process` to end; true when it has.
pub fn wait(process: &OwnedHandle, timeout_ms: u32) -> bool {
    // SAFETY: `process` is an open process handle.
    unsafe { WaitForSingleObject(process.as_raw_handle(), timeout_ms) == WAIT_OBJECT_0 }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(program: &str, args: &[&str]) -> String {
        let args: Vec<&OsStr> = args.iter().map(OsStr::new).collect();
        let mut wide = command_line(OsStr::new(program), &args);
        wide.pop();
        String::from_utf16(&wide).unwrap()
    }

    #[test]
    fn quotes_arguments_as_windows_splits_them() {
        assert_eq!(line(r"C:\t\trcd.exe", &["core"]), r"C:\t\trcd.exe core");
        assert_eq!(
            line(r"C:\Program Files\t.exe", &["a b"]),
            r#""C:\Program Files\t.exe" "a b""#
        );
        assert_eq!(line("p", &[r#"say "hi""#]), r#"p "say \"hi\"""#);
        assert_eq!(line("p", &[r"C:\dir with space\"]), r#"p "C:\dir with space\\""#);
        assert_eq!(line("p", &[""]), r#"p """#);
    }

    #[test]
    fn sorts_the_environment_block_without_regard_to_case() {
        let block = environment_block(&[("b".into(), "2".into()), ("A".into(), "1".into())]);
        assert_eq!(String::from_utf16_lossy(&block), "A=1\0b=2\0\0");
        assert_eq!(environment_block(&[]), [0, 0]);
    }

    #[test]
    fn starts_finds_and_ends_a_detached_process() {
        let system_root = std::env::var("SystemRoot").unwrap();
        let ping = Path::new(&system_root).join(r"System32\PING.EXE");
        let started = spawn_detached(
            &ping,
            &[OsStr::new("-n"), OsStr::new("30"), OsStr::new("127.0.0.1")],
            Some(&[("SystemRoot".into(), system_root.clone())]),
            Path::new(&system_root),
        )
        .unwrap();
        assert!(is_running(started.pid));
        let exe = executable_of(started.pid).unwrap();
        assert!(
            exe.to_string_lossy().to_lowercase().ends_with(r"system32\ping.exe"),
            "{}",
            exe.display()
        );
        assert!(processes_under(&Path::new(&system_root).join("System32")).contains(&started.pid));
        assert_eq!(exit_code(&started.process), None);
        terminate(started.pid, 7).unwrap();
        assert!(wait(&started.process, 5_000));
        assert_eq!(exit_code(&started.process), Some(7));
        assert!(!is_running(started.pid));
    }

    /// 259 is also what Windows reports for a process that still runs; one that ended with it has still ended.
    #[test]
    fn tells_an_exit_with_259_from_a_running_process() {
        let system_root = std::env::var("SystemRoot").unwrap();
        let cmd = Path::new(&system_root).join(r"System32\cmd.exe");
        let started = spawn_detached(
            &cmd,
            &[OsStr::new("/d"), OsStr::new("/c"), OsStr::new("exit 259")],
            Some(&[("SystemRoot".into(), system_root.clone())]),
            Path::new(&system_root),
        )
        .unwrap();
        assert!(wait(&started.process, 5_000));
        assert_eq!(exit_code(&started.process), Some(259));
    }
}
