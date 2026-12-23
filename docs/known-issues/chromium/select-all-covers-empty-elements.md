# Select All covers the empty elements after the text for assistive technology

| Field               | Value                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium; we haven't found the place in its source                                     |
| Affects             | Every platform; Chromium 156 (Electron 45.3.1)                                         |
| Who is hurt         | Anyone who has a selection read aloud, in an editor with empty elements after its text |
| Upstream            | No report found, 2026-12-22                                                            |
| Evidence            | Measured in bare Electron 45.3.1 on Linux, and in our app on macOS and Windows         |
| Drop the workaround | Once the selection that assistive technology gets ends where the page's own does       |

## What goes wrong

After Select All the page's own selection ends at the last text. Assistive technology is told that it also covers every
element after that, although there is nothing in them. On macOS and in UI Automation each one adds a U+FFFC, which stands
for an object without text, to the selected text. In our terminal that was 23 of them on macOS and 24 on Windows.

A selection that a script or the pointer makes over the same text ends where it should.

## Example

<!-- prettier-ignore -->
```html
<style>#editor, #editor div { position: absolute; left: 0; right: 0 }</style>
<div id="editor" role="textbox" aria-multiline="true" contenteditable style="top: 0; bottom: 0"
  ><div style="top: 0">one</div><div style="top: 20px">two</div
  ><div style="top: 40px"></div><div style="top: 60px"></div><div style="top: 80px"></div></div>
```

Focus the editor and choose Select All. Measured, with an empty text node in each empty row:

| Empty rows                | The page's selection ends | AT-SPI2 says it covers  |
| ------------------------- | ------------------------- | ----------------------- |
| As above                  | After "two"               | 5 of 5 rows             |
| With `aria-hidden="true"` | After "two"               | 2 rows, "one" and "two" |

## Our workaround

The rows below a terminal's last text are hidden from assistive technology with `aria-hidden`, except the cursor's:
`hideFromAssistiveTechnology` in `apps/desktop/src/renderer/terminal/ats-surface.ts`. `ats-surface.test.ts` and a
test in the macOS and Windows accessibility suites guard it. Release 0.9.0 lacks it.

**For assistive technology:** drop a U+FFFC that stands for an element without a name or text.

## References

- [How UI Automation gets the selected text](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_textrangeprovider_win.cc#1319)
