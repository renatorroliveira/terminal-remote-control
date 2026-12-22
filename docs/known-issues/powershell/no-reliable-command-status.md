# PowerShell can't say reliably how the last command ended

| Field               | Value                                                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | PowerShell                                                                                                                                                                                                                                                   |
| Affects             | Every platform, every version                                                                                                                                                                                                                                |
| Who is hurt         | Shell integration, and people who rely on hearing that a command failed                                                                                                                                                                                      |
| Upstream            | No report of the gap itself found, 2026-12-22. Nearest, both open: [#27750](https://github.com/PowerShell/PowerShell/issues/27750), a stale `$LASTEXITCODE`, and [#14484](https://github.com/PowerShell/PowerShell/issues/14484), a hook before each command |
| Evidence            | Our tests on Windows and Linux                                                                                                                                                                                                                               |
| Drop the workaround | Once PowerShell tells the prompt how each command ended                                                                                                                                                                                                      |

## What goes wrong

A prompt function has two values to go by, and neither is enough:

- `$?` is about the very last statement, and any statement in a hook changes it.
- `$LASTEXITCODE` is only set by programs. After a failing cmdlet it still has the number of the program before it.

## Example

```powershell
cmd /c exit 3        # $? False, $LASTEXITCODE 3
Get-Item missing     # $? False, $LASTEXITCODE still 3
```

## Our workaround

`trc.ps1` reads `$?` first, compares PowerShell's latest error with the one before, and works out whether a program or a
cmdlet failed (`crates/trcd/shell-integration/powershell/trc.ps1`, P-117). Some cases stay wrong: for example, a program that exits with the
same code as the one before, after a cmdlet's error on the same command line, reads as 1.

## References

- [`$?` and `$LASTEXITCODE`](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_automatic_variables), as documented

- [How Windows Terminal's guide solves it](https://github.com/MicrosoftDocs/terminal/blob/17e452f7794ed4af8ab6b488689968672afc4e23/TerminalDocs/tutorials/shell-integration.md), perhaps more simply than we do
