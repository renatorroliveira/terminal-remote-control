# The first hit test can answer for what was there before

| Field               | Value                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/accessibility/platform/browser_accessibility_manager.cc`                                  |
| Affects             | Every platform; Chromium 156 (Electron 45.3.1)                                                          |
| Who is hurt         | Anyone who reads under the mouse, right after the page changed or scrolled                              |
| Upstream            | [crbug 41477531](https://issues.chromium.org/issues/41477531), open since 2019, last changed 2026-11-06 |
| Evidence            | Our tests on Linux and Windows; the source says so itself                                               |
| Drop the workaround | Once Chromium offers an asynchronous hit test. Only our tests work around it                            |

## What goes wrong

`AccessibleObjectFromPoint` returns the wrong element the first time and the right one the second. Chromium can't wait for
the page to answer, so it starts an asynchronous question and answers at once: with the last real result if the point lies
inside that, otherwise with a guess from bounding boxes. The real result "will be used for the next call".

## Example

1. Show a page, then replace its content with other elements in the same place.
2. Ask twice what is at one point: `AccessibleObjectFromPoint(point, …)`.

The first answer can still describe the old content. Overlapping elements and scrolled areas give the same effect.

On GNOME we saw it right after a window stopped filling the screen: asked at once, a point on the first row of text gave the
second row, which had been there before. Asked again, it gave the first.

## Our workaround

The app does nothing. Its accessibility tests ask until the answer settles where something has just changed
(`terminal-linux.ax.test.ts`, `terminal-windows.ax.test.ts`).

**For assistive technology:** ask twice, a moment apart, and use the second answer.

## References

- [`CachingAsyncHitTest`](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/browser_accessibility_manager.cc#2033), with the explanation in its comments
