# Screen reader mode doesn't give the system real text

| Field               | Value                                                                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js                                                                                                                                                                                                                                                                                    |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0                                                                                                                                                                                                                                 |
| Who is hurt         | Screen reader, magnifier and braille users of apps that rely on it                                                                                                                                                                                                                          |
| Upstream            | Partly reported: [xterm.js#5382](https://github.com/xtermjs/xterm.js/issues/5382), open (read twice). We found none about the selection or the limit of 20 rows. The open [#6199](https://github.com/xtermjs/xterm.js/pull/6199) is about the opposite: output that never reaches the limit |
| Evidence            | The source and our spikes of November 2026                                                                                                                                                                                                                                                  |
| Drop the workaround | We replaced it; see below                                                                                                                                                                                                                                                                   |

## What goes wrong

- Text selected in the terminal isn't selected for the system, so a screen reader or a read-aloud tool doesn't see it. The
  other direction works.
- New output goes through a live region that stops after 20 rows and says that there is too much.
- Some content is read twice.
- Rows are exposed as a list.

## Example

```js
const terminal = new Terminal({ screenReaderMode: true });
terminal.write('one\r\ntwo');
terminal.select(0, 0, 3); // no screen reader is told
```

## Our workaround

xterm.js draws, with `screenReaderMode` off. Text, selection and caret come from an element of our own beside it, the
Accessible Text Surface: `apps/desktop/src/renderer/terminal/ats-surface.ts` (`docs/TECH_STACK.md`, section 4.3).

## References

- [The limit of 20 rows](https://github.com/xtermjs/xterm.js/blob/6.0.0/src/browser/AccessibilityManager.ts#L15)
