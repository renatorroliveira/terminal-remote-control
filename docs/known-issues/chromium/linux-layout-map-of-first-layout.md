# The keyboard map describes the first layout, not the one in use (Linux)

| Field               | Value                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, the Linux part of `navigator.keyboard.getLayoutMap()` (`GtkUi::GetKeyboardLayoutMap` in `ui/gtk/gtk_ui.cc`), or the specification                   |
| Affects             | Linux; Electron 45.8.2 (Chromium 156) on X11. Not measured on Wayland. By its source, Windows puts the layout in use first and macOS asks for the current one |
| Who is hurt         | People who switch between two layouts with Latin letters, such as US and Dvorak or US and French, in apps that match shortcuts by letter                      |
| Upstream            | Intended by the specification, which gives pages the "highest priority" layout with Latin letters, for privacy. We haven't searched for reports               |
| Evidence            | Measured without our app, with keys pressed through XTEST                                                                                                     |
| Drop the workaround | When the map describes the layout in use on Linux too                                                                                                         |

## What goes wrong

`getLayoutMap()` always describes the first layout with Latin letters in the user's list. After a switch to the second,
the map and the key events disagree:

| Layouts, the second in use | Pressed            | `event.key` | The map says |
| -------------------------- | ------------------ | ----------- | ------------ |
| Dvorak, US                 | Ctrl+Shift+`Comma` | `<`         | `w`          |
| US, Dvorak                 | Ctrl+Shift+`KeyW`  | `<`         | `w`          |
| US, French                 | Ctrl+Shift+`KeyM`  | `?`         | `m`          |
| US, Arabic                 | Ctrl+Shift+`KeyL`  | `/`         | `l`          |

The last row is what the map is good for: someone who types Arabic presses the L key for a shortcut with L. In the
others the same trust gives a shortcut nobody pressed. In our app the first closed a session, after a question.

## Example

```sh
setxkbmap -layout us,us -variant dvorak, -option grp:caps_toggle   # then press Caps Lock once
```

```js
addEventListener('keydown', async (event) => {
    const map = await navigator.keyboard.getLayoutMap();
    console.log(event.code, event.key, map.get(event.code)); // Comma < w
});
```

`xdotool key` with key codes can't show this: it switches back to the first layout for each key.

## Our workaround

The app compares each lower-case Latin letter typed without Shift or AltGr with the map. Once the map had another there,
the user has a second layout with Latin letters, and while they type those, a key that types an ASCII mark is not the
letter that the map has for it (`apps/desktop/src/renderer/commands/keyboard-layout.ts`,
`apps/desktop/src/shared/keymap.ts`, D-84). Until then the map is trusted. So it is again for someone who also types
another script, after the window gets the focus or a key may have switched the layout, as they need it then.
`keyboard-layout.test.ts` and `keymap.test.ts` guard it.

## References

- [The specification, on which layout the map describes](https://wicg.github.io/keyboard-map/)
- [Chromium's choice of layout on Linux](https://chromium.googlesource.com/chromium/src/+/main/ui/gtk/gtk_ui.cc), whose
  comment says that the active layout doesn't count
