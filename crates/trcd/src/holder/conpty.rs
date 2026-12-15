//! A shell in a Windows pseudoconsole (US-6.2.2, P-99): spawning, input, output, resizing and the stop sequence, with
//! the same interface as the Unix PTY so the holder's event loop is the same on every OS.
//!
//! The pseudoconsole comes from Microsoft's redistributable `conpty.dll` beside the binary, which runs the
//! `OpenConsole.exe` beside it, so every Windows 11 version behaves alike (P-99); without it, from Windows' own. The
//! shell starts suspended, joins a job object of the session's own, then runs, so Stop can end every process it
//! started (US-6.2.4). Output is read on a dedicated thread into a small bounded channel, so a program blocks on its
//! writes while the event loop is busy, as on Unix (D-19). Dropping the [`Pty`] closes the pseudoconsole, which sends
//! the close request to every console program in it, as closing a terminal window does; the reader then passes on
//! what was left and ends.

use std::collections::BTreeMap;
use std::ffi::{OsStr, c_void};
use std::fs::File;
use std::io::{ErrorKind, Read, Write};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::Path;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc as std_mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use thiserror::Error;
use tokio::sync::{mpsc, oneshot};
use trc_protocol::{ExitStatus, TerminalSize};
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::Console::{COORD, HPCON};
use windows_sys::Win32::System::LibraryLoader::{
    GetProcAddress, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};
use windows_sys::Win32::System::Pipes::CreatePipe;
use windows_sys::Win32::System::Threading::{
    CREATE_SUSPENDED, CREATE_UNICODE_ENVIRONMENT, CreateProcessW, DeleteProcThreadAttributeList,
    EXTENDED_STARTUPINFO_PRESENT, INFINITE, InitializeProcThreadAttributeList, LPPROC_THREAD_ATTRIBUTE_LIST,
    PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, PROCESS_INFORMATION, ResumeThread, STARTF_USESTDHANDLES, STARTUPINFOEXW,
    UpdateProcThreadAttribute, WaitForSingleObject,
};

use super::stop_plan::StopSignal;
use crate::win::job::Job;
use crate::win::process::{command_line, environment_block, exit_code};

/// Bytes read from the pseudoconsole in one go.
const READ_SIZE: usize = 32 * 1024;
/// The exit code a session's processes get when Stop ends them after the grace period.
const STOPPED_EXIT_CODE: u32 = 1;
/// How long the console host's output must stay quiet, after the program ended, before the pseudoconsole closes, so
/// the frame it paints last reaches the session; and the longest that wait may take.
const QUIET: Duration = Duration::from_millis(100);
const MOST_QUIET_WAIT: Duration = Duration::from_secs(1);

/// What to run in the pseudoconsole.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpawnSpec {
    /// Absolute path of the program.
    pub program: String,
    /// Arguments after the program name.
    pub args: Vec<String>,
    /// Unused on Windows, which has no login shells; kept so the holder builds the same spec everywhere.
    pub login: bool,
    /// The working directory; the profile folder when absent or missing.
    pub cwd: Option<String>,
    /// The complete environment; nothing else is inherited.
    pub env: BTreeMap<String, String>,
    /// The initial size.
    pub size: TerminalSize,
}

/// Why a process could not start.
#[derive(Debug, Error)]
#[error("{0}")]
pub struct SpawnError(String);

impl From<std::io::Error> for SpawnError {
    fn from(error: std::io::Error) -> Self {
        Self(error.to_string())
    }
}

/// The running process's output and exit.
pub struct PtyOutput {
    /// Chunks of output, closed when the pseudoconsole has closed and its output is drained.
    pub chunks: mpsc::Receiver<Vec<u8>>,
    /// The exit status, sent once when the process ends.
    pub exit: oneshot::Receiver<ExitStatus>,
}

/// The most reply bytes that may wait for the program (SEC-06, NFR-09), as on Unix.
pub const REPLY_BUDGET: usize = 64 * 1024;

/// Bytes for the program: what the user typed, or the emulator's reply to a query.
enum Input {
    Typed(Vec<u8>),
    Reply(Vec<u8>),
}

