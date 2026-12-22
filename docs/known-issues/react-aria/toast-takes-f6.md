# The toast region takes F6, and it can't be turned off

| Field               | Value                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | React Aria, `useToastRegion`                                                                                                                                                           |
| Affects             | Every platform; React Aria Components 1.22.1, and 1.23.0                                                                                                                               |
| Who is hurt         | Apps where F6 has a meaning of its own, such as terminals                                                                                                                              |
| Upstream            | No request found, 2026-12-22. The key is [documented](https://react-aria.adobe.com/Toast). Related: [react-spectrum#10903](https://github.com/adobe/react-spectrum/issues/10903), open |
| Evidence            | The source, and our tests of November 2026                                                                                                                                             |
| Drop the workaround | Once the region can leave the key alone; ours also keeps every message                                                                                                                 |

## What goes wrong

A page that shows toasts gets a handler for F6 on the whole document, to move between landmarks. Programs in a terminal use
F6 themselves: htop and Midnight Commander, for example. The component has no option to leave the key alone.

## Example

Render a `ToastRegion`, then press F6 with the focus in any other element. A handler on an element doesn't get the
key; only one that listens on `window` in the capture phase comes first.

## Our workaround

The app has its own list of notifications and doesn't use the component (`docs/TECH_STACK.md`, section 4.4).

## References

- [Where the handler is added](https://github.com/adobe/react-spectrum/blob/2286157c19ad901190e91ece8150b244aac58fc2/packages/react-aria/src/toast/useToastRegion.ts)
