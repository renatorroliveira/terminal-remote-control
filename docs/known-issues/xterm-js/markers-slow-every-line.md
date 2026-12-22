# Every marker makes every new line slower

| Field               | Value                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js, `src/common/buffer/Buffer.ts`                                                        |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0, and its main branch on 2026-12-22 |
| Who is hurt         | Apps that mark many places in the history, such as each command                                |
| Upstream            | No report found, 2026-12-22                                                                    |
| Evidence            | Our measurement in epic E5                                                                     |
| Drop the workaround | Once the cost no longer grows with the number of markers                                       |

## What goes wrong

Each marker listens to every change of the buffer. Once the history is full, every new line calls all of them. With 1,000
marked commands, 100,000 lines took 341 ms to process instead of 213 ms.

## Example

```js
const terminal = new Terminal({ scrollback: 30_000 }); // open it first
terminal.write('line\r\n'.repeat(31_000), () => {
    for (let i = 0; i < 1000; i += 1) terminal.registerMarker(-i * 20); // spread over the full history
    console.time('lines');
    terminal.write('line\r\n'.repeat(10_000), () => console.timeEnd('lines'));
});
```

Measured: about 60 ms, against 5 ms without markers. The history must be full, and the markers must lie apart: those on one
row disappear together with it.

## Our workaround

The app keeps marks for the last 300 commands: `apps/desktop/src/renderer/terminal/command-marks.ts` (P-82).
`command-marks.test.ts` guards it.

## References

- [Where each marker subscribes](https://github.com/xtermjs/xterm.js/blob/6.0.0/src/common/buffer/Buffer.ts#L630)
- Our measurements: [E5-nfr.md](../../verification/E5-nfr.md)