type CreateFn = unsafe extern "system" fn(COORD, HANDLE, HANDLE, u32, *mut HPCON) -> i32;
type ResizeFn = unsafe extern "system" fn(HPCON, COORD) -> i32;
type CloseFn = unsafe extern "system" fn(HPCON);
type Exported = unsafe extern "system" fn() -> isize;

/// The pseudoconsole functions, from `conpty.dll` or from Windows.
struct Api {
    create: CreateFn,
    resize: ResizeFn,
    close: CloseFn,
    /// Whether these come from the redistributable beside the binary.
    redistributable: bool,
}

unsafe extern "system" fn inbox_create(size: COORD, input: HANDLE, output: HANDLE, flags: u32, pc: *mut HPCON) -> i32 {
    // SAFETY: the caller passes what CreatePseudoConsole asks.
    unsafe { windows_sys::Win32::System::Console::CreatePseudoConsole(size, input, output, flags, pc) }
}

unsafe extern "system" fn inbox_resize(pc: HPCON, size: COORD) -> i32 {
    // SAFETY: the caller passes an open pseudoconsole.
    unsafe { windows_sys::Win32::System::Console::ResizePseudoConsole(pc, size) }
}

unsafe extern "system" fn inbox_close(pc: HPCON) {
    // SAFETY: the caller passes an open pseudoconsole, closed once.
    unsafe { windows_sys::Win32::System::Console::ClosePseudoConsole(pc) }
}

/// The pseudoconsole functions to use, found once.
fn api() -> &'static Api {
    static API: OnceLock<Api> = OnceLock::new();
    API.get_or_init(|| {
        redistributable().unwrap_or(Api {
            create: inbox_create,
            resize: inbox_resize,
            close: inbox_close,
            redistributable: false,
        })
    })
}

/// Whether the session's pseudoconsoles come from the redistributable `conpty.dll` beside the binary.
pub fn uses_redistributable() -> bool {
    api().redistributable
}

