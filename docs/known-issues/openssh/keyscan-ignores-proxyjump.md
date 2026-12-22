# `ssh-keyscan` can't reach a host behind a jump host

| Field               | Value                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | OpenSSH, `ssh-keyscan.c`                                                                                                                                                                                                                                                                                                |
| Affects             | Every platform                                                                                                                                                                                                                                                                                                          |
| Who is hurt         | Programs that show a host's key before the first connection                                                                                                                                                                                                                                                             |
| Upstream            | [Bug 3163](https://lists.mindrot.org/pipermail/openssh-bugs/2020-May/021518.html), filed in May 2020. We couldn't see its state, as the tracker asks for a login. A maintainer [explained in 2023](https://lists.mindrot.org/pipermail/openssh-unix-dev/2023-March/040605.html) that the tool is kept simple on purpose |
| Evidence            | Its manual has no option for it                                                                                                                                                                                                                                                                                         |
| Drop the workaround | We keep our way: it also shows the key that is really used                                                                                                                                                                                                                                                              |

## What goes wrong

`ssh-keyscan` connects by itself and reads no ssh configuration, so `ProxyJump` and `ProxyCommand` don't apply. A host that
can only be reached through another one can't be asked for its key.

## Example

```sh
ssh -J jump.example.org inner.example.org   # works
ssh-keyscan inner.example.org               # finds nothing
```

## Our workaround

The app doesn't use it. ssh itself hands over the key it was shown, through `KnownHostsCommand`:
`apps/desktop/src/connection-host/ssh/arguments.ts`. `arguments.test.ts` guards it.
