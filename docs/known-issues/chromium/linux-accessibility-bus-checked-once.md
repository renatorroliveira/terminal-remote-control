# An app started before the screen reader never joins the accessibility bus (Linux)

| Field               | Value                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| Fix belongs in      | Chromium, `ui/accessibility/platform/atk_util_auralinux.cc`              |
| Affects             | Linux; Chromium 156 (Electron 45.3.1)                                    |
| Who is hurt         | Anyone who starts Orca, or another assistive technology, after the app   |
| Upstream            | No report found, 2026-12-22; we didn't search for this one as thoroughly |
| Evidence            | Reproduced in bare Electron 45.3.1 with at-spi2-core 2.56.5              |
| Drop the workaround | Once Chromium follows changes of `org.a11y.Status`                       |

## What goes wrong

Chromium decides whether to join the accessibility bus when it creates its first accessibility object. It looks at the
environment variables `ACCESSIBILITY_ENABLED`, `GNOME_ACCESSIBILITY` and `QT_ACCESSIBILITY`, where 1 means yes and 0 means
no, then at `IsEnabled` of `org.a11y.Status` on the session bus. Only if that call fails does it look at the setting
`toolkit-accessibility`. Nothing in the source watches `IsEnabled` for changes. If it was false at that moment, a screen
reader started later can't see the app until the user restarts it.

at-spi2-core 2.61.0 is likely to make this more common. Before it, `IsEnabled` followed a setting that Orca turned on and
nothing turned off again. Since then it turns off when the last client with event listeners leaves, even if something had
written `true` before. We have not tested with that version.

## Example

1. In a session where `IsEnabled` is false, start any Electron app.
2. Turn it on, as a screen reader does:

    ```sh
    gdbus call --session --dest org.a11y.Bus --object-path /org/a11y/bus \
        --method org.freedesktop.DBus.Properties.Set org.a11y.Status IsEnabled '<true>'
    ```

3. List the apps on the accessibility bus. The Electron app was still missing several seconds later, and its
   `app.getAccessibilitySupportFeatures()` was still empty.

Started with `ACCESSIBILITY_ENABLED=1`, the same app is on the bus at once.

## Our workaround

The main process sets `ACCESSIBILITY_ENABLED=1` for itself before the first window and removes it again afterwards, so no
child process inherits it (`apps/desktop/src/main/accessibility-support.ts`, P-127, D-75). Being on the bus costs little:
Chromium still builds no tree until a client asks. `accessibility-support.test.ts` guards it, and Orca 50.3 was checked
started before and after the app.

## References

- [How Chromium decides](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/atk_util_auralinux.cc#125)
- [at-spi2-core's change of what `IsEnabled` means](https://github.com/GNOME/at-spi2-core/commit/c674dc9740ca3858cd90f4206d2ee4309fba7388)
- Our measurements: [spike S10](../../spikes/S10.md)
