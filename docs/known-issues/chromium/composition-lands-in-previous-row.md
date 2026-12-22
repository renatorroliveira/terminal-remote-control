# Text being composed lands in the row above, and can stay there

| Field               | Value                                                                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `third_party/blink/renderer/core/editing/ime/input_method_controller.cc`                                                              |
| Affects             | Every platform, in a `contenteditable` whose empty row holds no line break; Chromium 156 (Electron 45.3.1)                                      |
| Who is hurt         | People who type with an input method, dead keys or dictation, in editors that render one element per line                                       |
| Upstream            | [crbug 41466960](https://issues.chromium.org/issues/41466960), open since 2019, describes the first half. No report found for the leftover text |
| Evidence            | Measured in bare Electron 45.3.1 on Linux, with DevTools' input method emulation; no real input method                                          |
| Drop the workaround | The line break costs nothing, so it can stay                                                                                                    |

## What goes wrong

When the caret is in an empty row without a line break, Chromium puts the text being composed at the end of
the row above. If the user then gives the composition up, part of it can stay behind in that row.

A page that reads its own DOM to learn what was typed, as an editor must for corrections, finds text in the wrong place, or
text the user never confirmed.

## Example

<!-- prettier-ignore -->
```html
<div contenteditable style="white-space: pre"><div>x</div><div></div></div>
```

Put the caret in the second, empty row and compose `ni`. Measured:

| Step                 | The page's HTML             |
| -------------------- | --------------------------- |
| Before               | `<div>x</div><div></div>`   |
| While composing `ni` | `<div>xni</div><div></div>` |
| After giving it up   | `<div>xn</div><div></div>`  |

The last line should be the first one again. With a line break in the empty row, everything is right (measured the same way):

| Step                 | The page's HTML               |
| -------------------- | ----------------------------- |
| Before               | `<div>x</div><div><br></div>` |
| While composing `ni` | `<div>x</div><div>ni</div>`   |
| After giving it up   | `<div>x</div><div><br></div>` |

## Our workaround

**Put a `<br>` in every empty row the caret can be in.** Editors commonly do. The terminal's text surface does it in the
cursor's row and in blank rows between text (`apps/desktop/src/renderer/terminal/ats-surface.ts`); `ats-surface.test.ts`
guards it. The empty rows below the text have none, as selecting them would select line breaks. An empty row needs it anyway: without
one it has no height, so the pointer misses it.

Other rows can still change while text is composed, so the app doesn't trust the DOM alone. It sends what the input method
reports as committed, compares the whole surface before and after to understand corrections, refuses what it can't place,
and rebuilds the rows after every composition: `line-edits.ts` and `resetRows` in `ats-surface.ts`, both in
`apps/desktop/src/renderer/terminal` (P-140). `line-edits.test.ts` and `terminal.spec.ts` guard it.

## References

- [`InputMethodController::SetComposition`](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/third_party/blink/renderer/core/editing/ime/input_method_controller.cc#939), where it starts. We haven't traced the fault further
