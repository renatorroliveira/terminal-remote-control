//! What the tests of a registered core share, whichever service manager runs it (US-7.2.1, P-128).

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use trc_protocol::{
    ClientMessage, CreateSessionSpec, ServerMessage, ServiceInfo, SessionInfo, SessionState, TerminalSize,
};

use super::{AppClient, Installed, WAIT, wait_for_server};

/// How long a service manager may take to start a core again: both wait 1 s first.
const RESTART_WAIT: Duration = Duration::from_secs(20);

/// The process ID of the install's core, from its lock.
pub fn core_pid(installed: &Installed) -> Option<u32> {
    let lock = std::fs::read_to_string(installed.root.join("run/core.lock")).ok()?;
    lock.lines().next()?.parse().ok()
}

/// Has the app's bootstrap script, run by `shell` (`/bin/sh -s` with the environment it needs), do `command` on the
/// install, and returns what it answered. As the app does, it sends the command only once the script said hello: dash
/// reads ahead of the script it runs.
pub fn bootstrap(installed: &Installed, shell: &mut Command, command: &str) -> String {
    let script = include_str!("../../../../apps/desktop/resources/bin/bootstrap.sh");
    let mut child = shell.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let mut input = child.stdin.take().unwrap();
    let mut output = BufReader::new(child.stdout.take().unwrap());
    write!(input, "TRC_NONCE=n\nTRC_ROOT='{}'\n{script}", installed.root.display()).unwrap();
    let mut answer = String::new();
    while !answer.contains("n HELLO") {
        assert_ne!(output.read_line(&mut answer).unwrap(), 0, "no hello: {answer}");
    }
    write!(input, "{command}\nEXIT\n").unwrap();
    drop(input);
    output.read_to_string(&mut answer).unwrap();
    child.wait().unwrap();
    answer
}

/// Has the running core's lock name an older version, so the next bridge replaces the core, and returns its process ID.
pub fn pretend_older_core(installed: &Installed) -> u32 {
    let pid = core_pid(installed).expect("a running core");
    std::fs::write(installed.root.join("run/core.lock"), format!("{pid}\n0.0.1\nnone\n")).unwrap();
    pid
}

/// Waits until a core other than `before` serves the install.
pub fn wait_for_another_core(installed: &Installed, before: u32) -> u32 {
    let deadline = Instant::now() + RESTART_WAIT;
    loop {
        if let Some(pid) = core_pid(installed).filter(|pid| *pid != before) {
            wait_for_server(&installed.core_socket());
            return pid;
        }
        assert!(Instant::now() < deadline, "the core did not start again");
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// A client greeted in the newest protocol, and how its core says it runs.
pub async fn greeted(installed: &Installed) -> (AppClient, ServiceInfo) {
    let mut client = AppClient::connect(&installed.core_socket()).await;
    client.send(&ClientMessage::Hello {
        min_proto: 1,
        max_proto: trc_protocol::PROTOCOL_VERSION,
        app_version: "test".into(),
        caps: vec![],
        desktop: None,
    });
    let ServerMessage::Welcome { service, .. } = client
        .take(|message| matches!(message, ServerMessage::Welcome { .. }))
        .await
    else {
        unreachable!()
    };
    (client, service.expect("a service"))
}

/// Creates a session and returns its shell's process ID.
pub async fn create_session(client: &mut AppClient) -> u32 {
    client.send(&ClientMessage::Create {
        request_id: 1,
        spec: CreateSessionSpec {
            profile_id: None,
            cwd: None,
            cwd_reported: None,
            name: Some("registered".into()),
            env: BTreeMap::new(),
            size: TerminalSize { cols: 80, rows: 24 },
            scrollback_lines: None,
            options: None,
        },
    });
    running_session(client).await.pid.unwrap()
}

/// The running session, once there is one.
pub async fn running_session(client: &mut AppClient) -> SessionInfo {
    let deadline = Instant::now() + WAIT;
    loop {
        client.send(&ClientMessage::ListSessions { request_id: 9 });
        let ServerMessage::Sessions { sessions, .. } = client
            .take(|message| matches!(message, ServerMessage::Sessions { request_id: 9, .. }))
            .await
        else {
            unreachable!()
        };
        if let Some(session) = sessions
            .into_iter()
            .find(|session| session.state == SessionState::Running && session.pid.is_some())
        {
            return session;
        }
        assert!(Instant::now() < deadline, "no session runs");
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

/// Kills a process outright, as a crash would.
pub fn kill(pid: u32) {
    let pid = rustix::process::Pid::from_raw(pid.cast_signed()).unwrap();
    rustix::process::kill_process(pid, rustix::process::Signal::KILL).unwrap();
}
