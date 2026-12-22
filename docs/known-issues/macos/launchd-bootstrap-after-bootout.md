# A LaunchAgent can't be loaded right after it was removed

| Field               | Value                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | macOS, launchd                                                                                                                                                                                               |
| Affects             | macOS; `bootout --wait` solves it from macOS 26                                                                                                                                                              |
| Who is hurt         | Installers and updaters that restart their agent                                                                                                                                                             |
| Upstream            | Nothing from Apple. The same in other projects: [home-manager#10177](https://github.com/nix-community/home-manager/issues/10177) and [sops-nix#997](https://github.com/Mic92/sops-nix/issues/997), both open |
| Evidence            | Seen in our tests on macOS                                                                                                                                                                                   |
| Drop the workaround | The retry of `bootstrap`: once macOS 26 is the oldest version we support, with `bootout --wait`. The retry of `kickstart` stays                                                                              |

## What goes wrong

`launchctl bootout` returns before the agent's process has ended. A `bootstrap` that follows at once fails with
"Input/output error" (5), while launchd's own log says "Operation already in progress" (37). The agent then isn't loaded at
all. We saw `kickstart` right after a crash fail in the same way.

## Example

```sh
launchctl bootout "gui/$(id -u)/com.example.agent"
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.example.agent.plist
# Bootstrap failed: 5: Input/output error
```

It depends on how long the agent takes to end. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

The daemon tries up to 10 times, 300 ms apart, and counts "spawn scheduled" as running:
`crates/trcd/src/launchd.rs`. Removing the daemon repeats `bootout` for up to 5 seconds
(`apps/desktop/resources/bin/bootstrap.sh`). `crates/trcd/tests/launchd.rs` tests it.

## References

- [A reference of launchctl's errors](https://thrysoee.dk/launchctl/), not by Apple
