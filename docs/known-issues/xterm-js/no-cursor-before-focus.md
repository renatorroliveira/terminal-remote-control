# No cursor is drawn until xterm.js itself has had the focus

| Field               | Value                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix belongs in      | xterm.js: done in the beta of 6.1.0                                                                                                                                      |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0                                                                                                              |
| Who is hurt         | Apps that send keyboard input through an element of their own                                                                                                            |
| Upstream            | [xterm.js#5608](https://github.com/xtermjs/xterm.js/issues/5608), closed; [#5609](https://github.com/xtermjs/xterm.js/pull/5609) adds the option `showCursorImmediately` |
| Evidence            | Our test                                                                                                                                                                 |
| Drop the workaround | With the first stable release that has `showCursorImmediately`                                                                                                           |

## What goes wrong

xterm.js draws the cursor only after its hidden text field was focused once. In an app where another element takes all input,
as an accessible text surface does, that never happens and the cursor stays invisible.

## Example

Open a terminal, focus another element on the page and write to the terminal. There is no cursor.

## Our workaround

The app sets xterm.js's private `isCursorInitialized`: `apps/desktop/src/renderer/terminal/xterm-cursor.ts` (D-32).
`terminal-view.test.ts` guards it, as a private field can disappear in any version.
