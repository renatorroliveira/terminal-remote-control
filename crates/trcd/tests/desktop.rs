//! The desktop's variables in the sessions of This computer on Linux (US-7.2.2, P-129): the app sends them when it
//! connects, a new, restarted or restored session has them, and neither the disk nor the log ever does.
#![cfg(target_os = "linux")]

mod support;

use std::collections::BTreeMap;
use std::path::Path;
use std::time::Duration;

use support::{AppClient, Installed, prompted, stop, wait_for_server};
use trc_protocol::{
    AttachMode, ClientMessage, CreateSessionSpec, ServerMessage, SessionId, SessionState, TerminalSize,
};

/// A client greeted as the app on This computer, which sends `bus` as the session bus.
async fn app_on_desktop(installed: &Installed, bus: &str) -> AppClient {
    let mut client = AppClient::connect(&installed.core_socket()).await;
    let desktop = [("DBUS_SESSION_BUS_ADDRESS", bus), ("LD_PRELOAD", "/tmp/refused.so")];
    client.send(&ClientMessage::Hello {
        min_proto: 1,
        max_proto: trc_protocol::PROTOCOL_VERSION,
        app_version: "test".into(),
        caps: vec![],
        desktop: Some(desktop.map(|(name, value)| (name.into(), value.into())).into()),
    });
    client
        .take(|message| matches!(message, ServerMessage::Welcome { .. }))
        .await;
    client
}

async fn create(client: &mut AppClient) -> SessionId {
    client.send(&ClientMessage::Create {
        request_id: 1,
        spec: CreateSessionSpec {
            profile_id: None,
            cwd: None,
            cwd_reported: None,
            name: None,
            env: BTreeMap::from([("PS1".into(), Some("$ ".into()))]),
            size: TerminalSize { cols: 80, rows: 24 },
            scrollback_lines: None,
            options: None,
        },
    });
    let created = client
        .take(|message| matches!(message, ServerMessage::Created { .. }))
        .await;
    let ServerMessage::Created { session, .. } = created else {
        unreachable!()
    };
    session.id
}

/// Has the session's shell print the two variables, and waits until it printed `wanted`.
async fn sees(client: &mut AppClient, request_id: u32, session: &SessionId, wanted: &str) {
    client.send(&ClientMessage::Attach {
        request_id,
        session: session.clone(),
        mode: AttachMode::Full,
        from_offset: None,
    });
    let attached = client
        .take(|message| matches!(message, ServerMessage::Attached { request_id: r, .. } if *r == request_id))
        .await;
    let ServerMessage::Attached { stream, .. } = attached else {
        unreachable!()
    };
    client.until(|client| prompted(&client.text(stream))).await;
    client.input(
        stream,
        "echo \"bus=[$DBUS_SESSION_BUS_ADDRESS] preload=[$LD_PRELOAD]\"\r",
    );
    let line = format!("bus=[{wanted}] preload=[]");
    client.until(|client| client.text(stream).contains(&line)).await;
}

fn holders(installed: &Installed) -> usize {
    let pattern = format!("{} holder", installed.binary.display());
    let output = std::process::Command::new("pgrep")
        .args(["-f", &pattern])
        .output()
        .unwrap();
    String::from_utf8_lossy(&output.stdout).lines().count()
}

/// Every file below `folder` whose bytes hold `text`.
fn files_with(folder: &Path, text: &str) -> Vec<String> {
    let mut found = Vec::new();
    for entry in std::fs::read_dir(folder).unwrap().flatten() {
        let path = entry.path();
        let kind = entry.file_type().unwrap();
        if kind.is_dir() {
            found.extend(files_with(&path, text));
        } else if kind.is_file() && String::from_utf8_lossy(&std::fs::read(&path).unwrap()).contains(text) {
            found.push(path.to_string_lossy().into_owned());
        }
    }
    found
}

#[tokio::test]
async fn sessions_reach_the_desktop_the_app_runs_on_and_nothing_keeps_its_variables_us_7_2_2_sec_08() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = app_on_desktop(&installed, "unix:path=/first").await;
    let session = create(&mut client).await;
    drop(client);
    wait_until_saved(&installed, &session);
    assert_eq!(files_with(&installed.root, "unix:path=/first"), Vec::<String>::new());

    let mut client = app_on_desktop(&installed, "unix:path=/second").await;
    client.send(&ClientMessage::Restart {
        request_id: 2,
        session: session.clone(),
    });
    client
        .take(|message| matches!(message, ServerMessage::Done { request_id: 2 }))
        .await;
    client
        .take(|message| {
            matches!(message, ServerMessage::SessionEvent {
                change: trc_protocol::SessionChange::Updated { session },
            } if session.state == SessionState::Running)
        })
        .await;
    sees(&mut client, 3, &session, "unix:path=/second").await;
    stop(core);
}

#[tokio::test]
async fn saved_sessions_wait_for_the_first_app_and_come_back_on_its_desktop_p_129() {
    let installed = Installed::new();
    let core = installed.start_core();
    let mut client = app_on_desktop(&installed, "unix:path=/before").await;
    let session = create(&mut client).await;
    sees(&mut client, 2, &session, "unix:path=/before").await;
    drop(client);
    stop(core);
    support::kill_matching(&format!("{} holder", installed.binary.display()));
    let record = installed.root.join("sessions").join(&session.0).join("meta.json");
    let saved = std::fs::read(&record).unwrap();

    let core = installed.start_core();
    wait_for_server(&installed.core_socket());
    std::thread::sleep(Duration::from_millis(500));
    assert_eq!(holders(&installed), 0, "a session came back before any app");
    assert_eq!(
        std::fs::read(&record).unwrap(),
        saved,
        "its record changed before it came back"
    );

    let mut client = app_on_desktop(&installed, "unix:path=/after").await;
    sees(&mut client, 2, &session, "unix:path=/after").await;
    stop(core);
}

fn wait_until_saved(installed: &Installed, session: &SessionId) {
    let folder = installed.root.join("sessions").join(&session.0);
    support::wait_for(&folder.join("meta.json"));
    std::thread::sleep(Duration::from_secs(1));
}
