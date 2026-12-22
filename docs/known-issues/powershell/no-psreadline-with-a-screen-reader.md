# PowerShell drops PSReadLine while a screen reader runs

| Field               | Value                                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | PowerShell: removed in 7.6. Windows PowerShell 5.1 won't change                                                                                  |
| Affects             | Windows; PowerShell 7.5 and earlier, Windows PowerShell 5.1                                                                                      |
| Who is hurt         | NVDA and JAWS users, who lose line editing and everything built on it                                                                            |
| Upstream            | [PowerShell#26118](https://github.com/PowerShell/PowerShell/pull/26118), "Remove `IsScreenReaderActive()` check", merged on 2025-09-30, in 7.6.0 |
| Evidence            | Seen in 5.1 and in CI                                                                                                                            |
| Drop the workaround | Not while PowerShell can start without PSReadLine: the same hook serves PowerShell 7 under the Restricted and AllSigned policies                 |

## What goes wrong

PSReadLine gives PowerShell its line editing, history search and key handlers. When Windows says that a screen reader is
running, PowerShell doesn't load it. It was a deliberate choice of 2019, from when PSReadLine worked badly with NVDA.

Shell integration that hooks PSReadLine's Enter key then never learns that a command started. So the announcement that a
command finished or failed was missing for exactly the people who need it.

Windows' flag is `SPI_GETSCREENREADER`, which Narrator doesn't set, so Narrator users aren't affected.

## Example

With NVDA running, in Windows PowerShell 5.1:

```powershell
Get-Module PSReadLine   # prints nothing
```

## Our workaround

Our script also marks a command's start when PowerShell looks up the first command of a line
(`PreCommandLookupAction`), and hooks it again at every prompt: `crates/trcd/shell-integration/powershell/trc.ps1`
(P-102). Three tests in `crates/trcd/tests/windows.rs` cover it with and without PSReadLine. The same path also covers a
PowerShell that couldn't load the module because of its execution policy.

## References

- [PSReadLine's own screen reader support](https://github.com/PowerShell/PSReadLine/pull/4854), the reason the check could go
- [Where the check came from](https://github.com/PowerShell/PowerShell/pull/10385), 2019
