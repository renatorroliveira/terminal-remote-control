# A fully transparent window draws about once a second (X11)

| Field               | Value                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium or Electron; the cause is unknown                                                                        |
| Affects             | Linux on X11; Chromium 156 (Electron 45.3.1)                                                                      |
| Who is hurt         | Automated tests that hide their windows by making them transparent                                                |
| Upstream            | No report found, 2026-12-22                                                                                       |
| Evidence            | Measured in bare Electron 45.3.1 on Xvfb, a plain X server, so Xwayland's own once-a-second timer isn't the cause |
| Drop the workaround | Tests only. Once a window at opacity 0 keeps its frame rate                                                       |

## What goes wrong

`window.setOpacity(0)` makes a window invisible but still "visible" to the page. After a second or two
`requestAnimationFrame` fires only about once a second. Tests that wait for frames become slow, and measurements of drawing
are worthless.

## Example

Count `requestAnimationFrame` calls over 4 seconds at each opacity. Measured, in this order:

| Opacity      | Frames per second |
| ------------ | ----------------- |
| 1            | 60.5              |
| 0.01         | 60.5              |
| 0, first 4 s | 23.3              |
| 0, next 4 s  | 1.3               |
| 0, next 4 s  | 1.3               |

Covering the window with another one, or letting clicks through, doesn't slow it down.

## Our workaround

On Linux the tests run in a private X display, where nobody sees the windows, so they open opaque:
`apps/desktop/test/e2e/support/launch.ts` and `tools/private-desktop` (D-27, P-132).

## References

- What it isn't: [Xwayland's timer for hidden windows](https://gitlab.gnome.org/GNOME/mutter/-/work_items/1636)
