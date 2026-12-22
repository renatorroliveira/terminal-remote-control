# Letters are cut off with fonts of a fractional width

| Field               | Value                                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js                                                                                                                                                                                  |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0                                                                                                                               |
| Who is hurt         | People who use such a font or zoom                                                                                                                                                        |
| Upstream            | [xterm.js#6264](https://github.com/xtermjs/xterm.js/issues/6264) and [#6015](https://github.com/xtermjs/xterm.js/issues/6015), both open; a maintainer calls it "by design" in the second |
| Evidence            | Our test                                                                                                                                                                                  |
| Drop the workaround | Once the cell is at least as wide as the letter                                                                                                                                           |

## What goes wrong

The width of a cell is the letter's width rounded down to whole pixels of the screen. If a letter is 8.4 pixels wide, its
cell is 8 and the right edge of wide letters is cut off.

## Example

Use a font whose letters aren't a whole number of pixels wide at the chosen size, and print `WWWW`.

## Our workaround

The app adds the missing part as letter spacing: `apps/desktop/src/renderer/terminal/grid-fit.ts`. `grid-fit.test.ts`
guards it.

## References

- [Where it is rounded](https://github.com/xtermjs/xterm.js/blob/6.0.0/addons/addon-webgl/src/WebglRenderer.ts#L566)
