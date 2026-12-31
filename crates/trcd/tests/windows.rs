//! The Windows daemon driven over its named pipe the way the app drives it, from an install in a private root:
//! profiles, sessions in ConPTY, a core that dies or restarts while its holders keep the sessions, the bridge, and the
//! local bootstrap that installs and removes the daemon (US-6.2, US-2.5, US-3.3, P-99 to P-101, SEC-02, SEC-04.4).
#![cfg(windows)]

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};

use trc_protocol::frame::{self, Frame, FrameDecoder, FrameKind};
use trc_protocol::{
    AttachMode, ClientMessage, CreateSessionSpec, ErrorCode, Integration, PROTOCOL_VERSION, ProfileOrigin,
    ServerMessage, ServiceManager, SessionActivity, SessionChange, SessionId, SessionInfo, SessionOptions,
    SessionState, ShellKind, ShellProfile, TerminalSize,
};
use trcd::frame_io::{FrameReader, FrameSender};
use trcd::holder::protocol::{HolderCommand, HolderEvent, HolderSpec, HolderStatus};
use trcd::ipc::ReadHalf;
use trcd::run_dir::RunDir;

const WAIT: Duration = Duration::from_secs(20);
const SIZE: TerminalSize = TerminalSize { cols: 100, rows: 30 };

static NEXT: AtomicU32 = AtomicU32::new(0);

/// Copies the program cargo just built, once nothing else holds it open: a virus scanner may, for a moment, as on
/// GitHub's runners.
fn copy_program(from: &Path, to: &Path) {
    const SHARING_VIOLATION: i32 = 32;
    let started = Instant::now();
    while let Err(error) = std::fs::copy(from, to) {
        let held = error.raw_os_error() == Some(SHARING_VIOLATION);
        assert!(
            held && started.elapsed() < WAIT,
            "copying {} to {}: {error}",
            from.display(),
            to.display()
        );
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// A private install root under the temporary folder holding a copy of the built `trcd.exe`, with the pseudoconsole
/// the app ships beside it when `TRC_TEST_CONPTY` names a folder holding it, as `pnpm rust:check` stages it (P-99).
struct Installed {
    base: PathBuf,
    root: PathBuf,
    binary: PathBuf,
}

impl Installed {
    fn new() -> Self {
        // With the time, as Windows soon gives a process's ID to another, whose folder may still be in use.
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!(
            "trct-{}-{}-{nanos}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::create_dir_all(&base).unwrap();
        let root = base.join("r");
        let user = trcd::user::current().unwrap();
        trcd::private_dir::ensure_private_dir(&root, &user).unwrap();
        let version_dir = root.join("versions").join("test");
        std::fs::create_dir_all(&version_dir).unwrap();
        let binary = version_dir.join("trcd.exe");
        copy_program(Path::new(env!("CARGO_BIN_EXE_trcd")), &binary);
        if let Some(staged) = std::env::var_os("TRC_TEST_CONPTY") {
            for (name, sha256) in trcd::bootstrap::COMPANIONS {
                let copied = version_dir.join(name);
                std::fs::copy(Path::new(&staged).join(name), &copied).unwrap();
                assert_eq!(trcd::digest::sha256_file(&copied).unwrap(), sha256, "{name}");
            }
        }
        Self {
            root: std::fs::canonicalize(&root).unwrap(),
            base,
            binary: std::fs::canonicalize(&binary).unwrap(),
        }
    }

    fn run(&self) -> RunDir {
        RunDir::for_root(&self.root, &trcd::user::current().unwrap())
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut command = Command::new(&self.binary);
        command
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        command
    }

    /// Starts a core and waits until its pipe takes connections.
    fn start_core(&self) -> Core {
        let child = Core(self.command(&["core"]).spawn().unwrap());
        let pipe = self.run().core_socket();
        let deadline = Instant::now() + WAIT;
        while !trcd::win::pipe::is_served(&pipe) {
            assert!(Instant::now() < deadline, "the core never served {}", pipe.display());
            std::thread::sleep(Duration::from_millis(20));
        }
        child
    }

    /// The process holding the core's lock.
    fn core_pid(&self) -> Option<u32> {
        trcd::upgrade::running_core(&self.run()).and_then(|core| u32::try_from(core.pid).ok())
    }
}

/// A core this test started, ended and waited for when dropped, if it still runs.
struct Core(Child);

impl Core {
    /// Waits until the core ends by itself.
    fn ended(&mut self) {
        let deadline = Instant::now() + WAIT;
        while self.0.try_wait().unwrap().is_none() {
            assert!(Instant::now() < deadline, "the core did not end");
            std::thread::sleep(Duration::from_millis(20));
        }
    }
}

impl Drop for Core {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

impl Drop for Installed {
    /// Ends every process the binaries of each install under the base folder run, as holders outlive their core by
    /// design, removes the Run value a bridge may have written for each, then the base folder, even after a test
    /// failed halfway.
    fn drop(&mut self) {
        let roots: Vec<PathBuf> = std::fs::read_dir(&self.base)
            .map(|entries| entries.filter_map(Result::ok).map(|entry| entry.path()).collect())
            .unwrap_or_default();
        for _ in 0..3 {
            for root in &roots {
                for pid in trcd::win::process::processes_under(&root.join("versions")) {
                    let _ = trcd::win::process::terminate(pid, 1);
                }
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        for root in roots {
            let _ = trcd::autostart::unregister(&std::fs::canonicalize(&root).unwrap_or(root));
        }
        let _ = std::fs::remove_dir_all(&self.base);
    }
}

/// An app-side connection to the core's pipe.
struct AppClient {
    reader: FrameReader<ReadHalf>,
    sender: FrameSender,
    messages: Vec<ServerMessage>,
    output: BTreeMap<u32, Vec<u8>>,
    /// How many of PowerShell's untrusted-publisher questions each stream has had answered.
    answered: BTreeMap<u32, usize>,
    /// The folder of module files whose question each stream may answer: the shell's own.
    trusted: BTreeMap<u32, PathBuf>,
}

impl AppClient {
    async fn greeted(pipe: &Path) -> (Self, ServerMessage) {
        let stream = trcd::ipc::connect(pipe).await.unwrap();
        assert!(trcd::ipc::is_same_user(&stream));
        let (read, write) = stream.into_split();
        let (sender, _writer) = FrameSender::spawn(write);
        let mut client = Self {
            reader: FrameReader::new(read),
            sender,
            messages: Vec::new(),
            output: BTreeMap::new(),
            answered: BTreeMap::new(),
            trusted: BTreeMap::new(),
        };
        client.send(&ClientMessage::Hello {
            min_proto: 1,
            max_proto: PROTOCOL_VERSION,
            app_version: "test".into(),
            caps: vec![],
            desktop: None,
        });
        let welcome = client.take(|m| matches!(m, ServerMessage::Welcome { .. })).await;
        (client, welcome)
    }

    fn send(&self, message: &ClientMessage) {
        let payload = serde_json::to_vec(message).unwrap();
        assert!(
            self.sender
                .send(frame::encode(FrameKind::Control, 0, &payload).unwrap())
        );
    }

    fn input(&self, stream: u32, text: &str) {
        assert!(
            self.sender
                .send(frame::encode(FrameKind::Input, stream, text.as_bytes()).unwrap())
        );
    }

    async fn take(&mut self, wanted: impl Fn(&ServerMessage) -> bool) -> ServerMessage {
        loop {
            if let Some(index) = self.messages.iter().position(&wanted) {
                return self.messages.remove(index);
            }
            self.step().await;
        }
    }

    async fn until(&mut self, done: impl Fn(&Self) -> bool) {
        while !done(self) {
            self.step().await;
        }
    }

    /// Waits as `until` does, answering "Run once" to each question PowerShell 7 asks under AllSigned before it loads a
    /// Microsoft-signed module file, as it asks in any terminal; "Always run" would trust the publisher for good. Only a
    /// file in `trusted`'s folder for the stream is answered: a question about any other, such as a file of TRC's own,
    /// fails the test.
    async fn until_trusting_once(&mut self, stream: u32, done: impl Fn(&Self) -> bool) {
        loop {
            let answered = self.answered.get(&stream).copied().unwrap_or(0);
            if let Some(file) = publisher_file(&self.text(stream), answered) {
                let folder = self.trusted.get(&stream).expect("no trusted folder for this stream");
                let inside = format!("{}\\", folder.display()).to_lowercase();
                assert!(
                    file.to_lowercase().starts_with(&inside),
                    "PowerShell asked whether to run {file}, outside {inside}"
                );
                self.answered.insert(stream, answered + 1);
                self.input(stream, "R\r");
                continue;
            }
            if done(self) {
                return;
            }
            self.step().await;
        }
    }

    fn text(&self, stream: u32) -> String {
        String::from_utf8_lossy(self.output.get(&stream).map_or(&[][..], Vec::as_slice)).into_owned()
    }

    async fn step(&mut self) {
        let next = tokio::time::timeout(WAIT, self.reader.next()).await;
        let Ok(Ok(Some(frame))) = next else {
            let tails: Vec<String> = self.output.keys().map(|stream| self.text(*stream)).collect();
            panic!(
                "the core went quiet or closed; unread: {:?}; output: {tails:?}",
                self.messages
            );
        };
        self.absorb(frame);
    }

    fn absorb(&mut self, frame: Frame) {
        match frame.kind {
            FrameKind::Control => self.messages.push(serde_json::from_slice(&frame.payload).unwrap()),
            FrameKind::Output => self.output.entry(frame.stream).or_default().extend(frame.payload),
            _ => {}
        }
    }
}

fn spec(profile: &str) -> CreateSessionSpec {
    CreateSessionSpec {
        profile_id: Some(profile.into()),
        cwd: None,
        cwd_reported: None,
        name: None,
        env: BTreeMap::from([("PROMPT".into(), Some("trc$G ".into()))]),
        size: SIZE,
        scrollback_lines: None,
        options: None,
    }
}

async fn create(client: &mut AppClient, request_id: u32, profile: &str) -> SessionInfo {
    create_with(client, request_id, spec(profile)).await
}

async fn create_with(client: &mut AppClient, request_id: u32, spec: CreateSessionSpec) -> SessionInfo {
    client.send(&ClientMessage::Create { request_id, spec });
    let ServerMessage::Created { session, .. } = client
        .take(|m| matches!(m, ServerMessage::Created { request_id: r, .. } if *r == request_id))
        .await
    else {
        unreachable!()
    };
    session
}

async fn until_state(client: &mut AppClient, id: &SessionId, state: SessionState) -> SessionInfo {
    let wanted = |m: &ServerMessage| {
        matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } | SessionChange::Created { session } }
            if &session.id == id && session.state == state)
    };
    match client.take(wanted).await {
        ServerMessage::SessionEvent {
            change: SessionChange::Updated { session } | SessionChange::Created { session },
        } => session,
        _ => unreachable!(),
    }
}

async fn attach(client: &mut AppClient, request_id: u32, id: &SessionId) -> u32 {
    client.send(&ClientMessage::Attach {
        request_id,
        session: id.clone(),
        mode: AttachMode::Full,
        from_offset: None,
    });
    let ServerMessage::Attached { stream, .. } = client
        .take(|m| matches!(m, ServerMessage::Attached { request_id: r, .. } if *r == request_id))
        .await
    else {
        unreachable!()
    };
    stream
}

/// A cmd session, running, attached, at its prompt.
async fn cmd_session(client: &mut AppClient) -> (SessionId, u32) {
    let session = create(client, 1, "detected:cmd").await;
    if session.state != SessionState::Running {
        until_state(client, &session.id, SessionState::Running).await;
    }
    let stream = attach(client, 2, &session.id).await;
    client.until(|c| c.text(stream).contains("trc> ")).await;
    (session.id, stream)
}

/// US-6.2.1: Windows names the startup entry by the program's description, which the warning about a turned-off
/// entry tells the user to look for.
#[test]
fn describes_itself_as_trc_daemon_where_windows_lists_programs() {
    let system_root = std::env::var("SystemRoot").unwrap();
    let powershell = Path::new(&system_root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let script = format!(
        "(Get-Item -LiteralPath '{}').VersionInfo | ForEach-Object {{ \"$($_.FileDescription)|$($_.ProductName)|$($_.FileMinorPart)\" }}",
        env!("CARGO_BIN_EXE_trcd")
    );
    let output = Command::new(powershell)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .unwrap();
    let minor = env!("CARGO_PKG_VERSION_MINOR");
    assert_eq!(
        String::from_utf8_lossy(&output.stdout).trim(),
        format!("TRC daemon|TRC|{minor}")
    );
}

#[tokio::test]
async fn greets_over_its_pipe_and_offers_the_windows_shells() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, welcome) = AppClient::greeted(&installed.run().core_socket()).await;
    let ServerMessage::Welcome { service, details, .. } = welcome else {
        unreachable!()
    };
    let service = service.unwrap();
    assert_eq!(
        service.manager,
        ServiceManager::Detached,
        "no Run value for a test install"
    );
    assert!(
        !service.sessions_end_at_logout,
        "closing the app's connection ends no session (US-2.4.4)"
    );
    let details = details.unwrap();
    assert_eq!(Path::new(&details.install_root), installed.root);
    client.send(&ClientMessage::ListProfiles { request_id: 1 });
    let ServerMessage::Profiles { profiles, .. } = client.take(|m| matches!(m, ServerMessage::Profiles { .. })).await
    else {
        unreachable!()
    };
    assert_eq!(profiles[0].id, "login");
    assert!(matches!(profiles[0].kind, ShellKind::Pwsh | ShellKind::Powershell));
    assert!(profiles.iter().any(|profile| profile.kind == ShellKind::Cmd));
}

#[tokio::test]
async fn runs_a_session_in_conpty_with_input_resize_and_stop() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, stream) = cmd_session(&mut client).await;
    client.input(stream, "echo term=%TERM% program=%TERM_PROGRAM%\r");
    client
        .until(|c| c.text(stream).contains("term=xterm-256color program=trc"))
        .await;
    if std::env::var_os("TRC_TEST_CONPTY").is_some() {
        let running = trcd::win::process::processes_under(&installed.root.join("versions"));
        let executables: Vec<String> = running
            .iter()
            .filter_map(|pid| trcd::win::process::executable_of(*pid))
            .map(|path| path.to_string_lossy().to_lowercase())
            .collect();
        assert!(
            executables
                .iter()
                .any(|path| path.ends_with(r"\versions\test\openconsole.exe")),
            "the session runs no OpenConsole.exe from the install: {executables:?}"
        );
    }
    client.send(&ClientMessage::Resize {
        request_id: 4,
        session: id.clone(),
        size: TerminalSize { cols: 117, rows: 41 },
    });
    client
        .take(|m| matches!(m, ServerMessage::Done { request_id: 4 }))
        .await;
    client.input(stream, "%SystemRoot%\\System32\\mode.com con\r");
    client
        .until(|c| {
            let shown = visible(&c.text(stream));
            shown.contains("Lines:41") && shown.contains("Columns:117")
        })
        .await;
    client.send(&ClientMessage::Stop {
        request_id: 3,
        session: id.clone(),
        grace_ms: Some(500),
    });
    let stopped = until_state(&mut client, &id, SessionState::Stopped).await;
    assert!(stopped.exit.is_some());
}

