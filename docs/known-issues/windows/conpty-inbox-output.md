# Windows' own pseudoconsole changes a program's output

| Field               | Value                                                                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Windows; the terminal team has fixed it in the version it ships separately                                                                                                   |
| Affects             | Windows 10 and 11; seen on build 26300                                                                                                                                       |
| Who is hurt         | Terminal apps that use the pseudoconsole built into Windows, and their users                                                                                                 |
| Upstream            | [terminal#1173](https://github.com/microsoft/terminal/issues/1173), done in version 1.22 of the separate one; Windows itself gets such changes only with a new major version |
| Evidence            | Our captures on Windows (spike S15), which weren't kept                                                                                                                      |
| Drop the workaround | Not soon: once every supported Windows has a pseudoconsole that passes output through                                                                                        |

## What goes wrong

A terminal app on Windows runs programs through ConPTY, the pseudoconsole. The one built into Windows doesn't pass a
program's output on. It draws it on a hidden screen and describes the result, so the app receives something else:

- Spaces often arrive as cursor movements (`ESC [ n C`).
- `cls` arrives as 24 erased rows and then a clear of the scrollback.
- Window titles and other OSC sequences end in BEL instead of ST.
- A progress bar becomes full-width runs of text that join rows.

In a rough first run our own announcements spoke a progress bar's repaints, and joined a command, its output and the next
prompt into one line.

## Example

In a pseudoconsole created with `CreatePseudoConsole` from kernel32, run `cmd /c "echo a     b"` and look at the bytes.
Compare them with the same program under Microsoft's `conpty.dll`. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

We ship Microsoft's redistributable, `Microsoft.Windows.Console.ConPTY`, beside the daemon, pinned by checksum, and use
the built-in one only if that fails to load: `crates/trcd/src/holder/conpty.rs` and `tools/fetch-conpty` (P-99, D-70).
`crates/trcd/tests/windows.rs` runs against the redistributable; only the unit tests in `conpty.rs` still use the built-in
one.

> [!WARNING]
> **Our pinned version, 1.25.261109001, lacks the security fixes of December 2026**
> ([terminal#21033](https://github.com/microsoft/terminal/pull/21033)). Don't move to 1.25.261218001: its
> `OpenConsole.exe` contains the instruction that crashes processors without AVX, for which the Terminal release with the
> same build number was withdrawn
> ([terminal#21082](https://github.com/microsoft/terminal/issues/21082)). The rebuilt 1.25.261221001 wasn't on NuGet on
> 2026-12-22.

A coming version clears the screen at the start again, as the built-in one does
([terminal#21026](https://github.com/microsoft/terminal/pull/21026)).

## References

- [The rewrite that passes output through](https://github.com/microsoft/terminal/pull/17510), 2024
- [Why it ships separately](https://github.com/microsoft/terminal/discussions/17608), from the terminal team
- Our measurements: [spike S15](../../spikes/S15.md)
