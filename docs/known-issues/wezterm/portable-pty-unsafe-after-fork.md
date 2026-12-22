# portable-pty does unsafe work between fork and exec

| Field               | Value                                                                                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | wezterm, `pty/src/unix.rs`                                                                                                                                                                           |
| Affects             | macOS and Linux; the `portable-pty` crate                                                                                                                                                            |
| Who is hurt         | Programs with several threads that start shells                                                                                                                                                      |
| Upstream            | [wezterm#7893](https://github.com/wezterm/wezterm/issues/7893), open, about the same function; a fix, [#8493](https://github.com/wezterm/wezterm/pull/8493), is open. No report about the allocation |
| Evidence            | Shells crashed or hung when started at the same time, on musl. **Which of the two faults caused it is uncertain**                                                                                    |
| Drop the workaround | We don't use the crate                                                                                                                                                                               |

## What goes wrong

After `fork` in a program with several threads, the child may only do very little before it runs the new program. In that
gap `portable-pty` reads `/dev/fd` into a list and closes what it finds. That has two faults:

- It allocates memory, which Rust's documentation says may not work there.
- It closes the pipe through which Rust reports that the program couldn't be started. The child then aborts, and the caller
  is told that all went well.

We first blamed the allocation. That is doubtful: musl lifted that restriction in 1.2.2, which our Rust has had for long.
The second fault may be what we saw.

## Example

Through `portable-pty`, start an executable script whose `#!` line names an interpreter that doesn't exist. `spawn_command`
returns success, and the child ends with `fatal runtime error`. Run with version 0.9.0 on Linux. A program that doesn't
exist at all is refused properly, by a check of the crate's own.

## Our workaround

The daemon opens terminals and starts shells itself, with nothing but raw system calls between `fork` and `exec`
(`crates/trcd/src/holder/pty.rs`, D-23). `spawns_safely_from_many_threads_at_once` guards it.

## References

- [The function](https://github.com/wezterm/wezterm/blob/d3ea91de7c80dbf1d4833c1e636ca4c9efe42630/pty/src/unix.rs#L153)
- [What Rust allows there](https://doc.rust-lang.org/std/os/unix/process/trait.CommandExt.html)
