# The PRIMARY selection loses line breaks or isn't written (Linux)

| Field               | Value                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium, in part; our row layout may play a role                                                             |
| Affects             | Linux; Chromium 156 (Electron 45.3.1)                                                                         |
| Who is hurt         | People who select with the mouse and paste with the middle button                                             |
| Upstream            | No report found, 2026-12-22                                                                                   |
| Evidence            | **Seen only in our app.** A bare example didn't settle it, as simulated input wrote nothing to PRIMARY at all |
| Drop the workaround | Look at it again with Electron 46 and 47, which change this code                                              |

## What goes wrong

On Linux, selected text goes to the PRIMARY selection and a middle click pastes it. In the terminal's text surface:

- Text selected over several rows arrived without the breaks between them.
- A selection made with the keyboard in review mode wasn't written at all.
- A middle click pasted even when a program in the terminal had already used the click.

## Example

In the terminal, print two short lines, drag over both and paste elsewhere with the middle button. Without our workaround
the lines arrive as one. We have no example without our app yet, which a report would need.

## Our workaround

The app writes PRIMARY itself, 150 ms after the last change, so that its text comes after Chromium's, and stops a paste
within 200 ms of a click a program took: `apps/desktop/src/renderer/terminal/primary-selection.ts` (P-130).
`primary-selection.test.ts` and `primary-selection.spec.ts` guard it.

**Two changes are coming** that this workaround must survive:

- Chromium 160 (Electron 46) [writes PRIMARY once, when the mouse button is released](https://github.com/chromium/chromium/commit/fddb95ed0e9b9513e1de4736096d401edda22ff7).
- Chromium 161 [no longer writes selections made by scripts](https://github.com/chromium/chromium/commit/be8c01a73fdd249718e271c06d307373d37d83dc).

## References

- [Where a page's selection is sent](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/content/renderer/render_frame_impl.cc#6272), and [where it is written](https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.96/content/browser/renderer_host/render_widget_host_view_aura.cc#3785)
- Our measurements: [spike S10](../../spikes/S10.md)
