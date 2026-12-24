//! Output that broke the engine: a program, or a file someone prints, must never end the session (SEC-06, NFR-11).

use std::fmt::Write as _;

use trc_vt::{GhosttyTerminal, Rgb, TerminalConfig, TerminalEvent, TerminalSize, TerminalState};

/// A terminal as a holder makes it: 80 by 24 with the default scrollback.
fn terminal() -> GhosttyTerminal {
    GhosttyTerminal::new(&TerminalConfig {
        size: TerminalSize { cols: 80, rows: 24 },
        scrollback_lines: 10_000,
        xtversion: "trcd 9.9.9".into(),
        foreground: Rgb(0xdd, 0xdd, 0xdd),
        background: Rgb(0x11, 0x11, 0x11),
    })
    .unwrap()
}

/// 1,700 links, then two rows, joined by a wrap, whose cells carry 18 accents each: one page of libghostty-vt cannot
/// hold the row they become in a wider window. 1.0.1 aborted there, and the holder and its shell with it
/// (<https://github.com/ghostty-org/ghostty/issues/15443>).
#[test]
fn survives_a_wider_window_after_many_links_and_accents() {
    const LINKS: usize = 1700;
    const CLUSTERS: usize = 72;
    let cluster = format!("a{}", "\u{301}".repeat(18));
    let mut output = "\r\n".repeat(550);
    for link in 0..LINKS {
        write!(output, "\x1b]8;;https://e/{link}\x07a\x1b]8;;\x07").unwrap();
    }
    output.push_str(&"a".repeat((160 - LINKS % 160) % 160));
    output.push_str(&cluster.repeat(CLUSTERS));
    output.push_str(&"a".repeat(80 - CLUSTERS));
    output.push_str(&cluster.repeat(CLUSTERS));
    output.push_str("\x1b]8;;https://e/new1\x07b\x1b]8;;\x07\x1b]8;;https://e/new2\x07b\x1b]8;;\x07");
    let mut term = terminal();
    term.feed(output.as_bytes());

    term.resize(TerminalSize { cols: 160, rows: 24 }).unwrap();

    term.feed(b"\r\nstill here");
    assert!(term.plain_text().unwrap().ends_with("still here"));
}

/// The app draws no images, so the engine must not tell programs that it does, nor keep what they send: 1.0.1 kept
/// every chunk of a transfer that never ended (NFR-09).
#[test]
fn refuses_images() {
    let mut term = terminal();
    let events = term.feed(b"\x1b_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\\x1b[c");
    let replies: Vec<u8> = events
        .iter()
        .filter_map(|event| match event {
            TerminalEvent::Reply(bytes) => Some(bytes.clone()),
            _ => None,
        })
        .flatten()
        .collect();
    let replies = String::from_utf8(replies).unwrap();
    assert!(!replies.contains("_G"), "{replies:?}");
    assert!(replies.ends_with('c'), "it still answers the next query: {replies:?}");
}
