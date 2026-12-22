# NVDA can freeze on a very large editable element

| Field               | Value                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | NVDA                                                                                                                                       |
| Affects             | Windows; reported in December 2022, the version isn't recorded                                                                             |
| Who is hurt         | NVDA users in apps that put a whole document or terminal buffer in one editable element                                                    |
| Upstream            | No NVDA report found, 2026-12-22                                                                                                           |
| Evidence            | Reported by xterm.js's developers in [#4340](https://github.com/xtermjs/xterm.js/pull/4340). **We have not seen or measured it ourselves** |
| Drop the workaround | Paging also keeps the field fast for everyone, so it stays                                                                                 |

## What goes wrong

xterm.js tried an accessible view that put the terminal's buffer into one `contenteditable` element. Its author saw NVDA
"freeze for 15-60 seconds" when that element was created, and limited it to 100 lines.

## Example

A page that creates a `contenteditable` element with several thousand short lines and focuses it, with NVDA running. This is
derived from that report; we haven't run it.

## Our workaround

Review mode never holds the whole buffer. It loads 500 logical lines at a time and turns the page as the caret nears an edge:
`apps/desktop/src/renderer/terminal/review-field.ts` (D-07). `review-field.test.ts` guards it.

## References

- [xterm.js#4340](https://github.com/xtermjs/xterm.js/pull/4340), merged in 2023; the view later moved to VS Code
