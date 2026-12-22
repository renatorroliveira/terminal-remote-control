# Suggestions appear up to 600 ms late

| Field               | Value                                                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | React Aria, `runAfterKeyboard`                                                                                                                                       |
| Affects             | Computers that report a touch screen; React Aria Components 1.22 and 1.23.0                                                                                          |
| Who is hurt         | Everyone who opens a list there, and automated tests                                                                                                                 |
| Upstream            | [react-spectrum#10798](https://github.com/adobe/react-spectrum/issues/10798), open. Very likely the same: we haven't checked that our Windows computer reports touch |
| Evidence            | Seen in our end-to-end tests on Windows                                                                                                                              |
| Drop the workaround | Tests only. Once a release has the fix                                                                                                                               |

## What goes wrong

Since 1.22 a popover waits for an on-screen keyboard to finish appearing before it takes its place. Where none appears, it
waits 600 ms. Until then the list is there but clipped, so a click lands beside it.

## Example

On a laptop with a touch screen, open a `ComboBox` with the keyboard. Its list shows after more than half a second.
`navigator.maxTouchPoints` is above 0 on such a computer.

## Our workaround

The end-to-end tests type the whole value and submit it instead of clicking a suggestion
(`apps/desktop/test/e2e/support/test-host.ts`). The app itself does nothing.

## References

- [The change that introduced it](https://github.com/adobe/react-spectrum/pull/10102)
