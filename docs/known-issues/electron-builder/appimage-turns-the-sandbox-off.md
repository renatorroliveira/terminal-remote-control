# An AppImage turns Chromium's sandbox off without asking

| Field               | Value                                                                                                                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-builder                                                                                                                                                                                   |
| Affects             | Linux where user namespaces are blocked, such as Ubuntu 24.04 and later, and with the default toolset every Linux; electron-builder 26.18.0 and 26.18.1                                            |
| Who is hurt         | Users, who lose a layer of protection and aren't told                                                                                                                                              |
| Upstream            | [electron-builder#9659](https://github.com/electron-userland/electron-builder/issues/9659), closed on 2026-08-07; the behaviour stays. A comment in the script calls it "an intentional fail-safe" |
| Evidence            | Our package checks                                                                                                                                                                                 |
| Drop the workaround | Once an app can refuse it. Ours would still refuse to run                                                                                                                                          |

## What goes wrong

The AppImage's launcher tests whether user namespaces work. If they don't, it starts the app with `--no-sandbox`. The app
then handles untrusted content without Chromium's main line of defence.

With the default toolset of version 26 it is worse: the desktop entry passes `--no-sandbox` on every system. We set toolset
1.0.3, which doesn't. Version 27, still in alpha, drops that default.

## Example

On Ubuntu 24.04 start an AppImage built by electron-builder and look at its command line:

```sh
ps -o args= -C app | head -n 1   # … --no-sandbox
```

## Our workaround

The packaged app refuses to run with that switch, and says why and what to install instead:
`apps/desktop/src/main/sandbox-guard.ts` (P-124, D-73). `sandbox-guard.test.ts` and `pnpm verify:artifact` guard it.

## References

- [The launcher's test](https://github.com/electron-userland/electron-builder/blob/electron-builder@26.18.0/packages/app-builder-lib/src/targets/appimage/appImageUtil.ts#L305)
- [AppImage's page about it](https://docs.appimage.org/user-guide/troubleshooting/electron-sandboxing.html)
