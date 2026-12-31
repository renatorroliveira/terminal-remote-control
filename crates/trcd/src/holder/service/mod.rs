//! The holder's event loop: one session's PTY, emulator and output, served to whichever core is connected.
//!
//! The session keeps running while no core is connected, and the holder never stops reading the PTY: output feeds the
//! emulator and the output log, so every client gets an up-to-date snapshot or the output it missed (US-2.1.2, D-04).

use std::collections::BTreeMap;
use std::io;
use std::path::Path;
use std::time::{Duration, Instant as StdInstant};

use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;
use tokio::time::{Instant, Interval, MissedTickBehavior, interval, sleep_until};
use trc_protocol::frame::{self, Frame, FrameKind};
use trc_protocol::{ExitStatus, Integration, SessionState, ShellIntegration, ShellKind, TerminalSize};
use trc_vt::{GhosttyTerminal, Rgb, TerminalConfig, TerminalEvent, TerminalState, strip_controls};

mod activity;
mod saving;

use super::attachments::{Attachments, Outgoing, Session};
use super::environment::{Account, session_environment};
use super::osc7::{path_from_file_url, reported_here};
use super::output_log::OutputLog;
use super::persistence::{Persistence, SAVE_INTERVAL};
use super::protocol::{
    HOLDER_PROTOCOL, HolderCommand, HolderEvent, HolderRestore, HolderSpec, HolderStatus, SESSION_STREAM,
};
use super::pty::{Pty, SpawnSpec};
use super::scrollback_writer::Retired;
use super::stop_plan::{DEFAULT_GRACE, StopSignal, stop_plan};
use crate::accept_backoff::AcceptBackoff;
use crate::frame_io::{FrameReader, FrameSender};
use crate::ipc::{Listener, ReadHalf, Stream, is_same_user};
use crate::reported_folder::{folder_refusal, no_folder_note};
use crate::shell_integration::start::{Shell, ShellStart, integrated, probe_bash_major};
use crate::time::{format_utc, now_millis};

/// How often throttled status changes, such as the last-output time, are reported.
const STATUS_INTERVAL: Duration = Duration::from_secs(1);
/// History rows a snapshot sends per scrollback line before it gives up catching up with output, plus the rows
/// libghostty-vt may keep beyond the limit.
const SNAPSHOT_ROW_FACTOR: usize = 2;
const SNAPSHOT_ROW_SLACK: usize = 2_048;
/// The default foreground and background reported to OSC 10 and 11 queries.
const DEFAULT_COLORS: (Rgb, Rgb) = (Rgb(0xd4, 0xd4, 0xd4), Rgb(0x1e, 0x1e, 0x1e));

/// One session's holder.
pub struct Holder {
    spec: Option<HolderSpec>,
    /// The desktop's variables, kept only here and in the shell's environment (P-129).
    desktop: BTreeMap<String, Option<String>>,
    name: Option<String>,
    terminal: Option<GhosttyTerminal>,
    pty: Option<Pty>,
    output: Option<mpsc::Receiver<Vec<u8>>>,
    exit: Option<oneshot::Receiver<ExitStatus>>,
    reader: Option<FrameReader<ReadHalf>>,
    sender: Option<FrameSender>,
    writer: Option<JoinHandle<()>>,
    log: OutputLog,
    attachments: Attachments,
    /// The session's saving to disk, while "Save scrollback to disk" is on (US-3.2.2).
    persistence: Option<Persistence>,
    /// Whether Clear scrollback waits for a full-screen program to leave its screen (US-3.2.3).
    clear_waits: bool,
    /// The writer of a saving that was turned off, deleting the file on its own; saving starts again only after.
    retired: Option<Retired>,
    status: HolderStatus,
    stopping: Option<Stopping>,
    after_exit: AfterExit,
    status_dirty: bool,
    finished: bool,
    accepting: AcceptBackoff,
    activity: activity::Activity,
}

/// The holder's timers: throttled status reports and saving to disk.
struct Ticks {
    status: Interval,
    save: Interval,
}

#[derive(Clone, Copy)]
enum Tick {
    Status,
    Save,
}

impl Ticks {
    async fn next(&mut self) -> Tick {
        tokio::select! {
            _ = self.status.tick() => Tick::Status,
            _ = self.save.tick() => Tick::Save,
        }
    }
}

