# Dim text misses the minimum contrast

| Field               | Value                                                                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js                                                                                                                                                  |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0                                                                                               |
| Who is hurt         | People with low vision, wherever a program prints dim text                                                                                                |
| Upstream            | [xterm.js#6225](https://github.com/xtermjs/xterm.js/issues/6225), open; the behaviour was [chosen in 2023](https://github.com/xtermjs/xterm.js/pull/4672) |
| Evidence            | Measured in bare Electron 45.3.1 with both renderers                                                                                                      |
| Drop the workaround | **Our patch solves only half of it.** Drop it once the color that is really drawn keeps the ratio                                                         |

## What goes wrong

`minimumContrastRatio` promises readable text on any color. For text a program marks as dim (SGR 2) xterm.js breaks that
promise twice:

1. It divides the ratio by two.
2. It then draws the text half transparent, after the check.

## Example

```js
const terminal = new Terminal({ minimumContrastRatio: 4.5 });
terminal.write('\x1b[2mdim text\x1b[0m');
```

The contrast of what is drawn, on black:

| Color     | Normal text | Dim text |
| --------- | ----------- | -------- |
| `#d2d2d2` | 13.89:1     | 3.83:1   |
| `#ff6161` | 7.13:1      | 2.40:1   |
| `#767676` | 4.62:1      | 1.87:1   |

These are the values with our patch as well, because a color that passes the check is left alone and then drawn at half
strength. Without the patch a darker color fares worse: `#555555` is drawn at 1.47:1.

## Our workaround

**Not solved.** Patches to xterm.js and its WebGL addon remove the first step, not the second (`patches/`, D-39). A color that
fails the check is adjusted and drawn at full strength, but one that passes is halved. In the app's default theme that is
every color except black: dim, they are drawn between 2.3:1 and 3.8:1, where WCAG and our own requirements ask for 4.5:1.
Other colors a program picks can fall to about 1.8:1. `tools/xterm-patches/dim-contrast.test.ts` checks only that the division is gone, not what is drawn.

## References

- [The division](https://github.com/xtermjs/xterm.js/blob/6.0.0/addons/addon-webgl/src/TextureAtlas.ts#L409) and
  [the transparency](https://github.com/xtermjs/xterm.js/blob/6.0.0/addons/addon-webgl/src/TextureAtlas.ts#L351)