/// What a PowerShell session types to leave its pseudoconsole and keep running, as a program that ignores the close
/// request would: it detaches, then writes `marker`, which says the close request can no longer reach it, and sleeps.
fn detach_and_sleep(marker: &Path) -> String {
    format!(
        "Add-Type -Name Detach -Namespace Trc -MemberDefinition \
         '[DllImport(\"kernel32.dll\")] public static extern bool FreeConsole();'; \
         [void][Trc.Detach]::FreeConsole(); Set-Content -LiteralPath '{}' -Value detached; Start-Sleep 60\r",
        marker.display()
    )
}

/// US-6.2.4: Stop asks first, by closing the pseudoconsole, and ends the session's job once the grace period has
/// passed, so a program that outlives the close request ends then, not before and not at Windows' own 5 s timeout.
#[tokio::test]
async fn stop_ends_a_program_that_outlives_the_close_request_once_the_grace_period_passed() {
    const GRACE: Duration = Duration::from_millis(1_500);
    // `Add-Type` runs the C# compiler, which takes up to 20 s on a busy runner.
    const DETACHING: Duration = Duration::from_secs(90);
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let session = create(&mut client, 1, "login").await;
    if session.state != SessionState::Running {
        until_state(&mut client, &session.id, SessionState::Running).await;
    }
    let stream = attach(&mut client, 2, &session.id).await;
    client.until(|c| marks(&c.text(stream), "B") >= 1).await;
    let marker = installed.base.join("detached.txt");
    client.input(stream, &detach_and_sleep(&marker));
    let started = Instant::now();
    while !marker.exists() {
        assert!(started.elapsed() < DETACHING, "the session never detached");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let sent = Instant::now();
    client.send(&ClientMessage::Stop {
        request_id: 3,
        session: session.id.clone(),
        grace_ms: Some(u32::try_from(GRACE.as_millis()).unwrap()),
    });
    let stopped = until_state(&mut client, &session.id, SessionState::Stopped).await;
    let took = sent.elapsed();
    assert!(
        took >= GRACE - Duration::from_millis(100),
        "the close request ended it, after {took:?}"
    );
    assert!(took < GRACE * 2, "only the last step ended it, after {took:?}");
    assert!(stopped.exit.is_some());
}

/// Prints `marker` in a cmd session, as output only (the caret is in the typed line, not in what echo prints), and
/// waits until the scrollback file holds it, so it is saved (NFR-08).
async fn print_saved(client: &mut AppClient, installed: &Installed, stream: u32, id: &SessionId, marker: &str) {
    let (head, tail) = marker.split_at(3);
    client.input(stream, &format!("echo {head}^{tail}\r"));
    let file = installed.root.join("sessions").join(&id.0).join("scrollback.log");
    let started = Instant::now();
    while !std::fs::read(&file).is_ok_and(|bytes| String::from_utf8_lossy(&bytes).contains(marker)) {
        assert!(started.elapsed() < WAIT, "{marker} was not saved");
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

/// Waits for the session to report `cwd` as its folder, compared as Windows compares folder names.
async fn until_cwd(client: &mut AppClient, id: &SessionId, cwd: &str) {
    let wanted = |m: &ServerMessage| {
        matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } }
            if &session.id == id && session.cwd.as_deref().is_some_and(|reported| reported.eq_ignore_ascii_case(cwd)))
    };
    client.take(wanted).await;
}

