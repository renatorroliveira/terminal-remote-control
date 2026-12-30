# A canvas font that starts with a space is ignored

| Field               | Value                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium: fixed, and in Electron since 45.3.2                                                              |
| Affects             | Every platform; Electron 45.2.3 to 45.3.1, and versions 43 and 44 of the same weeks                        |
| Who is hurt         | Everyone, in apps that build font strings carelessly: text is drawn in a tiny default font                 |
| Upstream            | [electron#55616](https://github.com/electron/electron/issues/55616), fixed in Electron 45.3.2 (2026-11-13) |
| Evidence            | Measured in bare Electron 45.3.1                                                                           |
| Drop the workaround | With Electron 45.3.2 or later, whatever xterm.js does                                                      |

## What goes wrong

Setting `ctx.font` to a string with a leading space does nothing: the canvas keeps its default, 10px sans-serif. xterm.js
builds its font as style, weight, size, and leaves the style empty for upright text, so its string starts with a space.
Every glyph in the terminal was tiny and in the wrong font.

This was a mistake in Chromium that lived for a few days in October 2026. Electron took over the change that caused it, but
not the one that repaired it, until 45.3.2.

## Example

```js
const ctx = document.createElement('canvas').getContext('2d');
ctx.font = ' 400 14px serif'; // with a leading space
```

| Assigned                  | `ctx.font` afterwards |
| ------------------------- | --------------------- |
| `' 400 14px serif'`       | `10px sans-serif`     |
| `'400 14px serif'`        | `14px serif`          |
| `'normal 400 14px serif'` | `14px serif`          |

## Our workaround

A patch to xterm.js's WebGL addon writes `normal` instead of nothing: `patches/@xterm__addon-webgl@0.19.0.patch` (D-26).
`terminal.spec.ts` checks the font that is really drawn. We use Electron 45.8.2 since 2026-12-30, so the patch is no longer
needed; it stays until the addon is next updated, as it does no harm.

## References

- xterm.js: [#6297](https://github.com/xtermjs/xterm.js/issues/6297) and its fix [#6312](https://github.com/xtermjs/xterm.js/pull/6312), both open
- [The report in Chromium](https://issues.chromium.org/issues/572988452), fixed
- [The fix in Electron](https://github.com/electron/electron/pull/55737)
- [The same bug in VS Code](https://github.com/microsoft/vscode/issues/348261)
