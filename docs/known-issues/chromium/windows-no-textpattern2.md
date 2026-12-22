# UI Automation has no caret range (Windows)

| Field               | Value                                                           |
| ------------------- | --------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/accessibility/platform/ax_platform_node_win.cc`   |
| Affects             | Windows; Chromium 156 (Electron 45.3.1)                         |
| Who is hurt         | UI Automation clients that call `TextPattern2.GetCaretRange`    |
| Upstream            | We found no report, but didn't search for this one specifically |
| Evidence            | Our probe on Windows; the source lists it as not implemented    |
| Drop the workaround | Only our tests and probe work around it                         |

## What goes wrong

Chromium offers `TextPattern` but not `TextPattern2`, so there is no `GetCaretRange`. A client that relies on it finds no caret.

## Example

Focus any text field in an Electron app and ask it for `UIA_TextPattern2Id` (10024). `GetCurrentPattern` returns nothing.
`UIA_TextPatternId` (10014) works.

## Our workaround

None is needed in the app. Our probe reads the caret from `TextPattern.GetSelection`: a caret is an empty range, for which
Chromium returns a rectangle 1 pixel wide (`tools/uia-probe`, `terminal-windows.ax.test.ts`).

## References

- ["Not currently implemented"](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_win.cc#8842)
- Our measurements: [spike S9](../../spikes/S9.md)