/// Types `cd` and waits for the folder it prints, compared without regard to case; ConPTY may set the window title
/// right before it.
async fn until_cd_prints(client: &mut AppClient, stream: u32, folder: &str) {
    client.input(stream, "cd\r");
    let folder = folder.to_lowercase();
    client
        .until(|c| c.text(stream).to_lowercase().contains(&format!("{folder}\r\n")))
        .await;
}

/// The home folder the core starts shells in, this account's profile folder.
fn profile_folder() -> String {
    std::env::var("USERPROFILE").expect("USERPROFILE")
}

/// Output can report a share as the shell's folder with OSC 7, here from cmd's prompt; a restart then starts the shell
/// in the home folder unseen, says why, and reports that folder in place of the share (SEC-06, review rounds 3 and 4).
#[tokio::test]
async fn restarts_in_the_home_folder_when_output_reported_a_share() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, stream) = cmd_session(&mut client).await;
    client.input(stream, "prompt $E]7;file://h//files/team$E\\trc$G \r");
    until_cwd(&mut client, &id, r"\\files\team").await;
    client.send(&ClientMessage::Restart {
        request_id: 4,
        session: id.clone(),
    });
    client
        .take(|m| matches!(m, ServerMessage::Done { request_id: 4 }))
        .await;
    let note = r"The folder \\files\team is outside this computer's drive letters";
    client.until(|c| c.text(stream).contains(note)).await;
    let home = profile_folder();
    until_cwd(&mut client, &id, &home).await;
    client.until(|c| c.text(stream).matches("trc> ").count() >= 2).await;
    until_cd_prints(&mut client, stream, &home).await;
}

/// Duplicate and a new session in the open session's folder ask for a folder the session reported, which output can
/// forge: a share starts the shell in the home folder unseen, with a line that says why, while a folder the user
/// chose is used as it is (SEC-06, US-1.10.5, review round 4).
#[tokio::test]
async fn starts_a_new_session_in_the_home_folder_when_its_reported_folder_is_a_share() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let reported = CreateSessionSpec {
        cwd: Some(r"\\files\team".into()),
        cwd_reported: Some(true),
        ..spec("detected:cmd")
    };
    let session = create_with(&mut client, 1, reported).await;
    let stream = attach(&mut client, 2, &session.id).await;
    let note = r"The folder \\files\team is outside this computer's drive letters";
    client
        .until(|c| c.text(stream).contains(note) && c.text(stream).contains("trc> "))
        .await;
    until_cd_prints(&mut client, stream, &profile_folder()).await;
    let windows = std::env::var("SystemRoot").expect("SystemRoot");
    let chosen = CreateSessionSpec {
        cwd: Some(windows.clone()),
        ..spec("detected:cmd")
    };
    let session = create_with(&mut client, 3, chosen).await;
    let stream = attach(&mut client, 4, &session.id).await;
    client.until(|c| c.text(stream).contains("trc> ")).await;
    until_cd_prints(&mut client, stream, &windows).await;
    assert!(!client.text(stream).contains("drive letters"));
}

/// The status a holder from TRC 0.8.0 reports: its session in `state`, with `cwd` as its shell's folder.
fn old_status(state: SessionState, cwd: String) -> HolderStatus {
    HolderStatus {
        state,
        pid: Some(1),
        started_at: Some(1),
        last_output_at: None,
        exit: None,
        failure: None,
        title: None,
        cwd: Some(cwd),
        size: SIZE,
        persistence_failure: None,
        integration: None,
        refused_folder: None,
    }
}

/// What an old holder reports first, and a folder it may report later, as its shell's last output does after it ended.
struct OldSession {
    state: SessionState,
    cwd: String,
    later: Option<tokio::sync::oneshot::Receiver<String>>,
}

/// A holder from TRC 0.8.0, which speaks holder protocol 4: it reports its session as `session` says, and says over
/// `restarts` each time the core passes a restart on, which such a holder makes in its shell's folder unchecked.
async fn serve_old_holder(
    mut listener: trcd::ipc::Listener,
    session: OldSession,
    restarts: tokio::sync::mpsc::UnboundedSender<()>,
) {
    let OldSession { state, cwd, mut later } = session;
    let Ok(stream) = listener.accept().await else {
        return;
    };
    let (read, write) = stream.into_split();
    let (sender, _writer) = FrameSender::spawn(write);
    let mut reader = FrameReader::new(read);
    let control =
        |event: &HolderEvent| frame::encode(FrameKind::Control, 0, &serde_json::to_vec(event).unwrap()).unwrap();
    let spec = HolderSpec {
        profile: ShellProfile {
            id: "login".into(),
            name: "Windows PowerShell".into(),
            origin: ProfileOrigin::Login,
            kind: ShellKind::Powershell,
            path: r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe".into(),
            args: vec![],
            login: true,
            env: BTreeMap::new(),
            cwd: None,
            integration: Integration::Auto,
        },
        cwd: Some(cwd.clone()),
        env: BTreeMap::new(),
        size: SIZE,
        scrollback_lines: 1_000,
        home: profile_folder(),
        user: "tester".into(),
        options: Default::default(),
        data_dir: None,
        integration_dir: None,
        cwd_reported: false,
    };
    sender.send(control(&HolderEvent::Hello {
        spec: Some(Box::new(spec)),
        name: None,
        proto: Some(4),
    }));
    sender.send(control(&HolderEvent::Status {
        status: old_status(state, cwd),
    }));
    loop {
        tokio::select! {
            changed = async { later.as_mut()?.await.ok() }, if later.is_some() => {
                later = None;
                if let Some(cwd) = changed {
                    sender.send(control(&HolderEvent::Status { status: old_status(state, cwd) }));
                }
            }
            frame = reader.next() => {
                let Ok(Some(frame)) = frame else {
                    return;
                };
                let command = serde_json::from_slice::<HolderCommand>(&frame.payload);
                if frame.kind == FrameKind::Control && matches!(command, Ok(HolderCommand::Restart { .. })) {
                    let _ = restarts.send(());
                }
            }
        }
    }
}

/// Serves an old holder for session `id` where the core adopts it at start, until the returned task is aborted.
fn plant_old_holder(
    installed: &Installed,
    id: &str,
    session: OldSession,
    restarts: tokio::sync::mpsc::UnboundedSender<()>,
) -> tokio::task::JoinHandle<()> {
    let pipe = installed.run().holder_socket(&SessionId(id.into()));
    let listener = trcd::ipc::Listener::bind(&pipe).unwrap();
    tokio::spawn(serve_old_holder(listener, session, restarts))
}

