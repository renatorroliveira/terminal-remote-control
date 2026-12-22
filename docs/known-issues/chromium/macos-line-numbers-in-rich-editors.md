# Line calls treat a rich text editor as one line (macOS)

| Field               | Value                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/accessibility/platform/browser_accessibility_cocoa.mm`                                              |
| Affects             | macOS; Chromium 156 (Electron 45.3.1)                                                                             |
| Who is hurt         | Assistive technology that asks for lines by number in a `contenteditable` editor                                  |
| Upstream            | [crbug 548552911](https://issues.chromium.org/issues/548552911), open, for `AXInsertionPointLineNumber`           |
| Evidence            | Our probe on macOS, in November 2026 (spike S2). Chromium 152 fixed two of these calls, but for plain text fields |
| Drop the workaround | Only our tests and probe avoid these calls                                                                        |

## What goes wrong

In a `contenteditable` surface made of one element per row, `AXLineForIndex`, `AXRangeForLine` and
`AXInsertionPointLineNumber` answered as if everything were one line, and `AXBoundsForRange` returned empty rectangles.

`AXHelp` was also missing for `aria-description` and `aria-describedby`. That one is intended: Chromium exposes
descriptions as `AXCustomContent`.

Our macOS tests also got no marker from `AXTextMarkerForPosition` for a point over text (seen on 2026-12-22, not looked
into). They then read the element there.

## Example

```html
<div role="textbox" aria-multiline="true" contenteditable>
    <div>first row</div>
    <div>second row</div>
</div>
```

Put the caret in the second row and read `AXInsertionPointLineNumber`. The right answer is 1; the open report describes
the same wrong value.

## Our workaround

The app needs none. Our probe and tests use text markers instead (`tools/ax-probe`, `terminal.ax.test.ts`).

**For assistive technology:** use `AXSelectedTextMarkerRange` with `AXBoundsForTextMarkerRange`, and read descriptions from
`AXCustomContent`.

## References

- [The fix for text fields](https://github.com/chromium/chromium/commit/36ac8f31796a392340f7914d1018c3a885fc183f), in Chromium 152
- [Descriptions as custom content](https://issues.chromium.org/issues/40871573), fixed
- Our measurements: [spike S2](../../spikes/S2.md)
