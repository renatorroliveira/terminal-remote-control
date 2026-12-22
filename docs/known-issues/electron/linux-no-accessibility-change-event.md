# No event says that a screen reader started (Linux)

| Field               | Value                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Electron, `shell/browser`                                                                                                                                     |
| Affects             | Linux; Electron 45.3.1                                                                                                                                        |
| Who is hurt         | Apps that adapt to a screen reader, and so their users                                                                                                        |
| Upstream            | No issue found, 2026-12-22. The [documentation](https://github.com/electron/electron/blob/v45.3.1/docs/api/app.md) lists the event for macOS and Windows only |
| Evidence            | Measured in bare Electron 45.3.1: the tree was turned on by a client and no event came                                                                        |
| Drop the workaround | Once Electron raises the event on Linux                                                                                                                       |

## What goes wrong

`accessibility-support-changed` tells an app that assistive technology started or stopped using it. When assistive
technology is the reason, Electron raises it from code for macOS and Windows only. (After the app's own
`setAccessibilitySupportEnabled` it comes everywhere.) On Linux `app.isAccessibilitySupportEnabled()` does follow Chromium, but nothing tells the
app when to look.

## Example

```js
app.on('accessibility-support-changed', (event, on) => console.log('changed', on));
setInterval(() => console.log(app.getAccessibilitySupportFeatures()), 1000);
```

Start it with `ACCESSIBILITY_ENABLED=1`, then start Orca. The printed features change; "changed" never appears.

## Our workaround

The app asks once a second (`watchAccessibilitySupport` in `apps/desktop/src/main/accessibility-support.ts`, P-127).
`accessibility-support.test.ts` guards it.

## References

- Where Electron raises it: [macOS](https://github.com/electron/electron/blob/v45.3.1/shell/browser/mac/electron_application.mm#L258),
  [Windows](https://github.com/electron/electron/blob/v45.3.1/shell/browser/native_window_views_win.cc#L332)
