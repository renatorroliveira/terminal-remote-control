# The Mac app always claims to need insecure connections

| Field               | Value                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-builder: fixed in 26.18.1                                                                               |
| Affects             | macOS; electron-builder 26.18.0                                                                                  |
| Who is hurt         | Nobody directly: Chromium ignores the setting. It looks bad in a review                                          |
| Upstream            | [electron-builder#10353](https://github.com/electron-userland/electron-builder/pull/10353), merged on 2026-10-21 |
| Evidence            | Our packages                                                                                                     |
| Drop the workaround | With 26.18.1, by setting it to `false`. There is no workaround today                                             |

## What goes wrong

electron-builder writes `NSAllowsArbitraryLoads` into `Info.plist` even if the project's own settings say `false`. The key
tells macOS that the app wants to load content without encryption.

## Example

```sh
plutil -extract NSAppTransportSecurity xml1 -o - App.app/Contents/Info.plist
```

## Our workaround

None; accepted (`docs/TECH_STACK.md`, section 4.5).
