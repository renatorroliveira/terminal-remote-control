# An empty view over the page stops accessibility hit tests

| Field               | Value                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | Electron                                                                                                     |
| Affects             | Windows and Linux, Electron 30.0.0-beta.8 and later, 45.3.1 included; macOS has its own fix                  |
| Who is hurt         | NVDA's mouse tracking and Orca's mouse review; JAWS' mouse echo takes the same path, unchecked               |
| Upstream            | [electron#42945](https://github.com/electron/electron/issues/42945), open on 2026-12-22                      |
| Evidence            | Reproduced in bare Electron 45.3.1 on Linux; our probe on Windows                                            |
| Drop the workaround | Once a release has the fix, [electron#56093](https://github.com/electron/electron/pull/56093) or a successor |

## What goes wrong

Since Electron 30 a `BrowserWindow` puts its page beside the window's default content view, and that empty view lies on
top. MSAA's `AccessibleObjectFromPoint` and AT-SPI2's `GetAccessibleAtPoint` take the topmost view under the point, so they
stop at a nameless panel with no children. The screen reader says nothing about whatever is under the mouse.

UI Automation goes around the view, so Narrator, Windows Magnifier and every check made through UI Automation work. That
is why this is easy to miss.

## Example

Any Electron window shows it. With the text "hello world" at the top left of the page, asking the window what is at that
point through AT-SPI2 gave:

| Window                                       | Element at the point          |
| -------------------------------------------- | ----------------------------- |
| As Electron makes it                         | `panel`, no name, no children |
| After `window.contentView.setVisible(false)` | `static`, "hello world"       |

On Windows, NVDA with mouse tracking on reads nothing in such a window.

## Our workaround

One line per window: `window.contentView.setVisible(false)`, on Windows and Linux (`letPointerReachPage` in
`apps/desktop/src/main/pointer-hit-test.ts`). The hidden view held nothing. `terminal-windows.ax.test.ts` checks it through
MSAA and `terminal-linux.ax.test.ts` through AT-SPI2.

**For assistive technology:** start the hit test at the page's document element, not at the window. In the example that
found the text with the empty view still in place.

## References

- [electron#42945](https://github.com/electron/electron/issues/42945), the report, labelled as confirmed
- [electron#41256](https://github.com/electron/electron/pull/41256), the change that put the page under the view
- [electron#56093](https://github.com/electron/electron/pull/56093), open: lets hit tests through on Windows and Linux. It
  follows [#55334](https://github.com/electron/electron/pull/55334), open, and
  [#53460](https://github.com/electron/electron/pull/53460), closed unmerged on 2026-11-02
- NVDA tracks it as [#17190](https://github.com/nvaccess/nvda/issues/17190), open
- [Why macOS isn't affected](https://github.com/electron/electron/blob/v45.3.1/shell/browser/native_window_mac.mm#L342)
