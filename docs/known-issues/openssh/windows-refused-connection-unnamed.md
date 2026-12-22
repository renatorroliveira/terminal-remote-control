# A refused connection is reported late and without the host (Windows)

| Field               | Value                                                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | OpenSSH for Windows, `contrib/win32/win32compat/socketio.c`                                                                                                                              |
| Affects             | Windows; OpenSSH 9.5p2 and 10.0p2                                                                                                                                                        |
| Who is hurt         | Everyone whose connection is refused; also hosts with several addresses, as ssh doesn't try the next one                                                                                 |
| Upstream            | [Win32-OpenSSH#2441](https://github.com/PowerShell/Win32-OpenSSH/issues/2441), open; a fix, [openssh-portable#860](https://github.com/PowerShell/openssh-portable/pull/860), is open too |
| Evidence            | Seen on Windows                                                                                                                                                                          |
| Drop the workaround | Once the ssh that Windows ships has the fix                                                                                                                                              |

## What goes wrong

When a computer refuses the connection, ssh should say `connect to host example.org port 22: Connection refused`. On Windows
it doesn't notice, goes on, and fails at the next step with:

```text
banner exchange: Connection to UNKNOWN port -1: Connection refused
```

That line has no host in it, and it only appears with `LogLevel INFO` or higher. With `LogLevel=ERROR` ssh says nothing.

## Example

```bat
ssh -o LogLevel=ERROR -p 1 127.0.0.1
ssh -o LogLevel=INFO -p 1 127.0.0.1
```

The first prints nothing, the second the line above. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

On Windows the app runs ssh with `LogLevel=INFO` and knows that line (`arguments.ts` and `classify.ts` in
`apps/desktop/src/connection-host/ssh`). `classify.test.ts` guards it.

## References

- [Where the failure gets lost](https://github.com/PowerShell/openssh-portable/blob/588d479731d60973ff1a5a4e6b2b18b55667c188/contrib/win32/win32compat/socketio.c#L272)