/// An old session in `state` whose shell reported `cwd`.
fn old(state: SessionState, cwd: &str) -> OldSession {
    OldSession {
        state,
        cwd: cwd.into(),
        later: None,
    }
}

/// Sends a restart and returns the reason the core refused it with, as unsupported.
async fn refused_restart(client: &mut AppClient, request_id: u32, session: &str) -> String {
    client.send(&ClientMessage::Restart {
        request_id,
        session: SessionId(session.into()),
    });
    let refused = client
        .take(|m| matches!(m, ServerMessage::Error { request_id: Some(r), .. } if *r == request_id))
        .await;
    let ServerMessage::Error { code, message, .. } = refused else {
        unreachable!()
    };
    assert_eq!(code, ErrorCode::Unsupported, "{message}");
    message
}

/// A session whose holder came from TRC 0.8.0, before holder protocol 5, restarts its shell in the folder its output
/// last named without checking it, so the core restarts it only once its processes ended, only in a folder on a drive
/// letter, and only when that folder did not change while the core checked it, as the shell's last output may name
/// another after it ended (SEC-06, review rounds 5 to 7).
#[tokio::test]
async fn restarts_an_older_holder_only_once_it_ended_and_only_on_a_drive_letter() {
    let installed = Installed::new();
    let (restarted, mut restarts) = tokio::sync::mpsc::unbounded_channel();
    let home = profile_folder();
    let ended = SessionState::Exited;
    let (change, later) = tokio::sync::oneshot::channel();
    let changing = OldSession {
        later: Some(later),
        ..old(ended, &home)
    };
    let _share = plant_old_holder(
        &installed,
        "00000000000000f4",
        old(ended, r"\\files\team"),
        restarted.clone(),
    );
    let _live = plant_old_holder(
        &installed,
        "00000000000000f5",
        old(SessionState::Running, &home),
        restarted.clone(),
    );
    let _drive = plant_old_holder(&installed, "00000000000000f6", old(ended, &home), restarted.clone());
    let _changing = plant_old_holder(&installed, "00000000000000f7", changing, restarted);
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let share = refused_restart(&mut client, 7, "00000000000000f4").await;
    let expected = r"started before TRC 0.8.1, which would start its shell again in \\files\team";
    assert!(share.contains(expected), "{share}");
    let live = refused_restart(&mut client, 8, "00000000000000f5").await;
    assert!(live.contains("stop the session first"), "{live}");
    client.send(&ClientMessage::Restart {
        request_id: 9,
        session: SessionId("00000000000000f6".into()),
    });
    client
        .take(|m| matches!(m, ServerMessage::Done { request_id: 9 }))
        .await;
    tokio::time::timeout(WAIT, restarts.recv()).await.unwrap().unwrap();
    client.send(&ClientMessage::Restart {
        request_id: 10,
        session: SessionId("00000000000000f7".into()),
    });
    change.send(r"\\files\team".into()).unwrap();
    let refused = client
        .take(|m| {
            matches!(
                m,
                ServerMessage::Error {
                    request_id: Some(10),
                    ..
                }
            )
        })
        .await;
    let ServerMessage::Error { message, .. } = refused else {
        unreachable!()
    };
    assert!(
        message.contains(r"\\files\team") && message.contains("could not be checked"),
        "{message}"
    );
    assert!(
        restarts.try_recv().is_err(),
        "only the ended session on a drive letter restarted"
    );
}

/// A session created in a folder another session reported keeps that folder, unchecked, in what the core saves, as
/// its holder checks it; one whose restore is off is kept as it ended at the next core's start, with no shell to check
/// it for, so its restart checks it then: a share gives way to the home folder with a line that says why (SEC-06,
/// review round 6).
#[tokio::test]
async fn restarts_a_session_kept_as_it_ended_in_the_home_folder_when_its_reported_folder_is_a_share() {
    let installed = Installed::new();
    let mut core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let reported = CreateSessionSpec {
        cwd: Some(r"\\files\team".into()),
        cwd_reported: Some(true),
        options: Some(SessionOptions {
            restore: false,
            save_scrollback: true,
            integration: None,
        }),
        ..spec("detected:cmd")
    };
    let session = create_with(&mut client, 1, reported).await;
    let stream = attach(&mut client, 2, &session.id).await;
    client.until(|c| c.text(stream).contains("trc> ")).await;
    drop(client);
    trcd::win::process::terminate(installed.core_pid().unwrap(), 9).unwrap();
    core.ended();
    kill_holders(&installed, None);
    let _next = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let stream = attach(&mut client, 3, &session.id).await;
    let note = r"The folder \\files\team is outside this computer's drive letters";
    let before = client.text(stream).matches(note).count();
    client.send(&ClientMessage::Restart {
        request_id: 4,
        session: session.id.clone(),
    });
    client
        .take(|m| matches!(m, ServerMessage::Done { request_id: 4 }))
        .await;
    client.until(|c| c.text(stream).matches(note).count() > before).await;
    client.until(|c| c.text(stream).contains("[Restarted at ")).await;
    client.until(|c| c.text(stream).matches("trc> ").count() >= 1).await;
    until_cd_prints(&mut client, stream, &profile_folder()).await;
}

/// Ends every holder of the install, and with each its console host and shell, as a sign-out or a restart ends the
/// user's processes, and waits until they are gone.
fn kill_holders(installed: &Installed, core: Option<u32>) {
    let holders: Vec<u32> = trcd::win::process::processes_under(&installed.root.join("versions"))
        .into_iter()
        .filter(|pid| Some(*pid) != core)
        .collect();
    assert!(!holders.is_empty(), "no holder runs");
    for pid in &holders {
        let _ = trcd::win::process::terminate(*pid, 1);
    }
    let started = Instant::now();
    while holders.iter().any(|pid| trcd::win::process::is_running(*pid)) {
        assert!(started.elapsed() < WAIT, "a killed holder kept running");
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// Checks a restored session: its saved output with the restore notice above a new shell, which runs what is typed.
async fn shows_restored(client: &mut AppClient, request_id: u32, id: &SessionId, marker: &str) {
    let stream = attach(client, request_id, id).await;
    client.until(|c| c.text(stream).contains("trc> ")).await;
    let text = visible(&client.text(stream));
    assert!(text.contains(marker), "{text}");
    assert!(text.contains("Sessionrestoredon"), "{text}");
    client.input(stream, "echo TRC-AF^TER\r");
    client.until(|c| c.text(stream).contains("TRC-AFTER")).await;
}

/// US-6.2.3 with US-3.1: a session whose holder was killed comes back in place, below its saved output.
#[tokio::test]
async fn restores_a_session_whose_holder_was_killed_below_its_saved_output() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, stream) = cmd_session(&mut client).await;
    print_saved(&mut client, &installed, stream, &id, "TRC-BEFORE").await;
    kill_holders(&installed, installed.core_pid());
    let restored = client
        .take(|m| {
            matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } }
            if session.id == id && session.restored.is_some())
        })
        .await;
    assert!(matches!(restored, ServerMessage::SessionEvent { .. }));
    until_state(&mut client, &id, SessionState::Running).await;
    shows_restored(&mut client, 3, &id, "TRC-BEFORE").await;
}

