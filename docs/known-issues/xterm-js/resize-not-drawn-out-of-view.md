# A resize is drawn late while the terminal is out of view

| Field               | Value                                                       |
| ------------------- | ----------------------------------------------------------- |
| Fix belongs in      | xterm.js                                                    |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0 |
| Who is hurt         | Apps that measure a cell from what is drawn                 |
| Upstream            | We haven't searched for a report                            |
| Evidence            | Our test                                                    |
| Drop the workaround | Once a resize updates the measurements at once              |

## What goes wrong

While the terminal is out of view xterm.js puts a resize off until the browser is idle. For a while the drawn screen has the
old size and the grid the new one. An app that divides one by the other gets a cell that is too small and fits more columns.
Ours, which fits again after each resize, went on like that without end.

## Example

Move a terminal's element off the screen, call `terminal.resize`, and divide the width of `.xterm-screen` by
`terminal.cols`, at once and again a second later. The first answer uses the old width, the second is right (measured with
both renderers). With `display: none` there is no width at all.

## Our workaround

The app keeps the last cell it measured until the new size is drawn:
`apps/desktop/src/renderer/terminal/terminal-geometry.ts`. `terminal-geometry.test.ts` guards it.
