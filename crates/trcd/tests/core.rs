//! `trcd core` driven over its socket the way the app drives it through the bridge
//! (US-1.4.6, US-1.5.1, US-1.7, US-1.9, US-1.10, SEC-02, SEC-04.4, SEC-08, NFR-09).
#![cfg(unix)]

mod support;

use std::collections::BTreeMap;
use std::os::unix::fs::{MetadataExt, PermissionsExt};

use support::{AppClient, Installed, parent_of, prompted, stop, wait_child};
use trc_protocol::{
    AttachMode, ClientMessage, CreateSessionSpec, ErrorCode, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION, ServerMessage,
    SessionChange, SessionId, SessionInfo, SessionState, TerminalSize,
};

const SIZE: TerminalSize = TerminalSize { cols: 100, rows: 30 };

fn create_spec(name: Option<&str>) -> CreateSessionSpec {
    CreateSessionSpec {
        profile_id: None,
        cwd: None,
        cwd_reported: None,
        name: name.map(str::to_owned),
        env: BTreeMap::from([("PS1".into(), Some("$ ".into()))]),
        size: SIZE,
        scrollback_lines: None,
        options: None,
    }
}

async fn create(client: &mut AppClient, request_id: u32, name: Option<&str>) -> SessionInfo {
    client.send(&ClientMessage::Create {
        request_id,
        spec: create_spec(name),
    });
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
        matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } }
            if &session.id == id && session.state == state)
    };
    let ServerMessage::SessionEvent {
        change: SessionChange::Updated { session },
    } = client.take(wanted).await
    else {
        unreachable!()
    };
    session
}

async fn attach(client: &mut AppClient, request_id: u32, id: &SessionId) -> u32 {
    client.send(&ClientMessage::Attach {
        request_id,
        session: id.clone(),
        mode: AttachMode::Full,
        from_offset: None,
    });
    let ServerMessage::Attached { stream, credit, .. } = client
        .take(|m| matches!(m, ServerMessage::Attached { request_id: r, .. } if *r == request_id))
        .await
    else {
        unreachable!()
    };
    assert_eq!(credit, 1024 * 1024);
    stream
}

async fn done(client: &mut AppClient, request_id: u32) {
    client
        .take(|m| matches!(m, ServerMessage::Done { request_id: r } if *r == request_id))
        .await;
}

async fn running_session(client: &mut AppClient, name: Option<&str>) -> (SessionId, u32) {
    let session = create(client, 1, name).await;
    until_state(client, &session.id, SessionState::Running).await;
    let stream = attach(client, 2, &session.id).await;
    client.until(|c| prompted(&c.text(stream))).await;
    (session.id, stream)
}

#[tokio::test]
async fn greets_with_the_version_and_the_binary_checksum() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::connect(&installed.core_socket()).await;
    client.send(&ClientMessage::Hello {
        min_proto: 1,
        max_proto: PROTOCOL_VERSION + 1,
        app_version: "0".into(),
        caps: vec![],
        desktop: None,
    });
    let welcome = client.take(|m| matches!(m, ServerMessage::Welcome { .. })).await;
    let ServerMessage::Welcome {
        proto,
        daemon_version,
        binary_sha256,
        details,
        ..
    } = welcome
    else {
        unreachable!()
    };
    assert_eq!(proto, PROTOCOL_VERSION);
    assert_eq!(daemon_version, env!("CARGO_PKG_VERSION"));
    assert_eq!(binary_sha256, trcd::digest::sha256_file(&installed.binary).unwrap());
    let details = details.expect("the welcome names the host's details");
    assert_eq!(details.home, installed.home.to_string_lossy());
    let root = installed.root.canonicalize().unwrap();
    assert_eq!(details.install_root, root.to_string_lossy());
    assert_eq!(details.log_dir, root.join("logs").to_string_lossy());
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap();
    assert!(details.started_at <= u64::try_from(now.as_millis()).unwrap());
    assert!(details.started_at + 60_000 > u64::try_from(now.as_millis()).unwrap());
    stop(core);
}

#[tokio::test]
async fn refuses_an_app_without_a_common_protocol_version() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::connect(&installed.core_socket()).await;
    client.send(&ClientMessage::Hello {
        min_proto: PROTOCOL_VERSION + 1,
        max_proto: PROTOCOL_VERSION + 2,
        app_version: "9".into(),
        caps: vec![],
        desktop: None,
    });
    let refusal = client.take(|m| matches!(m, ServerMessage::Incompatible { .. })).await;
    assert_eq!(
        refusal,
        ServerMessage::Incompatible {
            min_proto: MIN_PROTOCOL_VERSION,
            max_proto: PROTOCOL_VERSION
        }
    );
    client.until_closed().await;
    stop(core);
}

