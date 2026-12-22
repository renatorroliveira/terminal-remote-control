# axe can't check an Electron app in its normal mode

| Field               | Value                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | axe-core's Playwright package, or Electron                                                                                                                                                               |
| Affects             | Every platform; tests with @axe-core/playwright                                                                                                                                                          |
| Who is hurt         | Projects that test accessibility automatically                                                                                                                                                           |
| Upstream            | [axe-core-npm#1141](https://github.com/dequelabs/axe-core-npm/issues/1141), open since 2024. Electron's half: [electron#41357](https://github.com/electron/electron/issues/41357), closed as not planned |
| Evidence            | Our tests                                                                                                                                                                                                |
| Drop the workaround | Tests only. Once the normal mode works                                                                                                                                                                   |

## What goes wrong

axe opens a second, blank page to put its results together. Electron doesn't let Playwright open one, so `analyze()` fails
with `Target.createTarget: Not supported`.

## Example

```js
await new AxeBuilder({ page: await app.firstWindow() }).analyze(); // fails
```

## Our workaround

`setLegacyMode(true)`, which needs no second page and doesn't check frames from other sites. We have none.
`apps/desktop/test/e2e/support/axe.ts`.

## References

- [What legacy mode leaves out](https://github.com/dequelabs/axe-core-npm/blob/2667cd7d1ac9e8b8100551701e5ad5d07a24809c/packages/playwright/README.md)
