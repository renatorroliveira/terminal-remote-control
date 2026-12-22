# Native dialogs are missing from the accessibility bus (Linux)

| Field               | Value                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, `ui/gtk/gtk_ui.cc`; Electron could also draw its message boxes itself                                                                                   |
| Affects             | Linux; Chromium 156 (Electron 45.3.1)                                                                                                                             |
| Who is hurt         | Orca users, whenever an app shows a message box                                                                                                                   |
| Upstream            | No exact report found, 2026-12-22. [crbug 40827505](https://issues.chromium.org/issues/40827505), open, is about the same dialogs, but there Orca could read them |
| Evidence            | Measured in bare Electron 45.3.1; the cause is in the source                                                                                                      |
| Drop the workaround | Once such a dialog can be read by Orca                                                                                                                            |

## What goes wrong

`dialog.showMessageBox` opens a GTK dialog on Linux. It doesn't appear on the accessibility bus, so a screen reader can't
read it. Chromium sets `NO_AT_BRIDGE=1` before it starts GTK, so that GTK and Chromium don't both claim to be the app on
the bus. That silences every GTK window as well.

## Example

```js
dialog.showMessageBox(window, { type: 'error', message: 'repro message', detail: 'repro detail' });
```

With the app on the bus and this dialog open, a list of everything the app exposes held its window, its menu bar and its
page. "repro message" was nowhere in it.

Also: `dialog.showErrorBox` before the app is ready shows no dialog on Linux; it writes to the terminal.

## Our workaround

What must be read isn't shown in a native dialog. The message that the app can't run without its sandbox is a window of its
own, with scripts off (`apps/desktop/src/main/refusal-window.ts`, P-124).

## References

- [Where Chromium turns GTK's bridge off](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/gtk/gtk_ui.cc#339), and [why](https://issues.chromium.org/issues/41353219), 2017
- [Electron's GTK message box](https://github.com/electron/electron/blob/v45.3.1/shell/browser/ui/message_box_gtk.cc)
