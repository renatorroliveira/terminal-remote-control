# A hidden ssh waits forever for a passphrase (Windows)

| Field               | Value                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | OpenSSH for Windows, `contrib/win32/win32compat/misc.c`                                                                  |
| Affects             | Windows; OpenSSH 9.5p2                                                                                                   |
| Who is hurt         | Apps that run ssh in the background, and their users, who see nothing happen                                             |
| Upstream            | No report found there, 2026-12-22. TortoiseGit met it: [#3996](https://gitlab.com/tortoisegit/tortoisegit/-/issues/3996) |
| Evidence            | Seen on Windows; the cause is in the source                                                                              |
| Drop the workaround | We keep it: the app never asks for a passphrase                                                                          |

## What goes wrong

ssh asks for a key's passphrase on its console. Started hidden, it still has a console, only an invisible one, and it waits
there for a key press that can't come. On macOS and Linux ssh fails at once when it has no terminal.

## Example

From a program without a console, start `ssh host` with `CREATE_NO_WINDOW` and a key that has a passphrase and isn't in the
agent. The process never ends. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

Every ssh the app starts has `BatchMode=yes`, so it fails instead of asking
(`apps/desktop/src/connection-host/ssh/arguments.ts`). `arguments.test.ts` guards it. The app also sets `SSH_ASKPASS_REQUIRE=force`, with
a helper that refuses every request for a secret.

## References

- [Where ssh reads the invisible console](https://github.com/PowerShell/openssh-portable/blob/588d479731d60973ff1a5a4e6b2b18b55667c188/contrib/win32/win32compat/misc.c#L1203)
- Our measurements: [spike S9](../../spikes/S9.md)