#[tokio::test]
async fn requires_the_handshake_first() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::connect(&installed.core_socket()).await;
    client.send(&ClientMessage::Ping { request_id: 1 });
    let error = client.take(|m| matches!(m, ServerMessage::Error { .. })).await;
    assert!(
        matches!(
            error,
            ServerMessage::Error {
                code: ErrorCode::BadRequest,
                ..
            }
        ),
        "{error:?}"
    );
    client.until_closed().await;
    stop(core);
}

#[tokio::test]
async fn lists_the_login_shell_first() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    client.send(&ClientMessage::ListProfiles { request_id: 4 });
    let ServerMessage::Profiles { profiles, .. } = client.take(|m| matches!(m, ServerMessage::Profiles { .. })).await
    else {
        unreachable!()
    };
    assert_eq!(
        (profiles[0].id.as_str(), profiles[0].path.as_str()),
        ("login", "/bin/sh")
    );
    stop(core);
}

#[tokio::test]
async fn runs_a_session_and_relays_input_and_output() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let created = create(&mut client, 1, None).await;
    assert_eq!(created.state, SessionState::Starting);
    assert_eq!(created.profile.id, "login");
    assert_eq!(created.cwd.as_deref(), Some(installed.home.to_str().unwrap()));
    let running = until_state(&mut client, &created.id, SessionState::Running).await;
    assert!(running.pid.is_some() && running.started_at.is_some());
    let stream = attach(&mut client, 2, &created.id).await;
    client.until(|c| prompted(&c.text(stream))).await;
    client.input(stream, "echo trc-$((6*7)) $HOME\r");
    client
        .until(|c| c.text(stream).contains(&format!("trc-42 {}", installed.home.display())))
        .await;
    client.send(&ClientMessage::Resize {
        request_id: 3,
        session: created.id.clone(),
        size: TerminalSize { cols: 120, rows: 40 },
    });
    done(&mut client, 3).await;
    client.input(stream, "stty size\r");
    client.until(|c| c.text(stream).contains("40 120")).await;
    stop(core);
}

/// Duplicate asks for the folder a session reported, which its holder checks before the shell starts there: one that is
/// gone starts the shell in the home folder below one line that says so (US-1.10.5, SEC-06, review round 5).
#[tokio::test]
async fn starts_a_duplicate_whose_reported_folder_is_gone_in_the_home_folder() {
    starts_in_the_home_folder_saying(Some(true), |gone| format!("The folder {gone} no longer exists")).await;
}

/// A folder the user mistyped starts the shell in the home folder too, which must not go unsaid (US-1.7.2).
#[tokio::test]
async fn says_so_when_the_folder_the_user_chose_is_not_there() {
    starts_in_the_home_folder_saying(None, |gone| format!("There is no folder {gone}")).await;
}

/// A chosen folder may start with `~`, for the home folder (US-1.7.2).
#[tokio::test]
async fn starts_in_a_folder_below_the_home_folder_written_with_a_tilde() {
    let installed = Installed::new();
    std::fs::create_dir_all(installed.home.join("src/trc")).unwrap();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let spec = CreateSessionSpec {
        cwd: Some("~/src/trc".into()),
        ..create_spec(None)
    };
    client.send(&ClientMessage::Create { request_id: 1, spec });
    let ServerMessage::Created { session, .. } = client
        .take(|m| matches!(m, ServerMessage::Created { request_id: 1, .. }))
        .await
    else {
        unreachable!()
    };
    let stream = attach(&mut client, 2, &session.id).await;
    client.until(|c| prompted(&c.text(stream))).await;
    client.input(stream, "pwd\r");
    let folder = installed.home.join("src/trc").to_string_lossy().into_owned();
    client
        .until(|c| c.text(stream).contains(&format!("{folder}\r\n")))
        .await;
    let text = client.text(stream);
    assert!(!text.contains("There is no folder"), "{text}");
    stop(core);
}

/// Waits until the session's state names the folder its shell could not start in, which the app then says, as nothing
/// speaks what the terminal shows when it attaches (US-1.7.2, US-3.1.7).
async fn refused(client: &mut AppClient, folder: &str) {
    client
        .take(|m| matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } } if session.refused_folder.as_deref().is_some_and(|refused| refused.ends_with(folder)) && session.started_at.is_some()))
        .await;
}

