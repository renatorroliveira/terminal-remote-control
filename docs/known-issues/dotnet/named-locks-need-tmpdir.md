# .NET's named locks fail without TMPDIR (macOS)

| Field               | Value                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | .NET: fixed in 10.0.16                                                                                                                                                                                             |
| Affects             | macOS; .NET 10.0.13 to 10.0.15, so PowerShell 7.6.7 to 7.6.10                                                                                                                                                      |
| Who is hurt         | PowerShell users on macOS whose environment lacks `TMPDIR`                                                                                                                                                         |
| Upstream            | [runtime#136802](https://github.com/dotnet/runtime/issues/136802), closed on 2026-11-03; .NET 10 got the fix on 2026-11-16. It reports the same fault on Linux; that ours is the same is our reading of the source |
| Evidence            | Seen in our sessions on macOS                                                                                                                                                                                      |
| Drop the workaround | Never: other programs expect `TMPDIR` too                                                                                                                                                                          |

## What goes wrong

PSReadLine guards its history file with a named lock. In these versions .NET read a piece of memory it hadn't filled in when
`TMPDIR` was missing, and creating the lock failed. PSReadLine then reported an error.

Terminal.app always sets `TMPDIR`. A shell started by a background service often doesn't have it.

## Example

```sh
env -u TMPDIR pwsh -NoProfile -Command '[System.Threading.Mutex]::new($false, "Global\repro")'
```

Derived from the report. We haven't run it on a Mac; on Linux, with another build of .NET, it works.

## Our workaround

The daemon gives every session the user's temporary folder, asked from macOS with `confstr`:
`crates/trcd/src/holder/environment.rs`.

## References

- [The fix](https://github.com/dotnet/runtime/pull/136541), in 10.0.16 and PowerShell 7.6.11
- Still open and close by: [runtime#138589](https://github.com/dotnet/runtime/issues/138589), when `TMPDIR` is a symbolic link