struct Stopping {
    started: Instant,
    plan: [(Duration, StopSignal); 3],
    next: usize,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum AfterExit {
    Report,
    Restart,
    Shutdown,
}

impl Default for Holder {
    fn default() -> Self {
        Self::new()
    }
}

impl Holder {
    /// Creates a holder that has not started its session yet.
    pub fn new() -> Self {
        Self {
            spec: None,
            desktop: BTreeMap::new(),
            name: None,
            terminal: None,
            pty: None,
            output: None,
            exit: None,
            reader: None,
            sender: None,
            writer: None,
            log: OutputLog::default(),
            attachments: Attachments::default(),
            persistence: None,
            clear_waits: false,
            retired: None,
            status: HolderStatus {
                state: SessionState::Starting,
                pid: None,
                started_at: None,
                last_output_at: None,
                exit: None,
                failure: None,
                title: None,
                cwd: None,
                size: TerminalSize { cols: 80, rows: 24 },
                persistence_failure: None,
                integration: None,
                refused_folder: None,
            },
            stopping: None,
            after_exit: AfterExit::Report,
            status_dirty: false,
            finished: false,
            accepting: AcceptBackoff::default(),
            activity: activity::Activity::default(),
        }
    }

    /// Serves cores connecting on `listener` until the session is shut down. The scrollback writer finishes before the
    /// core's connection closes, as the core then deletes a closed session's folder.
    pub async fn run(mut self, mut listener: Listener) {
        let mut ticks = Ticks {
            status: interval(STATUS_INTERVAL),
            save: interval(SAVE_INTERVAL),
        };
        ticks.status.set_missed_tick_behavior(MissedTickBehavior::Delay);
        ticks.save.set_missed_tick_behavior(MissedTickBehavior::Delay);
        while !self.finished {
            self.step(&mut listener, &mut ticks).await;
            self.flush_output();
        }
        drop(self.persistence.take());
        drop(self.retired.take());
        self.sender = None;
        if let Some(writer) = self.writer.take() {
            let _ = writer.await;
        }
    }

    async fn step(&mut self, listener: &mut Listener, ticks: &mut Ticks) {
        tokio::select! {
            biased;
            frame = next_frame(&mut self.reader) => self.on_frame(frame),
            accepted = listener.accept(), if self.accepting.ready() => self.on_accept(accepted),
            () = self.accepting.rested() => self.accepting.resume(),
            status = wait_exit(&mut self.exit) => self.on_exit(status),
            () = stop_deadline(&self.stopping) => self.escalate(),
            tick = ticks.next() => self.on_tick(tick),
            chunk = next_chunk(&mut self.output) => self.on_output(chunk),
        }
    }

    fn on_tick(&mut self, tick: Tick) {
        match tick {
            Tick::Status => self.flush_status(),
            Tick::Save => self.save(),
        }
    }

    fn on_accept(&mut self, accepted: io::Result<Stream>) {
        match accepted {
            Ok(stream) if is_same_user(&stream) => self.connect(stream),
            Ok(_) => {}
            Err(_) => self.accepting.failed(),
        }
    }

    /// Takes a core's connection and introduces the session; a holder not yet given one reports no state, so the core
    /// never takes its placeholder for the state of the session it is about to start.
    fn connect(&mut self, stream: Stream) {
        let (read, write) = stream.into_split();
        self.attachments.detach(None);
        let (sender, writer) = FrameSender::spawn(write);
        self.reader = Some(FrameReader::new(read));
        self.sender = Some(sender);
        self.writer = Some(writer);
        self.send_event(&HolderEvent::Hello {
            spec: self.spec.clone().map(Box::new),
            name: self.name.clone(),
            proto: Some(HOLDER_PROTOCOL),
        });
        if self.spec.is_some() {
            self.send_status();
        }
    }

    fn disconnect(&mut self) {
        self.reader = None;
        self.sender = None;
        self.attachments.detach(None);
    }

    fn on_frame(&mut self, frame: io::Result<Option<Frame>>) {
        let Ok(Some(frame)) = frame else {
            self.disconnect();
            return;
        };
        match frame.kind {
            FrameKind::Control => self.on_control(&frame.payload),
            FrameKind::Input => self.on_input(frame.stream, frame.payload),
            FrameKind::Credit => self.on_credit(frame.stream, &frame.payload),
            _ => {}
        }
    }

