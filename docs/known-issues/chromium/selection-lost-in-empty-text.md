# A selection that ends in an empty text node is no selection for assistive technology

| Field               | Value                                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `third_party/blink/renderer/modules/accessibility/ax_selection.cc`                                                |
| Affects             | Every platform; Chromium 156 (Electron 45.3.1). Measured on Linux; reported to us from macOS and Windows                    |
| Who is hurt         | Everyone who has selected text read aloud, in an editor that makes its own text nodes                                       |
| Upstream            | No report found, 2026-12-22. Firefox has a similar one: [bug 1973154](https://bugzilla.mozilla.org/show_bug.cgi?id=1973154) |
| Evidence            | Measured in bare Electron 45.3.1 on Linux; the cause is in the source. On macOS and Windows a user of our app described it  |
| Drop the workaround | It is no more than keeping a rule, so it can stay                                                                           |

## What goes wrong

An empty text node has no place in the accessibility tree. If the page's selection starts or ends in one, Chromium tells
assistive technology that nothing is selected, although the page shows a selection and can copy it. It neither moves that
end to the nearest place that exists, nor says that something is wrong.

A screen reader, macOS' Speak Selection or Narrator then finds no selection and reads something else. In our app that was
the text at the top of the screen.

## Example

<!-- prettier-ignore -->
```html
<div role="textbox" aria-multiline="true" contenteditable><div>one</div><div id="blank"></div><div>three</div></div>
```

Select from the start of "one" to somewhere in the blank row. The page's own selection was `"one\n"` every time. Measured:

| In the blank row                  | The selection ends        | Selected text for AT-SPI2 |
| --------------------------------- | ------------------------- | ------------------------- |
| Nothing                           | In the element, at 0      | "one"                     |
| An empty text node                | In the text node          | **None**                  |
| An empty text node, then a `<br>` | In the text node          | **None**                  |
| An empty text node, then a `<br>` | In the element, at 0 or 1 | "one"                     |
| A `<br>`                          | In the element, at 0      | "one"                     |

## Our workaround

The caret or the end of a selection is never put into an empty text node. In a blank row it goes to the start of the
row's element: `#domPoint` in `apps/desktop/src/renderer/terminal/ats-surface.ts`. `ats-surface.test.ts` and a test in
each platform's accessibility suite guard it. Every release up to 0.9.0 got this wrong for selections that a command makes,
and 0.9.0 also for those made with the pointer.

**For assistive technology:** if an app says nothing is selected, tell the user so. Reading from the top instead hides the
problem.

## References

- [Where Chromium gives up](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/third_party/blink/renderer/modules/accessibility/ax_selection.cc#245)
