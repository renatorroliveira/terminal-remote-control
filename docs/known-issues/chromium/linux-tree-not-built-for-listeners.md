# The accessibility tree isn't built for a client that only listens (Linux)

| Field               | Value                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, or each tool that only listens; either could solve it                       |
| Affects             | Linux; Chromium 156 (Electron 45.3.1)                                                 |
| Who is hurt         | GNOME Magnifier, KDE's Zoom on X11, KMag, and any tool that only registers for events |
| Upstream            | No report found, 2026-12-22                                                           |
| Evidence            | Reproduced in bare Electron 45.3.1; both halves are in the source                     |
| Drop the workaround | Once Chromium builds its tree for a client that only listens                          |

## What goes wrong

Chromium builds a page's accessibility tree only when something needs it. On Linux the sign it waits for is a call to
`GetAttributes` or `GetRelationSet`, which Orca makes; its source says "Most AT does not call AtkGetAttributes, but Orca
does, which is why it's a good signal". Text geometry on an element of the page counts too, but a client can only reach
one once the tree exists.

GNOME Magnifier makes none of these calls. It registers for caret and focus events and waits. Without a tree there are no
events, so it never follows the caret or the focus. KDE's Zoom on X11 and KMag wait for the same events, through
libqaccessibilityclient, which makes none of these calls either. (KDE's Zoom on Wayland doesn't use the accessibility
bus: it takes the caret from the input method and doesn't follow the focus.)

## Example

With the app from [text positions count from the page's corner](linux-text-bounds-from-page-corner.md), started with
`ACCESSIBILITY_ENABLED=1`:

| What the client does                                                          | Elements inside the page |
| ----------------------------------------------------------------------------- | ------------------------ |
| Reads the name, role, states and children of everything, then waits 1.5 s     | 0                        |
| Then asks for the attributes and relations of the window's frame, waits 1.5 s | 2                        |

A client that only listened for `object:text-caret-moved` for 5 s, while the caret moved every 0.7 s, got no event, and
`app.getAccessibilitySupportFeatures()` stayed empty.

## Our workaround

On Linux the app turns the tree on itself as it starts: `listenerFeatures` in
`apps/desktop/src/main/accessibility-support.ts` adds `nativeAPIs` and `webContents` through
`app.setAccessibilitySupportFeatures` (D-82). These don't count as a screen reader, so screen-reader mode stays off, which
Chromium's own `--force-renderer-accessibility` turns on. Until 0.10.1 it did so only while GNOME's
`screen-magnifier-enabled` setting was on, which left out every other tool. `accessibility-support.test.ts`,
`terminal-linux.ax.test.ts`, with a client that only listens, and `gnome-magnifier.ax.test.ts` guard it.

The tree costs little. In four launches each way on a desktop computer, the medians were 0.3% of one processor core
instead of none while idle, 55.5% instead of 54.5% while a line was redrawn 20 times a second, and 849 MiB of memory
instead of 827. Three million lines took no longer to print.

**For assistive technology:** ask for the attributes of each new window's frame, once.

## References

- [The two calls that turn the tree on, and why](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_auralinux.cc#2237)
- [GNOME Shell's caret tracker only registers listeners](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/50.1/js/ui/focusCaretTracker.js)
- [KDE's Zoom on X11 only registers listeners](https://invent.kde.org/plasma/kwin-x11/-/blob/v6.7.6/src/plugins/zoom/accessibilityintegration.cpp),
  and [on Wayland it takes the caret from the input method](https://invent.kde.org/plasma/kwin/-/blob/v6.7.6/src/plugins/zoom/textcarettracker.cpp)
- Nearest reports, neither about the magnifier: [orca#275](https://gitlab.gnome.org/GNOME/orca/-/issues/275), closed, and
  [at-spi2-core#92](https://gitlab.gnome.org/GNOME/at-spi2-core/-/issues/92), open
- Our measurements: [spike S10](../../spikes/S10.md)