    fn on_control(&mut self, payload: &[u8]) {
        let Ok(command) = serde_json::from_slice::<HolderCommand>(payload) else {
            return;
        };
        match command {
            HolderCommand::Start { spec, restore, desktop } => {
                self.take_desktop(desktop);
                self.start(*spec, restore.map(|restore| *restore));
            }
            HolderCommand::Attach {
                credit,
                attachment,
                from_offset,
                legacy,
            } => self.attach(attachment, credit, from_offset, legacy),
            HolderCommand::Detach { attachment } => self.attachments.detach(attachment),
            HolderCommand::Refresh { attachment } => self.refresh(attachment),
            HolderCommand::Resize { size } => self.resize(size),
            HolderCommand::Stop { grace_ms } => self.stop(grace_ms, AfterExit::Report),
            HolderCommand::Restart { desktop } => {
                self.take_desktop(desktop);
                self.restart();
            }
            HolderCommand::Shutdown => self.shutdown(),
            HolderCommand::Name { name } => self.name = name,
            HolderCommand::SetOptions { options } => self.set_options(options),
            HolderCommand::ClearScrollback => self.clear_scrollback(),
        }
    }

    fn on_input(&mut self, attachment: u32, bytes: Vec<u8>) {
        if let Some(pty) = &self.pty {
            pty.write(bytes);
        }
        for notice in self.attachments.input_from(attachment, StdInstant::now()) {
            self.send(notice);
        }
    }

    fn on_credit(&mut self, attachment: u32, payload: &[u8]) {
        if let Some(bytes) = payload.first_chunk::<4>() {
            let session = Session {
                terminal: self.terminal.as_ref(),
                log: &self.log,
                max_rows: self.max_snapshot_rows(),
            };
            self.attachments.grant(attachment, u32::from_be_bytes(*bytes), &session);
        }
    }

    /// Starts the session; a restore first brings back its saved scrollback, then starts the shell or reports the
    /// session as it ended (US-3.1).
    fn start(&mut self, mut spec: HolderSpec, restore: Option<HolderRestore>) {
        if self.spec.is_some() {
            return;
        }
        self.status.size = spec.size;
        let config = TerminalConfig {
            size: trc_vt::TerminalSize {
                cols: spec.size.cols,
                rows: spec.size.rows,
            },
            scrollback_lines: spec.scrollback_lines as usize,
            xtversion: format!("trcd {}", env!("CARGO_PKG_VERSION")),
            foreground: DEFAULT_COLORS.0,
            background: DEFAULT_COLORS.1,
        };
        match GhosttyTerminal::new(&config) {
            Ok(terminal) => self.terminal = Some(terminal),
            Err(error) => return self.fail(format!("terminal emulator: {error}")),
        }
        let starts_shell = restore.as_ref().is_none_or(|restore| restore.start_shell);
        let note = if starts_shell {
            self.settle_folder(&mut spec)
        } else {
            None
        };
        self.spec = Some(spec);
        let Some(mut restore) = restore else {
            self.write_lines(&Vec::from_iter(note));
            self.start_saving(0);
            return self.spawn();
        };
        restore.lines.extend(note);
        let kept = self.replay_saved(&restore.lines);
        self.start_saving(kept);
        if restore.start_shell {
            return self.spawn();
        }
        self.status.state = restore.state;
        self.status.exit = restore.exit;
        self.status.failure = restore.failure;
        self.send_status();
    }

    /// Checks the folder `spec`'s shell is to start in. A folder refused gives way to the home folder, which the session
    /// then reports, with the folder refused: the app announces it, as it does not speak what a terminal shows when it
    /// attaches. Returns the line that says why.
    fn settle_folder(&mut self, spec: &mut HolderSpec) -> Option<String> {
        let asked = spec.cwd.clone();
        let note = checked_folder(spec);
        self.status.refused_folder = note.as_ref().and(asked);
        if note.is_some() {
            self.status.cwd.clone_from(&spec.cwd);
            self.status_dirty = true;
        }
        note
    }

    fn spawn(&mut self) {
        let Some(spec) = &self.spec else {
            return;
        };
        let (start, integration) = spawn_spec(spec, &self.desktop, self.status.size);
        self.status.integration = Some(integration);
        match Pty::spawn(&start) {
            Ok((pty, output)) => {
                self.status.state = SessionState::Running;
                self.status.pid = Some(pty.pid());
                self.status.started_at = Some(now_millis());
                self.status.exit = None;
                self.status.failure = None;
                self.pty = Some(pty);
                self.output = Some(output.chunks);
                self.exit = Some(output.exit);
            }
            Err(error) => self.fail(error.to_string()),
        }
        self.send_status();
    }

    fn fail(&mut self, reason: String) {
        self.status.state = SessionState::FailedToStart;
        self.status.failure = Some(reason);
        self.status.pid = None;
        self.send_status();
    }