/// US-6.2.3 with US-3.1: a core that starts after every process of the install ended, as at the next sign-in after a
/// sign-out or a restart, brings each session back below its saved output.
#[tokio::test]
async fn brings_sessions_back_when_the_core_starts_after_every_process_ended() {
    let installed = Installed::new();
    let mut core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, stream) = cmd_session(&mut client).await;
    print_saved(&mut client, &installed, stream, &id, "TRC-SAVED").await;
    drop(client);
    trcd::win::process::terminate(installed.core_pid().unwrap(), 9).unwrap();
    core.ended();
    kill_holders(&installed, None);
    let _next = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    client.send(&ClientMessage::ListSessions { request_id: 1 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    let back = sessions.iter().find(|session| session.id == id).unwrap();
    assert!(back.restored.is_some(), "{back:?}");
    if back.state != SessionState::Running {
        until_state(&mut client, &id, SessionState::Running).await;
    }
    shows_restored(&mut client, 2, &id, "TRC-SAVED").await;
}

/// US-6.2.2: a WSL distribution is offered as a profile and runs in ConPTY, in its home folder, and stops. Run by
/// hand with `TRC_TEST_WSL_DISTRO` naming a distribution, such as one imported from a root filesystem for the test:
/// CI's runners and most machines have none.
#[tokio::test]
#[ignore = "needs TRC_TEST_WSL_DISTRO, a WSL distribution to run"]
async fn runs_a_wsl_distribution_in_its_home_folder() {
    let distro = std::env::var("TRC_TEST_WSL_DISTRO").expect("TRC_TEST_WSL_DISTRO names a distribution");
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let profile = format!("detected:wsl:{distro}");
    let mut wsl = spec(&profile);
    wsl.env.clear();
    let session = create_with(&mut client, 1, wsl).await;
    assert_eq!(session.profile.kind, ShellKind::Wsl);
    if session.state != SessionState::Running {
        until_state(&mut client, &session.id, SessionState::Running).await;
    }
    let stream = attach(&mut client, 2, &session.id).await;
    client.input(stream, "echo trc-wsl-$((40+2)) $(uname -s) \"$PWD\" \"$HOME\" $TERM\r");
    client
        .until(|c| visible(&c.text(stream)).contains("trc-wsl-42Linux\""))
        .await;
    let text = visible(&client.text(stream));
    let line = text.split("trc-wsl-42Linux").nth(1).unwrap_or_default();
    let mut quoted = line.split('"').skip(1).step_by(2);
    let (cwd, home) = (quoted.next().unwrap_or_default(), quoted.next().unwrap_or_default());
    assert!(
        !home.is_empty() && cwd == home,
        "started in {cwd}, not the home folder {home}: {text}"
    );
    client.send(&ClientMessage::Stop {
        request_id: 3,
        session: session.id.clone(),
        grace_ms: Some(500),
    });
    until_state(&mut client, &session.id, SessionState::Stopped).await;
}

#[tokio::test]
async fn a_killed_core_leaves_the_session_to_the_next_one() {
    let installed = Installed::new();
    let mut core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, stream) = cmd_session(&mut client).await;
    client.input(stream, "set TRC_KEPT=survived\r");
    client.until(|c| c.text(stream).matches("trc> ").count() >= 2).await;
    let pid = installed.core_pid().unwrap();
    trcd::win::process::terminate(pid, 9).unwrap();
    core.ended();
    drop(client);
    let _next = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    client.send(&ClientMessage::ListSessions { request_id: 1 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    let adopted = sessions.iter().find(|session| session.id == id).unwrap();
    assert_eq!(adopted.state, SessionState::Running);
    let stream = attach(&mut client, 2, &id).await;
    client.input(stream, "echo kept=%TRC_KEPT%\r");
    client.until(|c| c.text(stream).contains("kept=survived")).await;
}

#[tokio::test]
async fn restart_daemon_ends_only_the_core() {
    let installed = Installed::new();
    let mut core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, _) = cmd_session(&mut client).await;
    client.send(&ClientMessage::RestartDaemon { request_id: 9 });
    client
        .take(|m| matches!(m, ServerMessage::Done { request_id: 9 }))
        .await;
    core.ended();
    let _next = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    client.send(&ClientMessage::ListSessions { request_id: 1 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    assert!(
        sessions
            .iter()
            .any(|session| session.id == id && session.state == SessionState::Running)
    );
}

#[test]
fn refuses_an_install_another_account_may_change() {
    let installed = Installed::new();
    let icacls = Path::new(&std::env::var("SystemRoot").unwrap()).join(r"System32\icacls.exe");
    let granted = Command::new(icacls)
        .arg(&installed.binary)
        .args(["/grant", "*S-1-5-32-545:(M)"])
        .output()
        .unwrap();
    assert!(granted.status.success());
    let output = installed.command(&["core"]).output().unwrap();
    assert_eq!(output.status.code(), Some(78));
}

/// A process speaking the bootstrap's line protocol on its standard input and output.
struct Bootstrap {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    nonce: String,
}

impl Bootstrap {
    fn start(binary: &Path, root: &Path) -> Self {
        let mut child = Command::new(binary)
            .arg("bootstrap")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let mut input = child.stdin.take().unwrap();
        let output = BufReader::new(child.stdout.take().unwrap());
        let nonce = "c0ffee".to_owned();
        write!(input, "TRC_NONCE='{nonce}'\nTRC_ROOT='{}'\n", root.display()).unwrap();
        Self {
            child,
            input,
            output,
            nonce,
        }
    }

    /// The next line for the app, without the nonce.
    fn line(&mut self) -> String {
        let mut line = String::new();
        self.output.read_line(&mut line).unwrap();
        let rest = line.trim_end().strip_prefix(&format!("{} ", self.nonce));
        rest.unwrap_or_else(|| panic!("not a bootstrap line: {line:?}"))
            .to_owned()
    }

    fn send(&mut self, text: &str) {
        self.input.write_all(text.as_bytes()).unwrap();
        self.input.flush().unwrap();
    }
}

/// The app names the location as the user wrote it, which may pass a junction or a short (8.3) name, as CI's temporary
/// folder does; the bridge registers it, and its processes run, by the path Windows resolves (US-3.3.3).
#[test]
fn the_bootstrap_installs_runs_the_bridge_and_removes_the_daemon() {
    let installed = Installed::new();
    let real = installed.base.join("real");
    std::fs::create_dir(&real).unwrap();
    let via = installed.base.join("via");
    let made = Command::new("cmd")
        .args(["/d", "/c", "mklink", "/J"])
        .arg(&via)
        .arg(&real)
        .output()
        .unwrap();
    assert!(made.status.success(), "{made:?}");
    let root = via.join("bootstrapped");
    let bundled = PathBuf::from(env!("CARGO_BIN_EXE_trcd"));
    let sha256 = trcd::digest::sha256_file(&bundled).unwrap();
    install_and_run(&bundled, &root, &sha256);
    let canonical = std::fs::canonicalize(&root).unwrap();
    assert!(
        trcd::autostart::starts_at_sign_in(&canonical),
        "the bridge registered no Run value"
    );
    let pipe = RunDir::for_root(&canonical, &trcd::user::current().unwrap()).core_socket();
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    runtime.block_on(async {
        let (mut client, _) = AppClient::greeted(&pipe).await;
        let (_, stream) = cmd_session(&mut client).await;
        client.input(stream, "echo started-by-the-bridge\r");
        client
            .until(|c| c.text(stream).matches("started-by-the-bridge").count() >= 2)
            .await;
    });

    let mut second = Bootstrap::start(&bundled, &root);
    let hello = second.line();
    assert!(hello.contains(&format!("installed={sha256}:")), "{hello}");
    second.send("REMOVE\n");
    assert_eq!(second.line(), "REMOVED");
    second.send("EXIT\n");
    assert!(second.child.wait().unwrap().success());
    assert!(!root.exists(), "the install location is still there");
    assert!(!trcd::autostart::starts_at_sign_in(&canonical));
}

/// Installs \`bundled\` in \`root\` with a first bootstrap, runs it, and greets the core through its bridge.
fn install_and_run(bundled: &Path, root: &Path, sha256: &str) {
    let bytes = std::fs::read(bundled).unwrap();
    let mut first = Bootstrap::start(bundled, root);
    let hello = first.line();
    assert!(hello.starts_with("HELLO os=Windows arch="), "{hello}");
    assert!(hello.ends_with("installed=-"), "{hello}");
    first.send(&format!("UPLOAD {} {sha256} 9.9.9\n", bytes.len()));
    first.input.write_all(&bytes).unwrap();
    assert_eq!(first.line(), "PROGRESS receiving");
    assert_eq!(first.line(), "PROGRESS verifying");
    assert_eq!(first.line(), "PROGRESS testing");
    assert_eq!(first.line(), format!("INSTALLED {sha256} 9.9.9"));
    first.send(&format!("RUN {sha256}\n"));
    assert_eq!(first.line(), "RUNNING");
    let welcome = bridge_handshake(&mut first);
    assert!(matches!(welcome, ServerMessage::Welcome { .. }), "{welcome:?}");
    assert_core_outside_tree(root, first.child.id());
    drop(first.input);
    let _ = first.child.wait();
}

/// Checks that the core of `root` is no child of the running bridge `bridge`, nor of any process still running.
fn assert_core_outside_tree(root: &Path, bridge: u32) {
    let canonical = std::fs::canonicalize(root).unwrap();
    let run = RunDir::for_root(&canonical, &trcd::user::current().unwrap());
    let core = trcd::upgrade::running_core(&run).unwrap();
    let parent = parent_of(u32::try_from(core.pid).unwrap());
    assert_ne!(parent, bridge, "the bridge is the core's parent");
    assert!(
        !trcd::win::process::is_running(parent),
        "the core's parent {parent} still runs, so ending its process tree would end the core"
    );
}

/// The process that started `pid`, as Windows records it and as tools that end a process tree follow it.
fn parent_of(pid: u32) -> u32 {
    let powershell =
        Path::new(&std::env::var("SystemRoot").unwrap()).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let query = format!("(Get-CimInstance Win32_Process -Filter 'ProcessId={pid}').ParentProcessId");
    let output = Command::new(powershell)
        .args(["-NoProfile", "-NonInteractive", "-Command", &query])
        .output()
        .unwrap();
    String::from_utf8_lossy(&output.stdout).trim().parse().unwrap()
}

/// Sends hello as frames through the bridge and reads frames back until the core answers.
fn bridge_handshake(bootstrap: &mut Bootstrap) -> ServerMessage {
    let hello = ClientMessage::Hello {
        min_proto: 1,
        max_proto: PROTOCOL_VERSION,
        app_version: "test".into(),
        caps: vec![],
        desktop: None,
    };
    let payload = serde_json::to_vec(&hello).unwrap();
    bootstrap
        .input
        .write_all(&frame::encode(FrameKind::Control, 0, &payload).unwrap())
        .unwrap();
    bootstrap.input.flush().unwrap();
    let mut decoder = FrameDecoder::new();
    let mut buffer = [0_u8; 4096];
    loop {
        if let Some(frame) = decoder.next_frame().unwrap() {
            return serde_json::from_slice(&frame.payload).unwrap();
        }
        let read = bootstrap.output.read(&mut buffer).unwrap();
        if read == 0 {
            let mut errors = String::new();
            if let Some(mut stderr) = bootstrap.child.stderr.take() {
                let _ = stderr.read_to_string(&mut errors);
            }
            panic!("the bridge closed before the core answered: {errors}");
        }
        decoder.push(&buffer[..read]);
    }
}

/// The text a terminal shows from `output`, without escape sequences or whitespace, which ConPTY may draw as cursor
/// moves; an OSC ends at BEL, as the inbox ConPTY ends it, or at ST, as the redistributable one does.
fn visible(output: &str) -> String {
    let mut shown = String::new();
    let mut chars = output.chars().peekable();
    while let Some(c) = chars.next() {
        match (c, chars.peek()) {
            ('\u{1b}', Some('[')) => {
                chars.next();
                while chars.next().is_some_and(|c| !('\u{40}'..='\u{7e}').contains(&c)) {}
            }
            ('\u{1b}', Some(']')) => {
                while let Some(c) = chars.next() {
                    if c == '\u{7}' || (c == '\u{1b}' && chars.next_if_eq(&'\\').is_some()) {
                        break;
                    }
                }
            }
            _ if c.is_whitespace() || c.is_control() => {}
            _ => shown.push(c),
        }
    }
    shown
}

/// How many times the mark `ESC ] 133 ; <mark>` arrived.
fn marks(text: &str, mark: &str) -> usize {
    text.matches(&format!("\u{1b}]133;{mark}\u{7}")).count()
}

/// Removes PSReadLine where PowerShell loaded it at startup, and does nothing where it did not, as Windows PowerShell
/// 5.1 and pwsh 7.5 and earlier leave it out while a screen reader runs: the line ends with status 0 either way, so a
/// test counts the same statuses on a machine with a screen reader running as on CI.
const REMOVE_LOADED_PSREADLINE: &str = "Get-Module PSReadLine | Remove-Module";

/// Every execution policy a user can set without an administrator, each set here as the process's own policy, which
/// wins over the user's and over Windows' default, Restricted (P-102).
const POLICIES: [&str; 4] = ["Restricted", "AllSigned", "RemoteSigned", "Unrestricted"];

/// What PowerShell 7 asks under AllSigned before it loads a module file signed by a publisher the account doesn't trust
/// yet, Microsoft's own included: PSReadLine's format file as it starts, and others as modules load on first use.
const PUBLISHER_QUESTION: &str = "Do you want to run software from this untrusted publisher?";

/// The file the `index`th untrusted-publisher question in `text` names, once that question has arrived up to the
/// publisher: "File <path> is published by", which PowerShell wraps at the terminal's width, within a path too.
fn publisher_file(text: &str, index: usize) -> Option<String> {
    let question = text.split(PUBLISHER_QUESTION).nth(index + 1)?.replace(['\r', '\n'], "");
    let (named, _) = question.split_once(" is published by")?;
    let (_, file) = named.split_once("File ")?;
    Some(file.trim().to_owned())
}

/// PowerShell's own questions as CI's installed pwsh and a release-zip pwsh wrote them, the second wrapping the path
/// within a name at the terminal's width.
#[test]
fn reads_the_file_powershell_asks_about() {
    let installed = "\u{1b}[0;97mDo you want to run software from this untrusted publisher?\r\n\u{1b}[0m\u{1b}[0mFile \
        C:\\program files\\powershell\\7\\Modules\\PSReadLine\\PSReadLine.format.ps1xml is published by \r\nCN=Microsoft";
    let wrapped = "Do you want to run software from this untrusted publisher?\u{1b}[m\r\nFile \r\nE:\\accounts\\someone\\\
        pwsh7\\Modules\\PSReadLine\\PSReadL\r\nine.format.ps1xml is published by CN=Microsoft Corporation";
    let format = r"\Modules\PSReadLine\PSReadLine.format.ps1xml";
    assert_eq!(
        publisher_file(installed, 0).as_deref(),
        Some(&*format!(r"C:\program files\powershell\7{format}"))
    );
    assert_eq!(
        publisher_file(wrapped, 0).as_deref(),
        Some(&*format!(r"E:\accounts\someone\pwsh7{format}"))
    );
    let both = format!("{installed}\r\n[V] Never run (default is \"D\"): R\r\n{wrapped}");
    assert_eq!(
        publisher_file(&both, 1).as_deref(),
        Some(&*format!(r"E:\accounts\someone\pwsh7{format}"))
    );
    assert_eq!(publisher_file(&both, 2), None, "no third question");
    let arriving = "Do you want to run software from this untrusted publisher?\r\nFile C:\\program fi";
    assert_eq!(
        publisher_file(arriving, 0),
        None,
        "a question still arriving names no file yet"
    );
}

#[tokio::test]
async fn powershell_marks_prompts_and_commands_with_their_status_under_every_execution_policy() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    for (index, policy) in POLICIES.into_iter().enumerate() {
        let request_id = u32::try_from(index).unwrap() * 10 + 10;
        let mut spec = spec("login");
        spec.env
            .insert("PSExecutionPolicyPreference".into(), Some(policy.into()));
        let session = create_with(&mut client, request_id, spec).await;
        assert!(matches!(session.profile.kind, ShellKind::Pwsh | ShellKind::Powershell));
        if session.state != SessionState::Running {
            until_state(&mut client, &session.id, SessionState::Running).await;
        }
        let stream = attach(&mut client, request_id + 1, &session.id).await;
        let shell = Path::new(&session.profile.path);
        client.trusted.insert(stream, shell.parent().unwrap().join("Modules"));
        marks_commands(&mut client, stream, policy).await;
    }
}

/// Checks that a PowerShell session under `policy` marks its prompts, says where it is, and ends each command with
/// its status: 3 from a program, which the app also hears about as a background event (US-5.3), 1 from a cmdlet that
/// fails after it, not the program's 3 again, 6 from a program that fails after a cmdlet's recorded error, and 0 from
/// a cmdlet that succeeds. PowerShell's own questions about Microsoft's signed module files are answered as they come.
async fn marks_commands(client: &mut AppClient, stream: u32, policy: &str) {
    client
        .until_trusting_once(stream, |c| marks(&c.text(stream), "B") >= 1)
        .await;
    assert!(client.text(stream).contains("\u{1b}]7;file://"), "{policy}: no OSC 7");
    client.input(stream, "cmd /c exit 3\r");
    client
        .until_trusting_once(stream, |c| marks(&c.text(stream), "D;3") == 1)
        .await;
    client
        .take(|m| {
            matches!(
                m,
                ServerMessage::SessionEvent {
                    change: SessionChange::Activity {
                        activity: SessionActivity::CommandFinished { exit_code: Some(3), .. },
                        ..
                    }
                }
            )
        })
        .await;
    assert_eq!(
        marks(&client.text(stream), "C"),
        1,
        "{policy}: {:?}",
        client.text(stream)
    );
    marks_failures_after_others(client, stream, policy).await;
    client.input(stream, "Write-Output ('policy=' + (Get-ExecutionPolicy))\r");
    client
        .until_trusting_once(stream, |c| marks(&c.text(stream), "D;0") == 1)
        .await;
    assert!(
        client.text(stream).contains(&format!("policy={policy}")),
        "{:?}",
        client.text(stream)
    );
}

/// After a program failed with 3: a cmdlet that fails reports 1, not 3 again, and a program that fails after a
/// cmdlet's recorded error reports its own 6 (P-117).
async fn marks_failures_after_others(client: &mut AppClient, stream: u32, policy: &str) {
    client.input(stream, "Get-Item 'C:\\trc-missing-item'\r");
    client
        .until_trusting_once(stream, |c| marks(&c.text(stream), "D;1") == 1)
        .await;
    assert_eq!(
        marks(&client.text(stream), "D;3"),
        1,
        "{policy}: {:?}",
        client.text(stream)
    );
    client.input(
        stream,
        "Get-Item 'C:\\trc-missing-item' -ErrorAction SilentlyContinue; cmd /c exit 6\r",
    );
    client
        .until_trusting_once(stream, |c| marks(&c.text(stream), "D;6") == 1)
        .await;
}

/// Waits for the stream's `count`th prompt end mark, as each command line ends with one.
async fn until_prompt(client: &mut AppClient, stream: u32, count: usize) {
    client.until(|c| marks(&c.text(stream), "B") >= count).await;
}

/// Types `line` and waits for the prompt after it, then says how many command starts the output marked meanwhile.
async fn starts_marked(client: &mut AppClient, stream: u32, line: &str) -> usize {
    let prompts = marks(&client.text(stream), "B");
    let starts = marks(&client.text(stream), "C");
    client.input(stream, &format!("{line}\r"));
    until_prompt(client, stream, prompts + 1).await;
    marks(&client.text(stream), "C") - starts
}

/// Windows PowerShell 5.1 and pwsh 7.5 and earlier leave PSReadLine out while a screen reader runs, and pwsh 7 may
/// under the Restricted policy
/// (US-6.3, A11Y-01): without it, a command's start is marked once as PowerShell looks up the line's commands, or at
/// the next prompt once something replaced that hook, which hooks the lookups again. Tab completion marks nothing, a
/// lookup handler of the user's changes no status, and PSReadLine loaded again marks as before; the app still hears
/// each command finish. Here PSReadLine loads first, as without a screen reader, so the handler is set before TRC
/// hooks the lookups; `powershell_keeps_statuses_once_a_handler_replaces_its_hook` sets it after. With a screen reader
/// running where the test runs, PSReadLine never loads, and this test takes that one's order too.
#[tokio::test]
async fn powershell_marks_commands_without_psreadline() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let session = create(&mut client, 1, "login").await;
    if session.state != SessionState::Running {
        until_state(&mut client, &session.id, SessionState::Running).await;
    }
    let stream = attach(&mut client, 2, &session.id).await;
    until_prompt(&mut client, stream, 1).await;
    let handler = "$ExecutionContext.InvokeCommand.PreCommandLookupAction = { param($n, $l) $null = $n }";
    assert_eq!(starts_marked(&mut client, stream, handler).await, 1);
    assert_eq!(starts_marked(&mut client, stream, REMOVE_LOADED_PSREADLINE).await, 1);
    let before = marks(&client.text(stream), "C");
    client.input(stream, "Get-ExecutionPol\t");
    // Reads up to the completed name, which PowerShell writes after it has looked up what completes it.
    client.until(|c| c.text(stream).contains("Get-ExecutionPolicy")).await;
    assert_eq!(
        marks(&client.text(stream), "C"),
        before,
        "tab completion marked a command start"
    );
    assert_eq!(starts_marked(&mut client, stream, "").await, 1);
    // The holder reports at most one finished command a second.
    tokio::time::sleep(Duration::from_millis(1_100)).await;
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 3").await, 1);
    client
        .take(|m| {
            matches!(
                m,
                ServerMessage::SessionEvent {
                    change: SessionChange::Activity {
                        activity: SessionActivity::CommandFinished { exit_code: Some(3), .. },
                        ..
                    }
                }
            )
        })
        .await;
    let missing = "Get-Item 'C:\\trc-missing-item'";
    assert_eq!(starts_marked(&mut client, stream, missing).await, 1);
    assert_eq!(starts_marked(&mut client, stream, "$trcValue = 5").await, 1);
    assert_eq!(starts_marked(&mut client, stream, "Import-Module PSReadLine").await, 1);
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 4").await, 1);
    assert_eq!(starts_marked(&mut client, stream, "Remove-Module PSReadLine").await, 1);
    let replaced = "$ExecutionContext.InvokeCommand.PreCommandLookupAction = $null";
    assert_eq!(starts_marked(&mut client, stream, replaced).await, 1);
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 5").await, 1);
    let text = client.text(stream);
    for status in ["D;3", "D;1", "D;4", "D;5"] {
        assert_eq!(marks(&text, status), 1, "{status}: {text:?}");
    }
}

/// Under a screen reader PowerShell starts without PSReadLine, so TRC hooks the lookups at the first prompt, before
/// the user can set a handler of their own; a handler set then, whose statements set $? before the prompt reads it,
/// made every command end with status 0. The next prompt now hooks the lookups again around whatever replaced the
/// hook: a handler that hands lookups on to TRC's, which then runs once, not forever; no handler at all; and one that
/// keeps lookups to itself. Each command still ends with its own status (US-5.3, US-6.3, A11Y-13).
#[tokio::test]
async fn powershell_keeps_statuses_once_a_handler_replaces_its_hook() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let session = create(&mut client, 1, "login").await;
    if session.state != SessionState::Running {
        until_state(&mut client, &session.id, SessionState::Running).await;
    }
    let stream = attach(&mut client, 2, &session.id).await;
    until_prompt(&mut client, stream, 1).await;
    assert_eq!(starts_marked(&mut client, stream, REMOVE_LOADED_PSREADLINE).await, 1);
    let chained = "$trcOld = $ExecutionContext.InvokeCommand.PreCommandLookupAction; \
        $ExecutionContext.InvokeCommand.PreCommandLookupAction = { param($n, $l) $null = $n; $trcOld.Invoke($n, $l) }";
    assert_eq!(starts_marked(&mut client, stream, chained).await, 1);
    // The holder reports at most one finished command a second.
    tokio::time::sleep(Duration::from_millis(1_100)).await;
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 3").await, 1);
    client
        .take(|m| {
            matches!(
                m,
                ServerMessage::SessionEvent {
                    change: SessionChange::Activity {
                        activity: SessionActivity::CommandFinished { exit_code: Some(3), .. },
                        ..
                    }
                }
            )
        })
        .await;
    let cleared = "$ExecutionContext.InvokeCommand.PreCommandLookupAction = $null";
    assert_eq!(starts_marked(&mut client, stream, cleared).await, 1);
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 5").await, 1);
    let kept = "$ExecutionContext.InvokeCommand.PreCommandLookupAction = { param($n, $l) $null = $n }";
    assert_eq!(starts_marked(&mut client, stream, kept).await, 1);
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 4").await, 1);
    let text = client.text(stream);
    for status in ["D;3", "D;5", "D;4"] {
        assert_eq!(marks(&text, status), 1, "{status}: {text:?}");
    }
}

