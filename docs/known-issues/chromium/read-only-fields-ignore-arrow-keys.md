# Read-only text fields ignore the arrow keys and show no caret

| Field               | Value                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium: fixed                                                                       |
| Affects             | Every platform, before Chromium 157.0.8081.0                                          |
| Who is hurt         | Everyone who reads or selects in a read-only field with the keyboard                  |
| Upstream            | [crbug 40801366](https://issues.chromium.org/issues/40801366), fixed on 2026-09-30    |
| Evidence            | Reproduced in bare Electron 45.3.1                                                    |
| Drop the workaround | With Electron 46, which has Chromium 160 in its beta; no Electron release carries 157 |

## What goes wrong

In a `<textarea>` or `<input>` with `readonly`, the arrow keys do nothing and no caret is drawn. A keyboard user can focus
the field but can't move in it or select part of it. In our app that made review mode, whose purpose is reading with
the keyboard, usable only with a mouse or with a screen reader's own commands.

## Example

```html
<textarea id="t" readonly rows="4">
first
second
third</textarea>
```

Focus it with the caret at the start and press the Down arrow. Measured in Electron 45.3.1:

| Field           | `selectionStart` after Down |
| --------------- | --------------------------- |
| With `readonly` | 0: nothing happened         |
| Without         | 6: the start of line 2      |

## Our workaround

The field is editable to Chromium and read-only to everyone else: `aria-readonly="true"`, every `beforeinput` cancelled,
and text an input method wrote put back. See `keepReadOnly` in `apps/desktop/src/renderer/ui/read-only-text.ts` (P-139),
which review mode and the dialogs with copyable text use. `read-only-text.test.ts` and `terminal.spec.ts` guard it.

## References

- [The fix, CL 8227384](https://chromium-review.googlesource.com/c/chromium/src/+/8227384), which adds the feature
  `ReadOnlyTextControlSelection`: absent at 157.0.8080.0, present at 157.0.8081.0