    /// Starts an attachment. One from a protocol 1 core has no identifier: it is that core's one attachment, on
    /// [`SESSION_STREAM`], and always legacy.
    fn attach(&mut self, attachment: Option<u32>, credit: u32, from_offset: Option<u64>, legacy: bool) {
        let id = attachment.unwrap_or(SESSION_STREAM);
        let session = Session {
            terminal: self.terminal.as_ref(),
            log: &self.log,
            max_rows: self.max_snapshot_rows(),
        };
        self.attachments
            .attach(id, credit, from_offset, legacy || attachment.is_none(), &session);
    }

    fn refresh(&mut self, attachment: u32) {
        let session = Session {
            terminal: self.terminal.as_ref(),
            log: &self.log,
            max_rows: self.max_snapshot_rows(),
        };
        self.attachments.refresh(attachment, &session);
    }

    fn max_snapshot_rows(&self) -> usize {
        let lines = self.spec.as_ref().map_or(0, |spec| spec.scrollback_lines as usize);
        lines.saturating_mul(SNAPSHOT_ROW_FACTOR) + SNAPSHOT_ROW_SLACK
    }

    /// Resizes the emulator first and the PTY only once it has, so a resize the emulator refuses leaves both, and
    /// the size reported, as they were (US-1.11.3).
    fn resize(&mut self, size: TerminalSize) {
        if size.cols == 0 || size.rows == 0 {
            return;
        }
        let resized = self.terminal.as_mut().is_none_or(|terminal| {
            terminal
                .resize(trc_vt::TerminalSize {
                    cols: size.cols,
                    rows: size.rows,
                })
                .is_ok()
        });
        if !resized {
            return;
        }
        if let Some(pty) = &self.pty {
            let _ = pty.resize(size);
        }
        if let Some(persistence) = &mut self.persistence {
            persistence.rewrite();
        }
        self.status.size = size;
        self.send_status();
    }

    fn stop(&mut self, grace_ms: Option<u32>, after: AfterExit) {
        if self.pty.is_none() || self.exit.is_none() {
            return self.after_stopped(after);
        }
        self.after_exit = after;
        if self.stopping.is_none() {
            let grace = grace_ms.map_or(DEFAULT_GRACE, |ms| Duration::from_millis(u64::from(ms)));
            self.stopping = Some(Stopping {
                started: Instant::now(),
                plan: stop_plan(grace),
                next: 0,
            });
            self.escalate();
        }
    }

    /// Takes the desktop's variables for the next shell; an empty set leaves those it has.
    fn take_desktop(&mut self, desktop: BTreeMap<String, String>) {
        if !desktop.is_empty() {
            self.desktop = desktop.into_iter().map(|(name, value)| (name, Some(value))).collect();
        }
    }

    fn restart(&mut self) {
        self.stop(None, AfterExit::Restart);
    }

    fn shutdown(&mut self) {
        self.stop(None, AfterExit::Shutdown);
    }

    fn escalate(&mut self) {
        let Some(stopping) = &mut self.stopping else {
            return;
        };
        while let Some((delay, signal)) = stopping.plan.get(stopping.next).copied() {
            if stopping.started.elapsed() < delay {
                break;
            }
            stopping.next += 1;
            if let Some(pty) = &self.pty {
                pty.signal(signal);
            }
        }
    }

    fn on_exit(&mut self, status: ExitStatus) {
        let stopped = self.stopping.take().is_some();
        self.exit = None;
        self.pty = None;
        self.status.state = if stopped {
            SessionState::Stopped
        } else {
            SessionState::Exited
        };
        self.status.exit = Some(status);
        self.status.pid = None;
        self.send_status();
        let after = std::mem::replace(&mut self.after_exit, AfterExit::Report);
        self.after_stopped(after);
    }

    fn after_stopped(&mut self, after: AfterExit) {
        match after {
            AfterExit::Report => {}
            AfterExit::Restart => self.respawn_with_marker(),
            AfterExit::Shutdown => {
                self.send_event(&HolderEvent::Exiting);
                self.finished = true;
            }
        }
    }