/// With PSReadLine loaded TRC hooked no lookups, so a lookup handler of the user's, set in their profile or later,
/// made every command end with status 0. The prompt now wraps such a handler too, while PSReadLine's Enter still marks
/// each command's start once (US-5.3, US-6.3).
#[tokio::test]
async fn powershell_keeps_statuses_with_psreadline_and_a_lookup_handler() {
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let session = create(&mut client, 1, "login").await;
    if session.state != SessionState::Running {
        until_state(&mut client, &session.id, SessionState::Running).await;
    }
    let stream = attach(&mut client, 2, &session.id).await;
    until_prompt(&mut client, stream, 1).await;
    // Under a screen reader PowerShell left PSReadLine out; elsewhere it is loaded already.
    assert_eq!(starts_marked(&mut client, stream, "Import-Module PSReadLine").await, 1);
    let handler = "$ExecutionContext.InvokeCommand.PreCommandLookupAction = { param($n, $l) $null = $n }";
    assert_eq!(starts_marked(&mut client, stream, handler).await, 1);
    // The holder reports at most one finished command a second.
    tokio::time::sleep(Duration::from_millis(1_100)).await;
    assert_eq!(starts_marked(&mut client, stream, "cmd /c exit 3").await, 1);
    client
        .take(|m| {
            matches!(
                m,
                ServerMessage::SessionEvent {
                    change: SessionChange::Activity {
                        activity: SessionActivity::CommandFinished { exit_code: Some(3), .. },
                        ..
                    }
                }
            )
        })
        .await;
    let missing = "Get-Item 'C:\\trc-missing-item'";
    assert_eq!(starts_marked(&mut client, stream, missing).await, 1);
    let text = client.text(stream);
    for status in ["D;3", "D;1"] {
        assert_eq!(marks(&text, status), 1, "{status}: {text:?}");
    }
}

