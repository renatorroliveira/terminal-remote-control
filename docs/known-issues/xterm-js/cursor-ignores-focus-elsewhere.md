# The cursor is drawn as unfocused while another element takes the input

| Field               | Value                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js                                                                                                                                                            |
| Affects             | Every platform; xterm.js 6.0.0, with the DOM and the WebGL renderer                                                                                                 |
| Who is hurt         | Apps that send keyboard input through an element of their own; their users' cursor shape, width and blinking settings, and the shape a program asks for, do nothing |
| Upstream            | No report found on 2026-12-23                                                                                                                                       |
| Evidence            | Our test, and [the source](https://github.com/xtermjs/xterm.js/blob/6.0.0/src/browser/services/CoreBrowserService.ts)                                               |
| Drop the workaround | When xterm.js lets the page say that the terminal has the focus                                                                                                     |

## What goes wrong

xterm.js has the focus only while its own hidden text field has it. In an app where another element takes all input, as an
accessible text surface does, it draws the cursor for a terminal without focus the whole time: always
`cursorInactiveStyle`, never `cursorStyle`, a program's shape (DECSCUSR) or a blinking cursor.

## Example

Open a terminal with `cursorStyle: 'bar'`, focus another element on the page and write `ESC [ 4 SP q`. The cursor stays the
outline of `cursorInactiveStyle`; neither a bar nor an underline shows.

## Our workaround

The app works out which cursor to draw, blinking included, and gives it to xterm.js as `cursorInactiveStyle`:
`apps/desktop/src/renderer/terminal/surface-cursor.ts`. `terminal-cursor.test.ts` guards it by the pixels drawn.

[No cursor is drawn until xterm.js itself has had the focus](no-cursor-before-focus.md) has the same cause.
