# Playwright's process for an Electron app is a shell (Windows)

| Field               | Value                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Playwright                                                                                                              |
| Affects             | Windows; Playwright 1.65.0, and 1.66.1                                                                                  |
| Who is hurt         | Tests that end or watch the app's process                                                                               |
| Upstream            | No report found, 2026-12-22. The shell came with [playwright#30382](https://github.com/microsoft/playwright/pull/30382) |
| Evidence            | Our tests on Windows                                                                                                    |
| Drop the workaround | Tests only. Once `process()` is Electron itself                                                                         |

## What goes wrong

On Windows Playwright starts Electron through `cmd.exe`. `electronApplication.process()` returns that shell. Killing it, or
reading its process ID, doesn't reach the app.

## Example

```js
const app = await _electron.launch({ args: ['.'] });
console.log(app.process().pid, await app.evaluate(() => process.pid)); // two different numbers on Windows
```

## Our workaround

The tests look for the shell's child in Windows' process table (`electronMainPid`), and end the app with `taskkill /T` on
the shell (`forceKill`): `apps/desktop/test/test-platform.ts`.

## References

- [Where it is started](https://github.com/microsoft/playwright/blob/v1.65.0/packages/playwright-core/src/server/electron/electron.ts#L222)