    /// Starts the shell again below a marker, in the folder its shell last reported, unless on Windows that one leads
    /// off this computer's drives or cannot be checked, which terminal output may have named; a session whose shell
    /// reported none, as one kept as it ended, still has the folder the core reported unchecked, which is checked now.
    /// A folder refused gives way to the home folder, which the session then reports, with a line that says why
    /// (SEC-06). A holder from before 0.11 starts there without that line when the folder is gone; no protocol tells it
    /// apart, as only the line is missing.
    fn respawn_with_marker(&mut self) {
        self.forget_command();
        let mut marker = format!(
            "\x1b[?1049l\x1b]133;D\x07\x1b[0m\r\n[Restarted at {}]\r\n",
            format_utc(now_millis())
        );
        if let Some(mut spec) = self.spec.take() {
            if let Some(cwd) = &self.status.cwd {
                spec.cwd = Some(cwd.clone());
                spec.cwd_reported = true;
            }
            if let Some(note) = self.settle_folder(&mut spec) {
                marker.push_str(&format!("{}\r\n", strip_controls(&note)));
            }
            self.spec = Some(spec);
        }
        self.on_output(Some(marker.into_bytes()));
        self.spawn();
    }

    fn on_output(&mut self, chunk: Option<Vec<u8>>) {
        let Some(chunk) = chunk else {
            self.output = None;
            return;
        };
        let mut rest = chunk.as_slice();
        while !rest.is_empty() {
            let was_alternate = self.on_alternate_screen();
            let (now, later) = rest.split_at(self.feed(rest));
            self.log.push(now);
            self.attachments.push(now);
            if let Some(persistence) = &mut self.persistence {
                persistence.output();
            }
            if was_alternate && !self.on_alternate_screen() {
                if self.clear_waits {
                    self.clear_now();
                }
                self.left_alternate_screen();
            }
            rest = later;
        }
        self.status.last_output_at = Some(now_millis());
        self.status_dirty = true;
    }

    /// Feeds output to the terminal and returns how much it took: all of it, unless Clear scrollback waits for a
    /// full-screen program to leave its screen. It then stops where the program does, before what comes after is printed.
    fn feed(&mut self, output: &[u8]) -> usize {
        let Some(terminal) = &mut self.terminal else {
            return output.len();
        };
        let mut taken = 0;
        let mut events = Vec::new();
        // The sequences that leave the alternate screen end in `l` (DECRST) or `c` (a full reset).
        for piece in output.split_inclusive(|byte| self.clear_waits && matches!(byte, b'l' | b'c')) {
            events.extend(terminal.feed(piece));
            taken += piece.len();
            if self.clear_waits && !terminal.alternate_screen() {
                break;
            }
        }
        for event in events {
            self.on_terminal_event(event);
        }
        taken
    }

    fn on_alternate_screen(&self) -> bool {
        self.terminal.as_ref().is_some_and(TerminalState::alternate_screen)
    }

    /// Gives the history to every client that joined while the full-screen program ran (D-49).
    fn left_alternate_screen(&mut self) {
        let session = Session {
            terminal: self.terminal.as_ref(),
            log: &self.log,
            max_rows: self.max_snapshot_rows(),
        };
        self.attachments.left_alternate_screen(&session);
    }

    fn on_terminal_event(&mut self, event: TerminalEvent) {
        match event {
            TerminalEvent::Reply(bytes) => {
                if let Some(pty) = &self.pty {
                    pty.reply(bytes);
                }
            }
            TerminalEvent::Title(title) => {
                self.status.title = Some(title);
                self.status_dirty = true;
            }
            TerminalEvent::WorkingDirectory(url) => {
                self.status.cwd = path_from_file_url(&url).or(self.status.cwd.take());
                self.status_dirty = true;
            }
            TerminalEvent::CurrentDir { path, remote_host } => {
                if reported_here(remote_host.as_deref()) {
                    self.status.cwd = Some(path);
                    self.status_dirty = true;
                }
            }
            TerminalEvent::ScrollbackErased => {
                if let Some(persistence) = &mut self.persistence {
                    persistence.rewrite();
                }
            }
            TerminalEvent::Bell => self.on_bell(),
            TerminalEvent::Command(step) => self.on_command_step(step),
        }
    }

    fn flush_output(&mut self) {
        if self.sender.is_none() || self.attachments.is_empty() {
            return;
        }
        let session = Session {
            terminal: self.terminal.as_ref(),
            log: &self.log,
            max_rows: self.max_snapshot_rows(),
        };
        for item in self.attachments.drain(&session) {
            self.send(item);
        }
    }

    fn send(&self, item: Outgoing) {
        match item {
            Outgoing::Output(attachment, bytes) => {
                if let (Some(sender), Ok(encoded)) =
                    (&self.sender, frame::encode(FrameKind::Output, attachment, &bytes))
                {
                    sender.send(encoded);
                }
            }
            Outgoing::Event(event) => self.send_event(&event),
        }
    }