/// Makes the running core look like an older release's, as its lock file says which version it runs.
fn claim_older(installed: &Installed) {
    let run = installed.run();
    let core = trcd::upgrade::running_core(&run).unwrap();
    let mut file = std::fs::OpenOptions::new().write(true).open(run.core_lock()).unwrap();
    let pid = u32::try_from(core.pid).unwrap();
    file.write_all(trcd::upgrade::lock_contents(pid, "0.0.1", &"0".repeat(64)).as_bytes())
        .unwrap();
    assert_eq!(
        trcd::upgrade::running_core(&run).unwrap().version.as_deref(),
        Some("0.0.1")
    );
}

#[tokio::test]
async fn a_newer_bridge_replaces_an_older_core_and_keeps_its_sessions() {
    let installed = Installed::new();
    let mut core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let (id, stream) = cmd_session(&mut client).await;
    client.input(stream, "set TRC_KEPT=upgraded\r");
    client.until(|c| c.text(stream).matches("trc> ").count() >= 2).await;
    drop(client);
    let older = installed.core_pid().unwrap();
    claim_older(&installed);
    let bundled = PathBuf::from(env!("CARGO_BIN_EXE_trcd"));
    let sha256 = trcd::digest::sha256_file(&bundled).unwrap();
    install_and_run(&bundled, &installed.root, &sha256);
    core.ended();
    let newer = trcd::upgrade::running_core(&installed.run()).unwrap();
    assert_ne!(u32::try_from(newer.pid).ok(), Some(older));
    let executable = newer.executable.unwrap();
    assert!(
        executable.to_string_lossy().contains(&sha256),
        "{}",
        executable.display()
    );
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let stream = attach(&mut client, 1, &id).await;
    client.input(stream, "echo kept=%TRC_KEPT%\r");
    client.until(|c| c.text(stream).contains("kept=upgraded")).await;
}

