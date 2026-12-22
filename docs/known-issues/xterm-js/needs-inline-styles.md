# A strict content security policy breaks xterm.js

| Field               | Value                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | xterm.js                                                                                                                                                        |
| Affects             | Every platform; xterm.js 6.0.0, with its WebGL addon 0.19.0                                                                                                     |
| Who is hurt         | Apps that want to forbid inline styles                                                                                                                          |
| Upstream            | [xterm.js#4445](https://github.com/xtermjs/xterm.js/issues/4445), open; a fix, [#6417](https://github.com/xtermjs/xterm.js/pull/6417), is open since 2026-12-17 |
| Evidence            | Our app                                                                                                                                                         |
| Drop the workaround | Not with that fix alone. The app's own theme (`apps/desktop/src/renderer/main.tsx`) and React Aria add `<style>` elements too, and would need another way first |

## What goes wrong

xterm.js adds `<style>` elements while it runs. A page's policy must allow `style-src 'unsafe-inline'` or its default renderer draws without its fonts and colors. The WebGL renderer keeps them. That weakens the policy for the whole page: injected markup could then restyle it, though not run code.

## Example

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self'" />
```

With the default renderer a terminal on this page is drawn wrongly, and the console lists the refused styles.

## Our workaround

We allow inline styles and nothing else inline (`apps/desktop/src/main/security.ts`). `security.test.ts` guards it.

## References

- An earlier fix was [taken back in 2023](https://github.com/xtermjs/xterm.js/pull/4680) because it crashed Chromium
