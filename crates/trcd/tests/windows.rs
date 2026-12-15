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
    AttachMode, ClientMessage, CreateSessionSpec, PROTOCOL_VERSION, ServerMessage, ServiceManager, SessionActivity,
    SessionChange, SessionId, SessionInfo, SessionState, ShellKind, TerminalSize,
};
use trcd::frame_io::{FrameReader, FrameSender};
use trcd::ipc::ReadHalf;
use trcd::run_dir::RunDir;

const WAIT: Duration = Duration::from_secs(20);
const SIZE: TerminalSize = TerminalSize { cols: 100, rows: 30 };

static NEXT: AtomicU32 = AtomicU32::new(0);

/// A private install root under the temporary folder holding a copy of the built `trcd.exe`, with the pseudoconsole
/// the app ships beside it when `TRC_TEST_CONPTY` names a folder holding it, as `pnpm rust:check` stages it (P-99).
struct Installed {
    base: PathBuf,
    root: PathBuf,
    binary: PathBuf,
}

impl Installed {
    fn new() -> Self {
        let base = std::env::temp_dir().join(format!(
            "trct-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        let root = base.join("r");
        let user = trcd::user::current().unwrap();
        trcd::private_dir::ensure_private_dir(&root, &user).unwrap();
        let version_dir = root.join("versions").join("test");
        std::fs::create_dir_all(&version_dir).unwrap();
        let binary = version_dir.join("trcd.exe");
        std::fs::copy(env!("CARGO_BIN_EXE_trcd"), &binary).unwrap();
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
        };
        client.send(&ClientMessage::Hello {
            min_proto: 1,
            max_proto: PROTOCOL_VERSION,
            app_version: "test".into(),
            caps: vec![],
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

#[test]
fn the_bootstrap_installs_runs_the_bridge_and_removes_the_daemon() {
    let installed = Installed::new();
    let root = installed.base.join("bootstrapped");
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

/// Every execution policy a user can set without an administrator, each set here as the process's own policy, which
/// wins over the user's and over Windows' default, Restricted (P-102).
const POLICIES: [&str; 4] = ["Restricted", "AllSigned", "RemoteSigned", "Unrestricted"];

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
        marks_commands(&mut client, stream, policy).await;
    }
}

/// Checks that a PowerShell session under `policy` marks its prompts, says where it is, and ends each command with
/// its status, 3 from a program and 0 from a cmdlet, which the app also hears about as a background event (US-5.3).
async fn marks_commands(client: &mut AppClient, stream: u32, policy: &str) {
    client.until(|c| marks(&c.text(stream), "B") >= 1).await;
    assert!(client.text(stream).contains("\u{1b}]7;file://"), "{policy}: no OSC 7");
    client.input(stream, "cmd /c exit 3\r");
    client.until(|c| marks(&c.text(stream), "D;3") == 1).await;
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
    client.input(stream, "Write-Output ('policy=' + (Get-ExecutionPolicy))\r");
    client.until(|c| marks(&c.text(stream), "D;0") == 1).await;
    assert!(
        client.text(stream).contains(&format!("policy={policy}")),
        "{:?}",
        client.text(stream)
    );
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
