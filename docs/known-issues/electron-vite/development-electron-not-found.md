# electron-vite can't find Electron after a fresh install

| Field               | Value                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-vite                                                                                                                           |
| Affects             | Every platform; electron-vite 6.0.0 with Electron 42 and later                                                                          |
| Who is hurt         | Developers                                                                                                                              |
| Upstream            | No open issue found, 2026-12-22. A fix, [electron-vite#905](https://github.com/alex8088/electron-vite/pull/905), is open since May 2026 |
| Evidence            | Seen in development; the cause is in the source                                                                                         |
| Drop the workaround | Once electron-vite downloads or finds Electron by itself                                                                                |

## What goes wrong

Newer versions of Electron no longer download their program while they are installed, but the first time something loads the
package. electron-vite doesn't load it; it reads the file `path.txt` that the download writes. After a fresh install that
file isn't there, and `electron-vite dev` stops with "Electron uninstall".

## Example

```sh
pnpm install && pnpm exec electron-vite dev   # Error: Electron uninstall
```

## Our workaround

A script after `pnpm install` loads the package once on every system, which starts the download:
`tools/dev-electron/brand-electron.ts`.
