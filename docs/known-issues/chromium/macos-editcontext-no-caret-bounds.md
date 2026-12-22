# EditContext gives assistive technology no caret position (macOS)

| Field               | Value                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium                                                                                                                                      |
| Affects             | macOS; Chromium 156 (Electron 45.3.1)                                                                                                         |
| Who is hurt         | Zoom users, in editors built on the EditContext API                                                                                           |
| Upstream            | No report found, 2026-12-22. The specification has an open question on it: [edit-context#150](https://github.com/w3c/edit-context/issues/150) |
| Evidence            | Measured in our prototype, in November 2026 (spike S2)                                                                                        |
| Drop the workaround | We chose another design, so there is nothing to drop                                                                                          |

## What goes wrong

EditContext lets a page receive text input without an editable element, which suits a terminal or a canvas editor. With
full accessibility on (`AXEnhancedUserInterface`), our prototype then reported either no focused element or an empty
caret rectangle at the window's corner. macOS Zoom jumped to that corner and back on every key.

## Example

```html
<div id="surface" tabindex="0">text</div>
<script>
    surface.editContext = new EditContext({ text: 'text' });
    surface.focus();
</script>
```

Set `AXEnhancedUserInterface` on the application, then ask the focused element for `AXSelectedTextMarkerRange` and the
bounds of that range. This page is reduced from our prototype and hasn't been run on its own.

## Our workaround

Input goes through a `contenteditable` element whose every edit is cancelled (D-22, `ats-input.ts` and
`terminal-view.ts` in `apps/desktop/src/renderer/terminal`). It reports the caret's rectangle correctly.
`terminal.ax.test.ts` guards that on macOS.

## References

- Our measurements: [spike S2](../../spikes/S2.md)
- [edit-context#146](https://github.com/w3c/edit-context/pull/146), which added an accessibility section to the specification