/// Loads `conpty.dll` from the binary's own folder only, never from the search path.
fn redistributable() -> Option<Api> {
    let folder = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let path = folder.join("conpty.dll");
    if !path.is_file() {
        return None;
    }
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` is a NUL-terminated absolute path; the library stays loaded for the process's life.
    let module = unsafe {
        LoadLibraryExW(
            wide.as_ptr(),
            null_mut(),
            LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
        )
    };
    if module.is_null() {
        return None;
    }
    // SAFETY: `module` is loaded, and each name is NUL-terminated.
    let symbol = |name: &[u8]| unsafe { GetProcAddress(module, name.as_ptr()) };
    let (create, resize, close) = (
        symbol(b"ConptyCreatePseudoConsole\0")?,
        symbol(b"ConptyResizePseudoConsole\0")?,
        symbol(b"ConptyClosePseudoConsole\0")?,
    );
    // SAFETY: conpty.h declares these exports with exactly these signatures.
    unsafe {
        Some(Api {
            create: std::mem::transmute::<Exported, CreateFn>(create),
            resize: std::mem::transmute::<Exported, ResizeFn>(resize),
            close: std::mem::transmute::<Exported, CloseFn>(close),
            redistributable: true,
        })
    }
}

/// An open pseudoconsole, closed once.
struct Console {
    handle: Mutex<Option<HPCON>>,
}

impl Console {
    fn resize(&self, size: TerminalSize) -> Result<(), SpawnError> {
        let Ok(guard) = self.handle.lock() else {
            return Ok(());
        };
        let Some(handle) = *guard else {
            return Ok(());
        };
        // SAFETY: `handle` is an open pseudoconsole, kept open while the lock is held.
        let result = unsafe { (api().resize)(handle, coord(size)) };
        if result < 0 {
            return Err(SpawnError(format!(
                "the pseudoconsole could not be resized ({result:#x})"
            )));
        }
        Ok(())
    }

    /// Closes the pseudoconsole on a thread of its own: closing waits for the console host to finish, which may wait
    /// for the reader to drain its output.
    fn close(self: &Arc<Self>) {
        self.close_after(None);
    }

    /// Closes the pseudoconsole once its output has been quiet for [`QUIET`], as counted by `reads`, or after
    /// [`MOST_QUIET_WAIT`]: the console host paints the screen in frames, and the last one comes after the program ends.
    fn close_after(self: &Arc<Self>, reads: Option<Arc<AtomicU64>>) {
        let Some(handle) = self.handle.lock().ok().and_then(|mut guard| guard.take()) else {
            return;
        };
        std::thread::spawn(move || {
            if let Some(reads) = reads {
                let started = std::time::Instant::now();
                let mut seen = reads.load(Ordering::Acquire);
                while started.elapsed() < MOST_QUIET_WAIT {
                    std::thread::sleep(QUIET);
                    let now = reads.load(Ordering::Acquire);
                    if now == seen {
                        break;
                    }
                    seen = now;
                }
            }
            // SAFETY: `handle` is an open pseudoconsole, taken out so it is closed once.
            unsafe { (api().close)(handle) };
        });
    }
}

/// A process running in a pseudoconsole.
pub struct Pty {
    console: Arc<Console>,
    job: Job,
    input: std_mpsc::Sender<Input>,
    replies: Arc<AtomicUsize>,
    pid: u32,
    process: Arc<OwnedHandle>,
    /// How many reads the output thread has made, which tells when the console host has gone quiet.
    reads: Arc<AtomicU64>,
}

impl Pty {
    /// Starts `spec.program` in a new pseudoconsole, inside a job of the session's own. Everything is set up before the
    /// program runs, so a failure never leaves a started program behind.
    pub fn spawn(spec: &SpawnSpec) -> Result<(Self, PtyOutput), SpawnError> {
        let (input_read, input_write) = pipe()?;
        let (output_read, output_write) = pipe()?;
        let mut handle: HPCON = 0;
        // SAFETY: both pipe ends are open, and `handle` is a valid out-pointer.
        let result = unsafe {
            (api().create)(
                coord(spec.size),
                input_read.as_raw_handle(),
                output_write.as_raw_handle(),
                0,
                &raw mut handle,
            )
        };
        if result < 0 {
            return Err(SpawnError(format!(
                "the pseudoconsole could not be created ({result:#x})"
            )));
        }
        drop((input_read, output_write));
        let console = Arc::new(Console {
            handle: Mutex::new(Some(handle)),
        });
        let job = Job::new()?;
        let started = start_in(spec, handle, &job);
        let (process, pid) = match started {
            Ok(started) => started,
            Err(error) => {
                console.close();
                return Err(error);
            }
        };
        let process = Arc::new(process);
        let (chunks_tx, chunks) = mpsc::channel(2);
        let (exit_tx, exit) = oneshot::channel();
        let (input, input_rx) = std_mpsc::channel();
        let replies = Arc::new(AtomicUsize::new(0));
        let queued = Arc::clone(&replies);
        let reader = File::from(output_read);
        let writer = File::from(input_write);
        let reads = Arc::new(AtomicU64::new(0));
        let counted = Arc::clone(&reads);
        std::thread::spawn(move || read_output(reader, &chunks_tx, &counted));
        std::thread::spawn(move || write_input(writer, &input_rx, &queued));
        let waited = Arc::clone(&process);
        std::thread::spawn(move || {
            // SAFETY: `waited` is an open process handle.
            unsafe { WaitForSingleObject(waited.as_raw_handle(), INFINITE) };
            let code = exit_code(&waited);
            let _ = exit_tx.send(ExitStatus {
                code: code.map(|code| code as i32),
                signal: None,
                ended: None,
            });
        });
        Ok((
            Self {
                console,
                job,
                input,
                replies,
                pid,
                process,
                reads,
            },
            PtyOutput { chunks, exit },
        ))
    }

    /// Queues input for the process. Input never waits behind output.
    pub fn write(&self, bytes: Vec<u8>) {
        let _ = self.input.send(Input::Typed(bytes));
    }

    /// Queues the emulator's reply to a query, or drops it when [`REPLY_BUDGET`] bytes already wait.
    pub fn reply(&self, bytes: Vec<u8>) {
        if self.replies.load(Ordering::Acquire) + bytes.len() > REPLY_BUDGET {
            return;
        }
        self.replies.fetch_add(bytes.len(), Ordering::AcqRel);
        let _ = self.input.send(Input::Reply(bytes));
    }

    /// Reply bytes queued and not yet written to the program.
    pub fn queued_reply_bytes(&self) -> usize {
        self.replies.load(Ordering::Acquire)
    }

    /// Resizes the pseudoconsole, which tells the programs in it (US-1.11.3).
    pub fn resize(&self, size: TerminalSize) -> Result<(), SpawnError> {
        self.console.resize(size)
    }

    /// Sends one step of the stop sequence (US-6.2.4): the close request first, by closing the pseudoconsole; once the
    /// grace period has passed, every process in the session's job ends.
    pub fn signal(&self, signal: StopSignal) {
        match signal {
            StopSignal::Hangup => self.console.close(),
            StopSignal::Terminate | StopSignal::Kill => {
                let _ = self.job.terminate(STOPPED_EXIT_CODE);
                if exit_code(&self.process).is_none() {
                    let _ = crate::win::process::terminate(self.pid, STOPPED_EXIT_CODE);
                }
            }
        }
    }

    /// The process ID.
    pub fn pid(&self) -> u32 {
        self.pid
    }

    /// Windows keeps no working folder another process may read; the shell reports its own (OSC 7, US-5.1).
    pub fn cwd(&self) -> Option<String> {
        None
    }
}

impl Drop for Pty {
    /// Closes the pseudoconsole: at once while the program runs, as a terminal window closes; once its output went
    /// quiet when it has ended, so its last frame is not lost.
    fn drop(&mut self) {
        if exit_code(&self.process).is_some() {
            self.console.close_after(Some(Arc::clone(&self.reads)));
        } else {
            self.console.close();
        }
    }
}

fn coord(size: TerminalSize) -> COORD {
    COORD {
        X: i16::try_from(size.cols).unwrap_or(i16::MAX),
        Y: i16::try_from(size.rows).unwrap_or(i16::MAX),
    }
}

fn pipe() -> Result<(OwnedHandle, OwnedHandle), SpawnError> {
    let (mut read, mut write) = (null_mut(), null_mut());
    // SAFETY: both out-pointers are valid; the handles are not inheritable.
    if unsafe { CreatePipe(&raw mut read, &raw mut write, null(), 0) } == 0 {
        return Err(std::io::Error::last_os_error().into());
    }
    // SAFETY: CreatePipe returned two handles this function now owns.
    unsafe { Ok((OwnedHandle::from_raw_handle(read), OwnedHandle::from_raw_handle(write))) }
}

/// Creates the program suspended in pseudoconsole `console`, puts it in `job`, then lets it run.
fn start_in(spec: &SpawnSpec, console: HPCON, job: &Job) -> Result<(OwnedHandle, u32), SpawnError> {
    let mut attributes = AttributeList::new()?;
    attributes.set_pseudoconsole(console)?;
    let args: Vec<&OsStr> = spec.args.iter().map(OsStr::new).collect();
    let mut command = command_line(OsStr::new(&spec.program), &args);
    let application: Vec<u16> = OsStr::new(&spec.program).encode_wide().chain(Some(0)).collect();
    let env: Vec<(String, String)> = spec
        .env
        .iter()
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    let block = environment_block(&env);
    let directory: Vec<u16> = OsStr::new(&working_directory(spec))
        .encode_wide()
        .chain(Some(0))
        .collect();
    // SAFETY: STARTUPINFOEXW is plain data; its size and attribute list are set below.
    let mut startup: STARTUPINFOEXW = unsafe { std::mem::zeroed() };
    startup.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
    // Null standard handles, named as such, so the program never takes this process's own, redirected ones, and uses
    // the pseudoconsole's.
    startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    startup.lpAttributeList = attributes.as_ptr();
    // SAFETY: PROCESS_INFORMATION is plain data the call fills in.
    let mut information: PROCESS_INFORMATION = unsafe { std::mem::zeroed() };
    // SAFETY: every string is NUL-terminated, the command line is writable, the environment block is double-NUL-
    // terminated UTF-16, the attribute list holds the pseudoconsole, and no handle is inherited.
    let ok = unsafe {
        CreateProcessW(
            application.as_ptr(),
            command.as_mut_ptr(),
            null(),
            null(),
            0,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT | CREATE_SUSPENDED,
            block.as_ptr().cast::<c_void>(),
            directory.as_ptr(),
            (&raw const startup).cast(),
            &raw mut information,
        )
    };
    if ok == 0 {
        return Err(SpawnError(format!(
            "{}: {}",
            spec.program,
            std::io::Error::last_os_error()
        )));
    }
    // SAFETY: CreateProcessW returned handles this function now owns.
    let (process, thread) = unsafe {
        (
            OwnedHandle::from_raw_handle(information.hProcess),
            OwnedHandle::from_raw_handle(information.hThread),
        )
    };
    if let Err(error) = job.assign(&process) {
        let _ = crate::win::process::terminate(information.dwProcessId, STOPPED_EXIT_CODE);
        return Err(error.into());
    }
    // SAFETY: `thread` is the suspended main thread of the new process.
    unsafe { ResumeThread(thread.as_raw_handle()) };
    Ok((process, information.dwProcessId))
}

fn working_directory(spec: &SpawnSpec) -> String {
    let profile = || {
        spec.env
            .iter()
            .find(|(name, _)| name.eq_ignore_ascii_case("USERPROFILE"))
            .map(|(_, value)| value.clone())
    };
    spec.cwd
        .clone()
        .filter(|cwd| Path::new(cwd).is_dir())
        .or_else(profile)
        .unwrap_or_else(|| std::env::var("SystemDrive").map_or_else(|_| r"C:\".into(), |drive| format!(r"{drive}\")))
}

/// A process-thread attribute list holding one pseudoconsole.
struct AttributeList {
    buffer: Vec<u64>,
    initialized: bool,
}

impl AttributeList {
    fn new() -> Result<Self, SpawnError> {
        let mut size = 0_usize;
        // SAFETY: a null list asks only for the size one attribute needs.
        unsafe { InitializeProcThreadAttributeList(null_mut(), 1, 0, &raw mut size) };
        let mut list = Self {
            buffer: vec![0_u64; size.div_ceil(size_of::<u64>())],
            initialized: false,
        };
        // SAFETY: the buffer holds `size` bytes, aligned for the list.
        if unsafe { InitializeProcThreadAttributeList(list.as_ptr(), 1, 0, &raw mut size) } == 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        list.initialized = true;
        Ok(list)
    }

    fn as_ptr(&mut self) -> LPPROC_THREAD_ATTRIBUTE_LIST {
        self.buffer.as_mut_ptr().cast()
    }

    fn set_pseudoconsole(&mut self, console: HPCON) -> Result<(), SpawnError> {
        // SAFETY: the list is initialized, and the attribute's value is the pseudoconsole handle itself, passed by
        // value as the documentation asks.
        let ok = unsafe {
            UpdateProcThreadAttribute(
                self.as_ptr(),
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                console as *const c_void,
                size_of::<HPCON>(),
                null_mut(),
                null(),
            )
        };
        if ok == 0 {
            return Err(std::io::Error::last_os_error().into());
        }
        Ok(())
    }
}

impl Drop for AttributeList {
    fn drop(&mut self) {
        if self.initialized {
            // SAFETY: the list was initialized and is deleted once.
            unsafe { DeleteProcThreadAttributeList(self.as_ptr()) };
        }
    }
}

fn read_output(mut reader: File, chunks: &mpsc::Sender<Vec<u8>>, reads: &AtomicU64) {
    let mut buffer = vec![0; READ_SIZE];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) => return,
            Ok(read) => {
                reads.fetch_add(1, Ordering::AcqRel);
                if chunks.blocking_send(buffer[..read].to_vec()).is_err() {
                    return;
                }
            }
            Err(error) if error.kind() == ErrorKind::Interrupted => {}
            Err(_) => return,
        }
    }
}

fn write_input(mut writer: File, input: &std_mpsc::Receiver<Input>, replies: &AtomicUsize) {
    while let Ok(next) = input.recv() {
        let (Input::Typed(bytes) | Input::Reply(bytes)) = &next;
        let written = writer.write_all(bytes).is_ok();
        if let Input::Reply(bytes) = &next {
            replies.fetch_sub(bytes.len(), Ordering::AcqRel);
        }
        if !written {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    fn spec(command: &str) -> SpawnSpec {
        let system_root = std::env::var("SystemRoot").unwrap();
        SpawnSpec {
            program: format!(r"{system_root}\System32\cmd.exe"),
            args: vec!["/d".into(), "/v:on".into(), "/c".into(), command.into()],
            login: false,
            cwd: None,
            env: BTreeMap::from([("SystemRoot".into(), system_root), ("TRC_MARK".into(), "marked".into())]),
            size: TerminalSize { cols: 100, rows: 30 },
        }
    }

    /// Everything the session printed, once the program has ended and the pseudoconsole closed.
    async fn drained(pty: Pty, output: &mut PtyOutput) -> (String, ExitStatus) {
        let status = tokio::time::timeout(Duration::from_secs(10), &mut output.exit)
            .await
            .unwrap()
            .unwrap();
        drop(pty);
        let mut text = Vec::new();
        while let Ok(Some(chunk)) = tokio::time::timeout(Duration::from_secs(5), output.chunks.recv()).await {
            text.extend(chunk);
        }
        (String::from_utf8_lossy(&text).into_owned(), status)
    }

    #[tokio::test]
    async fn runs_a_program_with_only_the_given_environment_and_reports_its_exit() {
        let (pty, mut output) = Pty::spawn(&spec("echo mark=!TRC_MARK! user=!USERNAME!& exit /b 3")).unwrap();
        let (text, status) = drained(pty, &mut output).await;
        assert!(text.contains("mark=marked user=!USERNAME!"), "{text:?}");
        assert_eq!(status.code, Some(3));
    }

    #[tokio::test]
    async fn delivers_input_and_resizes() {
        let (pty, mut output) = Pty::spawn(&spec(
            r"set /p line=& echo got:!line!& !SystemRoot!\System32\mode.com con",
        ))
        .unwrap();
        pty.resize(TerminalSize { cols: 132, rows: 43 }).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        pty.write(b"hello\r".to_vec());
        let (text, status) = drained(pty, &mut output).await;
        assert!(text.contains("got:hello"), "{text:?}");
        assert!(text.contains("132"), "{text:?}");
        assert_eq!(status.code, Some(0));
    }

    #[tokio::test]
    async fn the_stop_sequence_ends_every_process_the_program_started() {
        let (pty, mut output) = Pty::spawn(&spec("ping -n 60 127.0.0.1")).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        pty.signal(StopSignal::Terminate);
        let status = tokio::time::timeout(Duration::from_secs(5), &mut output.exit)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(status.code, Some(STOPPED_EXIT_CODE as i32));
    }

    #[tokio::test]
    async fn the_close_request_ends_a_console_program() {
        let (pty, mut output) = Pty::spawn(&spec("ping -n 60 127.0.0.1")).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        pty.signal(StopSignal::Hangup);
        let status = tokio::time::timeout(Duration::from_secs(10), &mut output.exit).await;
        assert!(status.is_ok(), "the program outlived the close request");
    }

    #[tokio::test]
    async fn keeps_replies_within_their_budget_while_the_program_reads_nothing() {
        let (pty, _output) = Pty::spawn(&spec("ping -n 3 127.0.0.1")).unwrap();
        for _ in 0..10_000 {
            pty.reply(vec![b'r'; 1_024]);
        }
        assert!(
            pty.queued_reply_bytes() <= REPLY_BUDGET,
            "{} bytes queued",
            pty.queued_reply_bytes()
        );
    }

    #[tokio::test]
    async fn reports_a_missing_program() {
        let mut missing = spec("");
        missing.program = r"C:\nonexistent\shell.exe".into();
        missing.args.clear();
        assert!(Pty::spawn(&missing).is_err());
    }
}