    fn flush_status(&mut self) {
        if self.status_dirty {
            self.send_status();
        }
    }

    fn send_status(&mut self) {
        if let Some(cwd) = self.pty.as_ref().and_then(Pty::cwd) {
            self.status.cwd = Some(cwd);
        }
        self.status_dirty = false;
        let event = HolderEvent::Status {
            status: self.status.clone(),
        };
        self.send_event(&event);
    }

    fn send_event(&self, event: &HolderEvent) {
        let Some(sender) = &self.sender else {
            return;
        };
        if let Ok(payload) = serde_json::to_vec(event)
            && let Ok(encoded) = frame::encode(FrameKind::Control, 0, &payload)
        {
            sender.send(encoded);
        }
    }
}

/// Checks the folder a shell is to start in: when it is not there or, for one a session reported on Windows, leads off
/// this computer's drive letters, the shell starts in the home folder, and this returns the line that says why. It
/// runs in the session's own process, so a slow drive holds up only this session (SEC-06). A folder the user chose may
/// be on a share.
fn checked_folder(spec: &mut HolderSpec) -> Option<String> {
    let reported = std::mem::take(&mut spec.cwd_reported);
    let folder = spec.cwd.as_deref()?;
    let exists = |folder: &str| Path::new(folder).is_dir();
    let note = if reported {
        folder_refusal(folder, cfg!(windows), exists)
    } else {
        (folder != spec.home && !exists(folder)).then(|| no_folder_note(folder))
    }?;
    spec.cwd = Some(spec.home.clone());
    Some(note)
}

/// How the session's shell starts, with shell integration unless it is off (US-5.1, P-73), and whether it has it. The
/// profile's and the session's own variables replace the desktop's.
fn spawn_spec(
    spec: &HolderSpec,
    desktop: &BTreeMap<String, Option<String>>,
    size: TerminalSize,
) -> (SpawnSpec, ShellIntegration) {
    let account = Account {
        home: spec.home.clone(),
        user: spec.user.clone(),
        shell: spec.profile.path.clone(),
    };
    let start = ShellStart {
        args: spec.profile.args.clone(),
        login: spec.profile.login,
        env: session_environment(
            &account,
            env!("CARGO_PKG_VERSION"),
            &[desktop, &spec.profile.env, &spec.env],
        ),
    };
    let (start, integration) = integrated_start(spec, start);
    let spawn = SpawnSpec {
        program: spec.profile.path.clone(),
        args: start.args,
        login: start.login,
        cwd: spec.cwd.clone().or_else(|| spec.profile.cwd.clone()),
        env: start.env,
        size,
    };
    (spawn, integration)
}

/// The shell's start with TRC's integration, unless the session, its profile or its host turned it off.
fn integrated_start(spec: &HolderSpec, start: ShellStart) -> (ShellStart, ShellIntegration) {
    if !spec.options.integration_on() || spec.profile.integration == Integration::Off {
        return (start, ShellIntegration::Off);
    }
    let kind = spec.profile.kind;
    let shell = Shell {
        kind,
        bash_major: (kind == ShellKind::Bash)
            .then(|| probe_bash_major(&spec.profile.path))
            .flatten(),
        scripts: spec.integration_dir.as_deref().map(Path::new),
    };
    integrated(shell, start)
}

async fn next_frame(reader: &mut Option<FrameReader<ReadHalf>>) -> io::Result<Option<Frame>> {
    match reader {
        Some(reader) => reader.next().await,
        None => std::future::pending().await,
    }
}

async fn next_chunk(output: &mut Option<mpsc::Receiver<Vec<u8>>>) -> Option<Vec<u8>> {
    match output {
        Some(output) => output.recv().await,
        None => std::future::pending().await,
    }
}

async fn wait_exit(exit: &mut Option<oneshot::Receiver<ExitStatus>>) -> ExitStatus {
    match exit {
        Some(exit) => exit.await.unwrap_or(ExitStatus {
            code: None,
            signal: None,
            ended: None,
        }),
        None => std::future::pending().await,
    }
}

async fn stop_deadline(stopping: &Option<Stopping>) {
    match stopping
        .as_ref()
        .and_then(|stopping| Some(stopping.started + stopping.plan.get(stopping.next)?.0))
    {
        Some(deadline) => sleep_until(deadline).await,
        None => std::future::pending().await,
    }
}
