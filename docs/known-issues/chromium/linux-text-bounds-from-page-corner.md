# Text positions count from the page's corner, not the window's (Linux)

| Field               | Value                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/accessibility/platform/ax_platform_node_auralinux.cc`                      |
| Affects             | Linux, X11 and Wayland; Chromium 156 (Electron 45.3.1), and `main` on 2026-12-22         |
| Who is hurt         | GNOME Magnifier, and Orca's mouse review, in any app whose page doesn't start at the top |
| Upstream            | No report found, 2026-12-22                                                              |
| Evidence            | Reproduced in bare Electron 45.3.1 on X11; the cause is in Chromium's source             |
| Drop the workaround | Once Chromium counts text from the window                                                |

## What goes wrong

Assistive technology on Linux asks for positions in window coordinates (`ATSPI_COORD_TYPE_WINDOW`), because Wayland tells
no app where its window is. Chromium answers from two different corners:

| Call                                                                     | Counts from         |
| ------------------------------------------------------------------------ | ------------------- |
| `Component.GetExtents`, `GetAccessibleAtPoint` (elements)                | The window's corner |
| `Text.GetCharacterExtents`, `GetRangeExtents`, `GetOffsetAtPoint` (text) | The page's corner   |

So text is reported too high by whatever lies above the page. With a menu bar on X11 the magnifier was 25 px off, and
65 px with GNOME's title bar.

The cause is one line: for text, `ATK_XY_WINDOW` maps to `AXCoordinateSystem::kRootFrame`. `GetOffsetAtPoint` has the
same cause: it first tests the point against the element's correct bounds, then against characters counted from the page.

## Example

A page with one line of text, in a window that keeps Electron's default menu bar:

```js
const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
    const window = new BrowserWindow({ width: 800, height: 600 });
    window.loadURL(
        'data:text/html,<body style="margin:0"><div role=textbox contenteditable autofocus>hello world</div>',
    );
});
```

Start it with `ACCESSIBILITY_ENABLED=1`, ask for the window's attributes so that Chromium builds its tree, then ask for
the text field and its second character in window coordinates. Measured:

| Window                          | Element | Its text | Right answer for the text |
| ------------------------------- | ------- | -------- | ------------------------- |
| With the 25 px menu bar         | y = 25  | y = 0    | y = 25                    |
| `Menu.setApplicationMenu(null)` | y = 0   | y = 0    | y = 0                     |

## Our workaround

The app has no menu bar on Linux. Its page starts at the window's top edge (`titleBarStyle: 'hidden'` with an overlay)
and draws its own title strip, so the two corners are the same (P-136): `apps/desktop/src/main/window-frame.ts` and
`apps/desktop/src/renderer/app/TitleStrip.tsx`. `terminal-linux.ax.test.ts` and `gnome-magnifier.ax.test.ts` guard it.

**Not solved:** a Wayland window that doesn't fill the screen has an invisible border, 16 px at the sides and 10 px at the
top with Electron's shadow, which elements count and text doesn't. Orca's mouse review then finds the right row, but not
the right word in it.

**For assistive technology:** add the page element's own position, asked in window coordinates, to the text's. In the
example that gives 0 + 25 = 25. Do it for Chromium only, as other toolkits would then be wrong.

## References

- Text: [`ATK_XY_WINDOW` returns `kRootFrame`](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_auralinux.cc#294)
- Elements: [extents relative to the window's frame](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_auralinux.cc#4407)
- A similar report about another toolkit, closed: [at-spi2-core#72](https://gitlab.gnome.org/GNOME/at-spi2-core/-/issues/72)
- Our measurements: [spike S10](../../spikes/S10.md)
