# Reduced Motion and higher contrast don't reach the page (Linux)

| Field               | Value                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, and for contrast also Electron. Both are fixed in newer versions                                                                                                                                                                                                                                                                               |
| Affects             | Linux; Chromium 156 (Electron 45.3.1)                                                                                                                                                                                                                                                                                                                    |
| Who is hurt         | People who turned on GNOME's Reduced Motion or a contrast setting                                                                                                                                                                                                                                                                                        |
| Upstream            | The portal: [fixed on 2026-12-09](https://github.com/chromium/chromium/commit/e3d5af6034e8144d0351987ab71c3509cb796597) for Chromium 161, under [crbug 537480522](https://issues.chromium.org/issues/537480522), which stays open to track more. Contrast: [electron#55917](https://github.com/electron/electron/issues/55917), fixed in Electron 45.5.0 |
| Evidence            | Measured in bare Electron 45.3.1 under GNOME Shell 50.1. The portal's `contrast`, as KDE sets it, was only read in the source                                                                                                                                                                                                                            |
| Drop the workaround | `enable-animations`: it isn't needed today. Contrast on GNOME: with Electron 45.5.0. Reduced Motion, and the portal's contrast as KDE sets it: with Electron 47, the first planned with Chromium 161 or later                                                                                                                                            |

## What goes wrong

A page learns about these settings through the media queries `prefers-reduced-motion` and `prefers-contrast`. On Linux some
never arrive:

| Setting changed while the app runs          | What the page saw                                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GNOME, `enable-animations` off              | Right: `prefers-reduced-motion: reduce`, with a change event                                               |
| GNOME 50, Reduced Motion (`reduced-motion`) | **Nothing**                                                                                                |
| GNOME, High Contrast                        | **Nothing** in `prefers-contrast`, though Electron's `nativeTheme.shouldUseHighContrastColors` turned true |

Chromium 156 reads only the color scheme and the accent color from the desktop portal, not `contrast` or
`reduced-motion`. Separately, Electron before 45.5.0 never set `prefers-contrast` at all.

> [!NOTE]
> Our spike S10 first recorded that turning animations off raises no event. The table above is a later measurement
> without our app, and it does.

## Example

```js
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => console.log(event.matches));
```

```sh
gsettings set org.gnome.desktop.interface enable-animations false      # logs true
gsettings set org.gnome.desktop.a11y.interface reduced-motion reduce   # logs nothing
```

## Our workaround

The app reads `org.freedesktop.appearance` `contrast` and `reduced-motion`, and `enable-animations`, from the desktop
portal itself and follows them live (`apps/desktop/src/connection-host/desktop/linux-desktop.ts`,
`apps/desktop/src/main/display-relay.ts`, P-131). Its styles follow the app's own attributes, not the media queries.
`linux-desktop.test.ts` and `gnome-display.ax.test.ts` guard it. Electron 45.8.2, which we use since 2026-12-30, has
the fix for `prefers-contrast` by its release notes, which we have not measured; the rest is still needed.

## References

- [The fix in Chromium](https://github.com/chromium/chromium/commit/e3d5af6034e8144d0351987ab71c3509cb796597), first in 161.0.8212.0
- [The fix in Electron](https://github.com/electron/electron/pull/55986), released in 45.5.0
- [Animations followed live](https://issues.chromium.org/issues/543509342), since Chromium 153
