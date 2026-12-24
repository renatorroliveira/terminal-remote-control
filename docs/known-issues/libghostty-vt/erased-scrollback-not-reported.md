# The library doesn't say that a program erased the scrollback

| Field               | Value                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------- |
| Fix belongs in      | Ghostty, libghostty-vt                                                                  |
| Affects             | Every platform; libghostty-vt 1.1.0                                                     |
| Who is hurt         | Programs that keep a copy of the scrollback elsewhere: what the user erased stays in it |
| Upstream            | No report found on 2026-12-23                                                           |
| Evidence            | Our tests, and the library's header, which offers no callback for it                    |
| Drop the workaround | Once the library reports it                                                             |

## What goes wrong

A program can erase the scrollback with `ESC [ 3 J`, as `clear` does on Linux, or with `ESC c`, as `reset` does. The library
does it and tells nobody.

## Example

Feed a terminal 100 lines and then `ESC [ 3 J`. Its scrollback is empty, and no callback ran.

## Our workaround

The daemon looks for those sequences in the output itself and then writes the saved scrollback anew
(`crates/trc-vt/src/erase.rs`). It may take a sequence for one that isn't, which costs one needless write. The tests in
`erase.rs` and `forgets_on_disk_what_a_program_erased` in `crates/trcd/tests/persistence.rs` guard it.
