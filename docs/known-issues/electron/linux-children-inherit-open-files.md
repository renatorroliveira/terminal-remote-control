# Child processes inherit Chromium's open files and sockets (Linux)

| Field               | Value                                                                                                                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium or Electron                                                                                                                                                                                                                    |
| Affects             | Linux; Electron 45.3.1                                                                                                                                                                                                                  |
| Who is hurt         | Apps that start programs from the main process, and anyone relying on those programs having no access                                                                                                                                   |
| Upstream            | [electron#1447](https://github.com/electron/electron/issues/1447), closed in 2015 as too hard; [electron#34808](https://github.com/electron/electron/issues/34808), about an app that can't quit because of it, closed by a bot in 2025 |
| Evidence            | Measured in bare Electron 45.3.1                                                                                                                                                                                                        |
| Drop the workaround | Not expected                                                                                                                                                                                                                            |

## What goes wrong

A program started from the main process gets copies of everything Chromium has open and didn't mark as private: sockets,
pipes, its resource files. In a test build that included the listening debugging port, which then stayed open in a program
that had nothing to do with it.

## Example

```js
const { spawnSync } = require('node:child_process');
console.log(spawnSync('ls', ['-l', '/proc/self/fd'], { encoding: 'utf8' }).stdout);
```

From the main process of an app with one window, `ls` listed 60 open files, 13 of them sockets. Started from a shell it
has about four.

## Our workaround

The main process starts no programs on Linux. The connection host, a `utilityProcess`, starts them
(`apps/desktop/src/connection-host/desktop/linux-desktop.ts`, P-138). `no-listeners.spec.ts` guards it, and found it.

## References

- node-pty solved it for itself: [node-pty#1012](https://github.com/microsoft/node-pty/pull/1012), after [vscode#258187](https://github.com/microsoft/vscode/issues/258187)