async fn starts_in_the_home_folder_saying(cwd_reported: Option<bool>, note: impl Fn(&str) -> String) {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let gone = installed.home.join("trc-gone").to_string_lossy().into_owned();
    let spec = CreateSessionSpec {
        cwd: Some(gone.clone()),
        cwd_reported,
        ..create_spec(None)
    };
    client.send(&ClientMessage::Create { request_id: 1, spec });
    let ServerMessage::Created { session, .. } = client
        .take(|m| matches!(m, ServerMessage::Created { request_id: 1, .. }))
        .await
    else {
        unreachable!()
    };
    refused(&mut client, &gone).await;
    let stream = attach(&mut client, 2, &session.id).await;
    client.until(|c| prompted(&c.text(stream))).await;
    client.input(stream, "pwd\r");
    let home = installed.home.to_string_lossy().into_owned();
    client.until(|c| c.text(stream).contains(&format!("{home}\r\n"))).await;
    let note = note(&gone);
    let text = client.text(stream);
    assert_eq!(text.matches(&note).count(), 1, "{text}");
    stop(core);
}

#[tokio::test]
async fn renames_reorders_and_lists_sessions() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let first = create(&mut client, 1, Some("first")).await;
    let second = create(&mut client, 2, None).await;
    client.send(&ClientMessage::Rename {
        request_id: 3,
        session: second.id.clone(),
        name: Some("build".into()),
    });
    done(&mut client, 3).await;
    client.send(&ClientMessage::Reorder {
        request_id: 4,
        session: second.id.clone(),
        index: 0,
    });
    done(&mut client, 4).await;
    let reordered = client
        .take(|m| {
            matches!(
                m,
                ServerMessage::SessionEvent {
                    change: SessionChange::Reordered { .. }
                }
            )
        })
        .await;
    let ServerMessage::SessionEvent {
        change: SessionChange::Reordered { order },
    } = reordered
    else {
        unreachable!()
    };
    assert_eq!(order, vec![second.id.clone(), first.id.clone()]);
    client.send(&ClientMessage::ListSessions { request_id: 5 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    let summary: Vec<(Option<&str>, u32)> = sessions.iter().map(|s| (s.custom_name.as_deref(), s.order)).collect();
    assert_eq!(summary, vec![(Some("build"), 0), (Some("first"), 1)]);
    client.send(&ClientMessage::Rename {
        request_id: 6,
        session: SessionId("0000000000000000".into()),
        name: None,
    });
    let error = client.take(|m| matches!(m, ServerMessage::Error { .. })).await;
    assert!(matches!(
        error,
        ServerMessage::Error {
            request_id: Some(6),
            code: ErrorCode::UnknownSession,
            ..
        }
    ));
    stop(core);
}

/// A restart goes back to the folder the shell was in; when that is gone, the shell must not move to the home folder
/// unsaid (US-1.7.2, US-3.1.7).
#[tokio::test]
async fn says_so_when_a_restart_finds_the_folder_gone() {
    let installed = Installed::new();
    let folder = installed.home.join("trc-work");
    std::fs::create_dir(&folder).unwrap();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let (id, stream) = running_session(&mut client, None).await;
    client.input(stream, "cd trc-work && echo moved-$((6*7))\r");
    client.until(|c| c.text(stream).contains("moved-42")).await;
    client
        .take(|m| matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } } if session.cwd.as_deref().is_some_and(|cwd| cwd.ends_with("trc-work"))))
        .await;
    std::fs::remove_dir(&folder).unwrap();
    client.send(&ClientMessage::Restart {
        request_id: 4,
        session: id.clone(),
    });
    done(&mut client, 4).await;
    let note = "trc-work no longer exists, so the shell starts in your home folder";
    client.until(|c| c.text(stream).contains(note)).await;
    refused(&mut client, "trc-work").await;
    client.send(&ClientMessage::Restart {
        request_id: 5,
        session: id.clone(),
    });
    client
        .take(|m| matches!(m, ServerMessage::SessionEvent { change: SessionChange::Updated { session } } if session.state == SessionState::Running && session.refused_folder.is_none()))
        .await;
    stop(core);
}

