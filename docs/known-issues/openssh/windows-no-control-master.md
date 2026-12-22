# One connection can't be shared by several ssh commands (Windows)

| Field               | Value                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | OpenSSH for Windows                                                                                    |
| Affects             | Windows, every version so far                                                                          |
| Who is hurt         | Programs that start many ssh commands to one host, and users who sign in with a hardware key each time |
| Upstream            | [Win32-OpenSSH#405](https://github.com/PowerShell/Win32-OpenSSH/issues/405), open since 2016           |
| Evidence            | The open report; our app has never tried it                                                            |
| Drop the workaround | We keep our design: it is simpler on every platform                                                    |

## What goes wrong

`ControlMaster` and `ControlPath` let later ssh commands use the connection of the first. OpenSSH for Windows doesn't support them. With them set, ssh fails with `muxclient socket(): Unknown error` by the open
report, so a program must do without, and each of its commands connects and signs in again.

## Example

```bat
ssh -o ControlMaster=auto -o "ControlPath=~/.ssh/%C" -o ControlPersist=60 example.org hostname
```

Run it twice. On macOS and Linux the second one doesn't sign in again. We haven't run it on Windows.

## Our workaround

The app needs no shared connection: one `ssh` per host runs `trcd bridge`, and every session goes through it as frames
(`apps/desktop/src/connection-host`).
