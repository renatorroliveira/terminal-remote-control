# A released app can't refuse remote debugging

| Field               | Value                                                                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Electron                                                                                                                                                                                      |
| Affects             | Every platform; Electron 45.3.1                                                                                                                                                               |
| Who is hurt         | Users of apps that must not open a network port                                                                                                                                               |
| Upstream            | No open request found, 2026-12-22. [fuses#2](https://github.com/electron/fuses/issues/2) asked for one; it was closed on 2026-06-27 in a clean-up that sends such requests to Electron itself |
| Evidence            | Our app; Electron's source                                                                                                                                                                    |
| Drop the workaround | Once a fuse or a supported option covers Chromium's debugging switches                                                                                                                        |

## What goes wrong

Anyone who can start an app can add `--remote-debugging-port`, and Chromium then opens a port that controls the app
completely. Electron's fuses turn off Node's debugging switches, not Chromium's.

## Example

```sh
some-electron-app --remote-debugging-port=9222
curl http://127.0.0.1:9222/json   # lists the app's pages
```

## Our workaround

Release builds remove `remote-debugging-port`, `remote-debugging-pipe` and `remote-allow-origins` from the command line
before Chromium reads them (`apps/desktop/src/main/debugging-guard.ts`, SEC-01). That depends on the order in which
Electron starts, so it must be checked again at every upgrade. `debugging-guard.test.ts` and `pnpm verify:artifact` do.

## References

- [Where Electron starts the debugging server](https://github.com/electron/electron/blob/v45.3.1/shell/browser/electron_browser_main_parts.cc#L631)
- Related: [electron#49855](https://github.com/electron/electron/issues/49855), open, for Node's switches only
