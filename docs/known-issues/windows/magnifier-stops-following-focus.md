# Windows Magnifier stops following the keyboard focus

| Field               | Value                                                                                |
| ------------------- | ------------------------------------------------------------------------------------ |
| Fix belongs in      | Unknown: Windows Magnifier, Chromium or our app                                      |
| Affects             | Windows 11                                                                           |
| Who is hurt         | Magnifier users                                                                      |
| Upstream            | No report found, 2026-12-22. Microsoft's Feedback Hub can't be searched from outside |
| Evidence            | **One observation by hand, not investigated**                                        |
| Drop the workaround | There is none                                                                        |

## What goes wrong

Now and then Magnifier's view stops moving with the keyboard focus until the user switches to another window and back with
Alt+Tab. Using Magnifier's read aloud (Ctrl+Alt+Enter) in the terminal was one thing that set it off.

## Example

1. Turn on Magnifier at 300% and move the focus with Tab. The view follows.
2. Select a word in the terminal and press Ctrl+Alt+Enter.
3. Move the focus again.

It doesn't fail every time.

## Our workaround

None. Alt+Tab away and back brings it back. The owner chose not to look into it further. Pass 9 of
[E6-manual-at.md](../../verification/E6-manual-at.md) covers Magnifier with read aloud.

## References

None. Before reporting it, try the same in an ordinary Windows app and in Chrome, to find out whose it is.