/// One scripted step of a recorded session: input, typed one character at a time when `typed`, then the text the
/// output must hold, counted over the whole recording, before the output goes quiet. The text is one only the
/// command's output holds, joined from two quoted halves, as PSReadLine redraws the typed line once per key.
struct Step {
    input: &'static str,
    typed: bool,
    until: &'static str,
    count: usize,
}

const fn step(input: &'static str, until: &'static str, count: usize) -> Step {
    Step {
        input,
        typed: false,
        until,
        count,
    }
}

/// The ConPTY samples, each with the kind of shell it runs: cmd's output, `cls`, a progress bar's repaints and
/// PSReadLine's redraws while editing, in Windows PowerShell (R8).
const SAMPLES: [(&str, ShellKind, &[Step]); 4] = [
    (
        "conpty-cmd",
        ShellKind::Cmd,
        &[step("echo hello from cmd\r", "hello from cmd", 2)],
    ),
    (
        "conpty-cls",
        ShellKind::Cmd,
        &[
            step("for /l %i in (1,1,30) do @echo line %i\r", "line 30", 1),
            step("cls\r", "\u{1b}[3J", 1),
            step("echo after cls\r", "after cls", 2),
        ],
    ),
    (
        "conpty-progress",
        ShellKind::Powershell,
        &[step(
            "1..20 | % { Write-Progress -Activity Copying -Status \"$_ of 20\" -PercentComplete ($_ * 5); Start-Sleep -Milliseconds 40 }; 'cop' + 'ied'\r",
            "copied",
            1,
        )],
    ),
    (
        "conpty-psreadline",
        ShellKind::Powershell,
        &[
            Step {
                input: "Write-Outpt",
                typed: true,
                until: "Outpt",
                count: 1,
            },
            Step {
                input: "\u{7f}ut ('edi' + 'ted')\r",
                typed: true,
                until: "edited",
                count: 1,
            },
        ],
    ),
];

/// Waits until `text` appears `count` times in the stream, then until the output has been quiet for 500 ms.
async fn settled(client: &mut AppClient, stream: u32, text: &str, count: usize) {
    client.until(|c| c.text(stream).matches(text).count() >= count).await;
    loop {
        let before = client.output.get(&stream).map_or(0, Vec::len);
        if let Ok(Ok(Some(frame))) = tokio::time::timeout(Duration::from_millis(500), client.reader.next()).await {
            client.absorb(frame);
        }
        if client.output.get(&stream).map_or(0, Vec::len) == before {
            return;
        }
    }
}

/// Records ConPTY's output of scripted sessions at 80×24 as trc-vt corpus samples (ST-89, R8). Run by hand on
/// Windows with `TRC_TEST_CONPTY` set as `pnpm rust:check` sets it and
/// `cargo nextest run -p trcd --test windows --run-ignored only capture`, then bless the goldens.
#[tokio::test]
#[ignore = "records corpus samples by hand"]
async fn capture_conpty_samples() {
    assert!(
        std::env::var_os("TRC_TEST_CONPTY").is_some(),
        "record with the pseudoconsole the app ships"
    );
    let installed = Installed::new();
    let _core = installed.start_core();
    let (mut client, _) = AppClient::greeted(&installed.run().core_socket()).await;
    let corpus = Path::new(env!("CARGO_MANIFEST_DIR")).join("../trc-vt/tests/corpus");
    client.send(&ClientMessage::ListProfiles { request_id: 1 });
    let ServerMessage::Profiles { profiles, .. } = client.take(|m| matches!(m, ServerMessage::Profiles { .. })).await
    else {
        unreachable!()
    };
    for (index, (name, kind, steps)) in SAMPLES.iter().enumerate() {
        let request_id = u32::try_from(index).unwrap() * 10 + 10;
        let profile = profiles.iter().find(|profile| profile.kind == *kind).unwrap();
        let mut spec = spec(&profile.id);
        spec.size = TerminalSize { cols: 80, rows: 24 };
        spec.cwd = Some(r"C:\Windows".into());
        spec.options = Some(trc_protocol::SessionOptions {
            restore: false,
            save_scrollback: false,
            integration: Some(false),
        });
        client.send(&ClientMessage::Create { request_id, spec });
        let ServerMessage::Created { session, .. } = client
            .take(|m| matches!(m, ServerMessage::Created { request_id: r, .. } if *r == request_id))
            .await
        else {
            unreachable!()
        };
        client.send(&ClientMessage::Attach {
            request_id: request_id + 1,
            session: session.id.clone(),
            mode: AttachMode::Full,
            from_offset: Some(0),
        });
        let ServerMessage::Attached { stream, .. } = client
            .take(|m| matches!(m, ServerMessage::Attached { request_id: r, .. } if *r == request_id + 1))
            .await
        else {
            unreachable!()
        };
        settled(&mut client, stream, ">", 1).await;
        for step in *steps {
            if step.typed {
                for c in step.input.chars() {
                    client.input(stream, c.encode_utf8(&mut [0; 4]));
                    tokio::time::sleep(Duration::from_millis(30)).await;
                }
            } else {
                client.input(stream, step.input);
            }
            settled(&mut client, stream, step.until, step.count).await;
        }
        let recorded = client.output.remove(&stream).unwrap_or_default();
        std::fs::write(corpus.join(format!("{name}.vt")), &recorded).unwrap();
        client.send(&ClientMessage::Stop {
            request_id: request_id + 2,
            session: session.id,
            grace_ms: Some(200),
        });
    }
}
