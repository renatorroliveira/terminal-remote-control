# IAccessible2 finds no text under the pointer in a text field (Windows)

| Field               | Value                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/accessibility/platform/ax_platform_node_win.cc`                                                                     |
| Affects             | Windows; Chromium 156 (Electron 45.3.1), and `main` on 2026-12-22                                                                 |
| Who is hurt         | NVDA's mouse tracking and JAWS' mouse echo over any `<input>` or `<textarea>`                                                     |
| Upstream            | [crbug 352528961](https://issues.chromium.org/issues/352528961), open since July 2024. It describes what NVDA does, not the cause |
| Evidence            | Our probe on Windows; the cause is in Chromium's source. JAWS itself is unchecked                                                 |
| Drop the workaround | Once Chromium answers for text fields                                                                                             |

## What goes wrong

A screen reader that reads under the mouse calls `IAccessibleText::offsetAtPoint`. In a text field Chromium always answers
`S_FALSE` with -1. The function gives up unless the element under the point is a text node, and Chromium hides the text
nodes of `<input>` and `<textarea>` from its accessibility tree.

UI Automation clients aren't affected: `RangeFromPoint` takes another path and works in fields.

## Example

```html
<textarea rows="4">
first line
second line</textarea>
<p>first line</p>
```

With the pointer over the text of each, `offsetAtPoint(x, y, IA2_COORDTYPE_SCREEN_RELATIVE)` finds the character in the
paragraph and nothing in the field. NVDA with mouse tracking on should read the paragraph and stay silent over the field.
The open report uses a page like this one.

## Our workaround

While the pointer rests on review mode's field with no button down, the row under it is laid over the field as text of the
page's own, unseen (`opacity: 0`). A press on it places the caret and selects as one in the field would. See
`apps/desktop/src/renderer/terminal/line-under-pointer.ts` (P-146). `line-under-pointer.test.ts` and
`terminal-windows.ax.test.ts` guard it.

**For assistive technology:** use UI Automation's `RangeFromPoint`, or compare the point with `characterExtents` of each
character.

## References

- [`get_offsetAtPoint` stops when the element isn't text](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_win.cc#4675)
- Nearby, about labels and mouse routing: [crbug 380416882](https://issues.chromium.org/issues/380416882), open
- NVDA: [#19276](https://github.com/nvaccess/nvda/issues/19276), native mouse tracking through UI Automation, open
