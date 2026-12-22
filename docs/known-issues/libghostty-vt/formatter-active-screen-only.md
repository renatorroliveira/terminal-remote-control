# The formatter can't read the history behind a full-screen program

| Field               | Value                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| Fix belongs in      | Ghostty, libghostty-vt                                                   |
| Affects             | Every platform; libghostty-vt 1.0.1, and 1.1.0                           |
| Who is hurt         | Programs that save a terminal's history while an editor or pager is open |
| Upstream            | [ghostty#14815](https://github.com/ghostty-org/ghostty/pull/14815), open |
| Evidence            | Our tests                                                                |
| Drop the workaround | Once we use a version with that change                                   |

## What goes wrong

A terminal has two screens: the normal one with its history, and a second one for full-screen programs such as vim. The
library's formatter always reads the screen in use. While vim runs, there is no way to get the history as text.

## Example

Feed a terminal some lines and then `ESC [ ? 1049 h`, and format it. Only the empty second screen comes out.

## Our workaround

The daemon puts off saving and sending the history until the full-screen program leaves; it keeps no copy. A client that
connects meanwhile gets only that program's screen, and the history afterwards (`crates/trc-vt/src/stream.rs` and
`crates/trcd/src/holder/persistence.rs`, D-49). Tests in `stream.rs`, `history.rs` and
`persistence.rs` guard it.

## References

- [The formatter's own note](https://github.com/ghostty-org/ghostty/blob/vt-1.1.0/include/ghostty/vt/formatter.h#L218)
- Our measurements: [spike S12](../../spikes/S12.md)
