# Two of iTerm2's sequences are ignored

| Field               | Value                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Ghostty, libghostty-vt                                                                                                     |
| Affects             | Every platform; libghostty-vt 1.0.1 and 1.1.0                                                                              |
| Who is hurt         | People whose shells use iTerm2's integration                                                                               |
| Upstream            | No request found, 2026-12-22. `CurrentDir` was added in [ghostty#10417](https://github.com/ghostty-org/ghostty/pull/10417) |
| Evidence            | Our tests; the source logs them as not implemented                                                                         |
| Drop the workaround | Once the library reports the host and the mark                                                                             |

## What goes wrong

iTerm2's shell scripts send `OSC 1337` with `RemoteHost`, `CurrentDir` or `SetMark`. The library handles `CurrentDir`, without
the host it belongs to, and drops the other two. An app then can't know that a folder is on another computer.

## Example

```sh
printf '\033]1337;RemoteHost=user@example.org\007'
```

## Our workaround

The daemon looks for the three itself: `crates/trc-vt/src/iterm.rs` (P-69), tested there.

## References

- [Where they are dropped](https://github.com/ghostty-org/ghostty/blob/vt-1.1.0/src/terminal/osc/parsers/iterm2.zig#L193)