#[tokio::test]
async fn stops_restarts_and_closes_a_session() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let (id, stream) = running_session(&mut client, None).await;
    client.send(&ClientMessage::Stop {
        request_id: 3,
        session: id.clone(),
        grace_ms: Some(200),
    });
    done(&mut client, 3).await;
    let stopped = until_state(&mut client, &id, SessionState::Stopped).await;
    assert!(stopped.exit.is_some());
    client.send(&ClientMessage::Restart {
        request_id: 4,
        session: id.clone(),
    });
    done(&mut client, 4).await;
    until_state(&mut client, &id, SessionState::Running).await;
    client.until(|c| c.text(stream).contains("[Restarted at ")).await;
    let holder_socket = installed.root.join(format!("run/holders/{}.sock", id.0));
    assert!(holder_socket.exists());
    client.send(&ClientMessage::Close {
        request_id: 5,
        session: id.clone(),
    });
    done(&mut client, 5).await;
    let closed = client
        .take(|m| matches!(m, ServerMessage::SessionEvent { change: SessionChange::Closed { session_id } } if *session_id == id))
        .await;
    assert!(matches!(closed, ServerMessage::SessionEvent { .. }));
    assert!(!holder_socket.exists());
    stop(core);
}

#[tokio::test]
async fn sessions_survive_a_core_crash_and_are_adopted_by_the_next_core() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let (id, stream) = running_session(&mut client, Some("survivor")).await;
    client.input(stream, "echo before-crash\r");
    client.until(|c| c.text(stream).contains("before-crash\r\n")).await;
    stop(core);
    client.until_closed().await;

    let next = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    client.send(&ClientMessage::ListSessions { request_id: 1 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    assert_eq!(sessions.len(), 1);
    assert_eq!(sessions[0].id, id);
    assert_eq!(sessions[0].custom_name.as_deref(), Some("survivor"));
    assert_eq!(sessions[0].state, SessionState::Running);
    let stream = attach(&mut client, 2, &id).await;
    client.until(|c| c.text(stream).contains("before-crash")).await;
    client.input(stream, "echo after-crash\r");
    client.until(|c| c.text(stream).contains("after-crash\r\n")).await;
    stop(next);
}

#[tokio::test]
async fn serves_at_once_while_holders_it_finds_do_not_answer() {
    let installed = Installed::new();
    stop(installed.start_core());
    let holders = installed.root.join("run/holders");
    let silent: Vec<_> = (0..3)
        .map(|n| std::os::unix::net::UnixListener::bind(holders.join(format!("{n:016x}.sock"))).unwrap())
        .collect();
    let started = std::time::Instant::now();
    let core = installed.start_core();
    let _client = AppClient::greeted(&installed.core_socket()).await;
    assert!(
        started.elapsed() < std::time::Duration::from_secs(8),
        "the core answered after {:?}",
        started.elapsed()
    );
    drop(silent);
    stop(core);
}

#[tokio::test]
async fn adopts_a_holder_that_answers_late_and_announces_its_session() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let (id, _stream) = running_session(&mut client, Some("late")).await;
    client.send(&ClientMessage::ListSessions { request_id: 3 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    let shell = i32::try_from(sessions[0].pid.unwrap()).unwrap();
    let holder = rustix::process::Pid::from_raw(parent_of(shell)).unwrap();
    stop(core);
    client.until_closed().await;
    let stopped = Stopped::new(holder);
    let next = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    tokio::time::sleep(std::time::Duration::from_secs(3)).await;
    drop(stopped);
    let announced = client
        .take(|m| matches!(m, ServerMessage::SessionEvent { change: SessionChange::Created { session } } if session.id == id))
        .await;
    assert!(matches!(announced, ServerMessage::SessionEvent { .. }));
    stop(next);
}

#[tokio::test]
async fn brings_back_a_session_whose_holder_was_silent_at_start_and_then_died() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let (id, _stream) = running_session(&mut client, Some("lost")).await;
    client.send(&ClientMessage::ListSessions { request_id: 3 });
    let ServerMessage::Sessions { sessions, .. } = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await
    else {
        unreachable!()
    };
    let shell = i32::try_from(sessions[0].pid.unwrap()).unwrap();
    let holder = rustix::process::Pid::from_raw(parent_of(shell)).unwrap();
    stop(core);
    client.until_closed().await;
    let stopped = Stopped::new(holder);
    let next = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    tokio::time::sleep(std::time::Duration::from_secs(3)).await;
    rustix::process::kill_process(holder, rustix::process::Signal::KILL).unwrap();
    drop(stopped);
    let ServerMessage::SessionEvent {
        change: SessionChange::Created { session },
    } = client
        .take(|m| matches!(m, ServerMessage::SessionEvent { change: SessionChange::Created { session } } if session.id == id))
        .await
    else {
        unreachable!()
    };
    assert_eq!(session.custom_name.as_deref(), Some("lost"));
    assert!(session.restored.is_some(), "{session:?}");
    stop(next);
}

/// A process held stopped, which resumes when this drops, and is killed too when a panic dropped it, so a failing test
/// never leaves a stopped holder behind.
struct Stopped(rustix::process::Pid);

impl Stopped {
    fn new(pid: rustix::process::Pid) -> Self {
        rustix::process::kill_process(pid, rustix::process::Signal::STOP).unwrap();
        Self(pid)
    }
}

impl Drop for Stopped {
    fn drop(&mut self) {
        let _ = rustix::process::kill_process(self.0, rustix::process::Signal::CONT);
        if std::thread::panicking() {
            let _ = rustix::process::kill_process(self.0, rustix::process::Signal::KILL);
        }
    }
}

#[tokio::test]
async fn removes_stale_holder_sockets_and_a_stale_core_socket() {
    let installed = Installed::new();
    let first = installed.start_core();
    stop(first);
    let holders = installed.root.join("run/holders");
    let stale = holders.join("0123456789abcdef.sock");
    drop(std::os::unix::net::UnixListener::bind(&stale).unwrap());
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    client.send(&ClientMessage::ListSessions { request_id: 1 });
    let sessions = client.take(|m| matches!(m, ServerMessage::Sessions { .. })).await;
    assert_eq!(
        sessions,
        ServerMessage::Sessions {
            request_id: 1,
            sessions: vec![]
        }
    );
    assert!(!stale.exists());
    stop(core);
}

#[test]
fn only_one_core_runs_per_user() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut second = installed.command(&["core"]).spawn().unwrap();
    assert_eq!(wait_child(&mut second).code(), Some(75));
    stop(core);
}

