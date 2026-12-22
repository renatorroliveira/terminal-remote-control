# The formatter leaves out prompt marks

| Field               | Value                                                                         |
| ------------------- | ----------------------------------------------------------------------------- |
| Fix belongs in      | Ghostty, libghostty-vt                                                        |
| Affects             | Every platform; libghostty-vt 1.0.1, 1.1.0 and `main` on 2026-12-22           |
| Who is hurt         | Programs that restore a terminal and want to move between commands afterwards |
| Upstream            | No report found, 2026-12-22                                                   |
| Evidence            | Our tests; the source has no code for it                                      |
| Drop the workaround | Once the formatter can write them                                             |

## What goes wrong

Shells mark where a prompt, a command and its output begin with `OSC 133`. The library reads the marks and keeps them, but
its formatter doesn't write them back. A restored terminal has the text and has lost where each command was.

## Example

Feed `ESC ] 133 ; A ESC \ $ ls` to a terminal and format it for a terminal again. The mark is missing.

## Our workaround

The daemon records the marks itself and puts them back into the text: `crates/trc-vt/src/marks.rs` (D-56). Tests in
`stream.rs` and `history.rs` guard it. The library also offers each row's mark for reading, which might replace part of that.

## References

- [The marks a row has](https://github.com/ghostty-org/ghostty/blob/vt-1.0.1/include/ghostty/vt/screen.h#L316)
- Our measurements: [spike S14](../../spikes/S14.md)
