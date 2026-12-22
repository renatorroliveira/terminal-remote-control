# GNOME Magnifier ignores a caret inside the focused element

| Field               | Value                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | GNOME Shell, `js/ui/magnifier.js`. Chromium could also report the event from the focused field            |
| Affects             | Linux; seen with GNOME Shell 50.1, and in `main` on 2026-12-22                                            |
| Who is hurt         | Magnifier users in rich text editors of any Chromium-based app                                            |
| Upstream            | No report found, 2026-12-22                                                                               |
| Evidence            | The event reproduced in bare Electron 45.3.1; the Magnifier's rule read in its source and seen in our app |
| Drop the workaround | Once the Magnifier follows a caret in a descendant of the focused element                                 |

## What goes wrong

GNOME Magnifier follows a caret event only if the element that sent it has the focus. In a `contenteditable` editor the
focus is on the editor, but Chromium sends the caret event from the paragraph or line that holds the caret, which is
inside it and has no focus of its own. The Magnifier drops the event and the view stays where it was.

A plain `<input>` or `<textarea>` works, as there the field is both the focused element and the source.

The rule has a purpose: some widgets claim the focus while their window has none. A fix should accept descendants of the
focused element, not remove the check.

## Example

```html
<div role="textbox" contenteditable autofocus>
    <div>first row</div>
    <div>second row</div>
</div>
```

Move the caret with the arrow keys while the accessibility tree is on. The last event, `object:text-caret-moved`, came from:

```json
{ "role": "section", "focused": false, "caret": 8, "caretBounds": { "x": 77, "y": 0, "width": 9, "height": 18 } }
```

The bounds are right. The Magnifier ignores them because of `"focused": false`.

## Our workaround

On Linux, while the terminal has the focus, the row with the cursor is inline text of the focused surface itself, and the
other rows stay blocks (P-137, `apps/desktop/src/renderer/terminal/ats-surface.ts`). Making every row inline isn't an
option: Orca reads text inserted into the focused element after Return, so it would read all output a second time,
beside our own announcements. `terminal-view.test.ts`, `terminal-linux.ax.test.ts` and `gnome-magnifier.ax.test.ts` guard it.

Two more things stand between the Magnifier and a Chromium app: [the tree isn't built for
it](../chromium/linux-tree-not-built-for-listeners.md), and [text positions count from the page's
corner](../chromium/linux-text-bounds-from-page-corner.md).

## References

- [The check in `magnifier.js`](https://gitlab.gnome.org/GNOME/gnome-shell/-/blob/50.1/js/ui/magnifier.js#L889)
- [Merge request 2301](https://gitlab.gnome.org/GNOME/gnome-shell/-/merge_requests/2301), which introduced it in 2022
- [Where Chromium sends the caret event from](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/ui/accessibility/platform/ax_platform_node_auralinux.cc#3848)
- Our measurements: [spike S10](../../spikes/S10.md)
