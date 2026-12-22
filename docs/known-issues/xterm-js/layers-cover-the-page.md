# xterm.js's layers can cover the page's own elements

| Field               | Value                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js, `css/xterm.css`                                                                                         |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0                                                       |
| Who is hurt         | Apps that put something over a terminal                                                                           |
| Upstream            | No report found, 2026-12-22. Related and closed: [xterm.js#2275](https://github.com/xtermjs/xterm.js/issues/2275) |
| Evidence            | Our test                                                                                                          |
| Drop the workaround | Once `.xterm` has a stacking context of its own                                                                   |

## What goes wrong

xterm.js stacks its layers with `z-index` values up to 11, but doesn't keep them to itself. They compete with everything
around the terminal. In our app the layer for links covered the text surface and ended selections made with the mouse.

## Example

Place an element with `position: absolute; z-index: 1` over a terminal. Some of xterm.js's layers lie above it.

## Our workaround

One line of CSS on the element around the terminal, `isolation: isolate`:
`apps/desktop/src/renderer/terminal/terminal-view.module.css`. `terminal-view.test.ts` guards it.
