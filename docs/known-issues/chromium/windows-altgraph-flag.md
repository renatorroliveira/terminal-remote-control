# AltGr isn't always reported as AltGr (Windows)

| Field               | Value                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/events/keycodes/platform_key_map_win.cc`: fixed in 161                                                       |
| Affects             | Windows; Chromium 156 (Electron 45.3.1)                                                                                    |
| Who is hurt         | People who type characters with AltGr, for example `\` and `~` on a German keyboard, in apps that read key events          |
| Upstream            | [crbug 595225914](https://issues.chromium.org/issues/595225914), fixed on 2026-12-11. Very likely the same bug, not proven |
| Evidence            | Seen in our app on Windows                                                                                                 |
| Drop the workaround | With Electron 47, the first planned with Chromium 161 or later, once the German keys work without it                       |

## What goes wrong

For some AltGr combinations a key event says Control and Alt are down, and `getModifierState('AltGraph')` says false. A
terminal then can't tell `AltGr+ß` (which types `\`) from `Ctrl+Alt+ß`, and sends a control sequence instead of the
character. We saw it with AltGr+ß and AltGr++ on a German layout.

The upstream fix says why: the lookup didn't ignore unrelated flags such as Num Lock or key repeat.

## Example

On Windows with a German layout, log `event.key`, `event.ctrlKey`, `event.altKey` and
`event.getModifierState('AltGraph')` for AltGr+ß, once with Num Lock on and once with it off. If our bug is the upstream
one, it only fails with Num Lock on. Nobody has tried that yet.

## Our workaround

The app decides from the character and the key's code: `apps/desktop/src/renderer/terminal/key-encoder.ts` (P-92).
`key-encoder.test.ts` guards it.

## References

- [The fix](https://github.com/chromium/chromium/commit/f1f088ebe4b7c5de019f9840ad7f59805aa2b1ef), first in 161.0.8215.0