#[test]
fn refuses_to_start_from_an_install_others_can_write() {
    let installed = Installed::new();
    std::fs::set_permissions(&installed.binary, std::fs::Permissions::from_mode(0o722)).unwrap();
    let output = installed.command(&["core"]).output().unwrap();
    assert_eq!(output.status.code(), Some(78));
    assert!(String::from_utf8_lossy(&output.stderr).contains("writable by group or others"));
}

#[tokio::test]
async fn fails_a_new_session_at_once_naming_a_folder_above_the_root_that_became_unsafe() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    std::fs::set_permissions(&installed.base, std::fs::Permissions::from_mode(0o777)).unwrap();
    let started = std::time::Instant::now();
    let session = create(&mut client, 1, None).await;
    let failed = until_state(&mut client, &session.id, SessionState::FailedToStart).await;
    std::fs::set_permissions(&installed.base, std::fs::Permissions::from_mode(0o700)).unwrap();
    assert!(started.elapsed() < std::time::Duration::from_secs(3));
    let failure = failed.failure.unwrap_or_default();
    assert!(failure.contains(&installed.base.display().to_string()), "{failure}");
    assert!(failure.contains("can be changed by other users"), "{failure}");
    stop(core);
}

#[tokio::test]
async fn keeps_private_files_and_logs_without_terminal_content() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = AppClient::greeted(&installed.core_socket()).await;
    let (id, stream) = running_session(&mut client, None).await;
    client.input(stream, "echo canary-$((1+1))-5e1f\r");
    client.until(|c| c.text(stream).contains("canary-2-5e1f\r\n")).await;
    client.send(&ClientMessage::Close {
        request_id: 9,
        session: id,
    });
    done(&mut client, 9).await;
    stop(core);
    let mode = |path: &std::path::Path| std::fs::metadata(path).unwrap().mode() & 0o777;
    assert_eq!(mode(&installed.root.join("run")), 0o700);
    assert_eq!(mode(&installed.root.join("run/holders")), 0o700);
    assert_eq!(mode(&installed.root.join("logs")), 0o700);
    let logs: Vec<_> = std::fs::read_dir(installed.root.join("logs"))
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    assert!(!logs.is_empty());
    let text: String = logs
        .iter()
        .map(|path| {
            assert_eq!(mode(path), 0o600, "{}", path.display());
            std::fs::read_to_string(path).unwrap()
        })
        .collect();
    assert!(text.contains("session created"), "{text}");
    assert!(!text.contains("canary-2-5e1f"), "{text}");
}
