# Known issues in other projects

Defects and gaps in the software we build on that we had to work around. One file each, in the folder of the project **where
the fix belongs**. Each says what goes wrong, who is hurt, how to see it, what we do about it and when that can go.

Two kinds of things are elsewhere:

- What assistive technology must do to work with Electron apps: [the guide](../assistive-tech-gotchas.md).
- Rules a platform has on purpose, which only surprised us: [the guide's
  appendix](../assistive-tech-gotchas.md#appendix-platform-rules-that-arent-bugs).

Upstream states were checked on 2026-12-22. We have reported none of these ourselves.

## States

| State                | Meaning                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Not reported         | We searched and found no report. One may exist that is private or named oddly                                        |
| Not searched         | We haven't looked properly                                                                                           |
| Open                 | Reported and not fixed. "In part": the report covers only some of it                                                 |
| Fixed, newer version | Fixed, but not in the version we use or must support, or not yet released. "Likely": the fix seems to be for our bug |
| Fixed                | Fixed in the version we use. Our workaround is still in, and can go                                                  |
| Declined             | Closed without a fix, by a person or a bot, or intended                                                              |

## Index

### Chromium, the browser engine inside Electron

| Issue                                                                                                                                 | Area          | Platform | State                         |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------- | ----------------------------- |
| [Text positions count from the page's corner, not the window's (Linux)](chromium/linux-text-bounds-from-page-corner.md)               | Accessibility | Linux    | Not reported                  |
| [The accessibility tree isn't built for a client that only listens (Linux)](chromium/linux-tree-not-built-for-listeners.md)           | Accessibility | Linux    | Not reported                  |
| [An app started before the screen reader never joins the accessibility bus (Linux)](chromium/linux-accessibility-bus-checked-once.md) | Accessibility | Linux    | Not reported                  |
| [Native dialogs are missing from the accessibility bus (Linux)](chromium/linux-native-dialogs-not-accessible.md)                      | Accessibility | Linux    | Not reported                  |
| [Reduced Motion and higher contrast don't reach the page (Linux)](chromium/linux-display-settings-not-followed.md)                    | Accessibility | Linux    | Fixed, newer version          |
| [IAccessible2 finds no text under the pointer in a text field (Windows)](chromium/windows-no-text-under-pointer-in-fields.md)         | Accessibility | Windows  | Open                          |
| [UI Automation has no caret range (Windows)](chromium/windows-no-textpattern2.md)                                                     | Accessibility | Windows  | Not searched                  |
| [The first hit test can answer for what was there before](chromium/stale-first-hit-test.md)                                           | Accessibility | All      | Open                          |
| [A selection that ends in an empty text node is no selection for assistive technology](chromium/selection-lost-in-empty-text.md)      | Accessibility | All      | Not reported                  |
| [Select All covers the empty elements after the text for assistive technology](chromium/select-all-covers-empty-elements.md)          | Accessibility | All      | Not reported                  |
| [Read-only text fields ignore the arrow keys and show no caret](chromium/read-only-fields-ignore-arrow-keys.md)                       | Accessibility | All      | Fixed, newer version          |
| [EditContext gives assistive technology no caret position (macOS)](chromium/macos-editcontext-no-caret-bounds.md)                     | Accessibility | macOS    | Not reported                  |
| [Line calls treat a rich text editor as one line (macOS)](chromium/macos-line-numbers-in-rich-editors.md)                             | Accessibility | macOS    | Open                          |
| [Text being composed lands in the row above, and can stay there](chromium/composition-lands-in-previous-row.md)                       | Input         | All      | Open, in part                 |
| [AltGr isn't always reported as AltGr (Windows)](chromium/windows-altgraph-flag.md)                                                   | Input         | Windows  | Fixed, newer version (likely) |
| [The keyboard map describes the first layout, not the one in use (Linux)](chromium/linux-layout-map-of-first-layout.md)               | Input         | Linux    | Declined                      |
| [The PRIMARY selection loses line breaks or isn't written (Linux)](chromium/linux-primary-selection.md)                               | Input         | Linux    | Not reported                  |
| [A canvas font that starts with a space is ignored](chromium/canvas-font-leading-space.md)                                            | Drawing       | All      | Fixed                         |
| [A fully transparent window draws about once a second (X11)](chromium/x11-transparent-window-slow-frames.md)                          | Tests         | Linux    | Not reported                  |
| [A tagged PDF that Chromium prints doesn't meet PDF/UA](chromium/printed-pdf-not-pdf-ua.md)                                           | Accessibility | All      | Open, in part                 |

### Electron

| Issue                                                                                                              | Area          | Platform       | State        |
| ------------------------------------------------------------------------------------------------------------------ | ------------- | -------------- | ------------ |
| [An empty view over the page stops accessibility hit tests](electron/empty-content-view-stops-hit-tests.md)        | Accessibility | Windows, Linux | Open         |
| [No event says that a screen reader started (Linux)](electron/linux-no-accessibility-change-event.md)              | Accessibility | Linux          | Not reported |
| [Child processes inherit Chromium's open files and sockets (Linux)](electron/linux-children-inherit-open-files.md) | Security      | Linux          | Declined     |
| [A released app can't refuse remote debugging](electron/no-fuse-for-remote-debugging.md)                           | Security      | All            | Not reported |

### GNOME Magnifier, part of GNOME Shell

| Issue                                                                                                                  | Area          | Platform | State        |
| ---------------------------------------------------------------------------------------------------------------------- | ------------- | -------- | ------------ |
| [GNOME Magnifier ignores a caret inside the focused element](gnome-magnifier/ignores-caret-outside-focused-element.md) | Accessibility | Linux    | Not reported |

### NVDA

| Issue                                                                                      | Area          | Platform | State        |
| ------------------------------------------------------------------------------------------ | ------------- | -------- | ------------ |
| [NVDA can freeze on a very large editable element](nvda/freezes-on-large-editable-text.md) | Accessibility | Windows  | Not reported |

### xterm.js, which draws the terminal

| Issue                                                                                                                | Area          | Platform | State                |
| -------------------------------------------------------------------------------------------------------------------- | ------------- | -------- | -------------------- |
| [Screen reader mode doesn't give the system real text](xterm-js/screen-reader-mode-limits.md)                        | Accessibility | All      | Open, in part        |
| [Dim text misses the minimum contrast](xterm-js/dim-text-half-contrast.md)                                           | Accessibility | All      | Open                 |
| [No cursor is drawn until xterm.js itself has had the focus](xterm-js/no-cursor-before-focus.md)                     | Accessibility | All      | Fixed, newer version |
| [The cursor is drawn as unfocused while another element takes the input](xterm-js/cursor-ignores-focus-elsewhere.md) | Accessibility | All      | Not reported         |
| [Letters are cut off with fonts of a fractional width](xterm-js/glyph-advance-floored.md)                            | Drawing       | All      | Open                 |
| [A resize is drawn late while the terminal is out of view](xterm-js/resize-not-drawn-out-of-view.md)                 | Drawing       | All      | Not searched         |
| [xterm.js's layers can cover the page's own elements](xterm-js/layers-cover-the-page.md)                             | Drawing       | All      | Not reported         |
| [Every marker makes every new line slower](xterm-js/markers-slow-every-line.md)                                      | Speed         | All      | Not reported         |
| [A strict content security policy breaks xterm.js](xterm-js/needs-inline-styles.md)                                  | Security      | All      | Open                 |

### React Aria, the interface components

| Issue                                                                                 | Area          | Platform                 | State        |
| ------------------------------------------------------------------------------------- | ------------- | ------------------------ | ------------ |
| [The toast region takes F6, and it can't be turned off](react-aria/toast-takes-f6.md) | Accessibility | All                      | Not reported |
| [Suggestions appear up to 600 ms late](react-aria/combobox-late-popover.md)           | Tests         | All, with a touch screen | Open         |

### axe-core

| Issue                                                                                        | Area  | Platform | State |
| -------------------------------------------------------------------------------------------- | ----- | -------- | ----- |
| [axe can't check an Electron app in its normal mode](axe-core/electron-needs-legacy-mode.md) | Tests | All      | Open  |

### electron-vite

| Issue                                                                                                      | Area  | Platform | State |
| ---------------------------------------------------------------------------------------------------------- | ----- | -------- | ----- |
| [electron-vite can't find Electron after a fresh install](electron-vite/development-electron-not-found.md) | Build | All      | Open  |

### Playwright

| Issue                                                                                                     | Area  | Platform | State        |
| --------------------------------------------------------------------------------------------------------- | ----- | -------- | ------------ |
| [Playwright's process for an Electron app is a shell (Windows)](playwright/windows-process-is-a-shell.md) | Tests | Windows  | Not reported |

### electron-builder

| Issue                                                                                                           | Area      | Platform | State                |
| --------------------------------------------------------------------------------------------------------------- | --------- | -------- | -------------------- |
| [An AppImage turns Chromium's sandbox off without asking](electron-builder/appimage-turns-the-sandbox-off.md)   | Security  | Linux    | Declined             |
| [The installer makes Chromium's sandbox helper run as root](electron-builder/set-user-id-sandbox.md)            | Security  | Linux    | Declined             |
| [Programs started from an AppImage get its library paths](electron-builder/appimage-leaks-its-environment.md)   | Packaging | Linux    | Open                 |
| [Upgrading an rpm removes the program's command](electron-builder/rpm-upgrade-removes-the-command.md)           | Packaging | Linux    | Declined             |
| [Removing an rpm leaves empty folders behind](electron-builder/rpm-leaves-folders.md)                           | Packaging | Linux    | Not reported         |
| [The Mac app always claims to need insecure connections](electron-builder/insecure-transport-always-allowed.md) | Packaging | macOS    | Fixed, newer version |

### Windows itself

| Issue                                                                                                                      | Area          | Platform | State                |
| -------------------------------------------------------------------------------------------------------------------------- | ------------- | -------- | -------------------- |
| [Windows Magnifier stops following the keyboard focus](windows/magnifier-stops-following-focus.md)                         | Accessibility | Windows  | Not reported         |
| [Windows' own pseudoconsole changes a program's output](windows/conpty-inbox-output.md)                                    | Terminal      | Windows  | Fixed, newer version |
| [A program in a pseudoconsole writes to its creator's redirected output](windows/conpty-child-takes-redirected-handles.md) | Terminal      | Windows  | Declined             |
| [A folder that SYSTEM can't open can't be renamed](windows/folder-rename-needs-system.md)                                  | Files         | Windows  | Not reported         |

### macOS itself

| Issue                                                                                                    | Area     | Platform | State                |
| -------------------------------------------------------------------------------------------------------- | -------- | -------- | -------------------- |
| [A LaunchAgent can't be loaded right after it was removed](macos/launchd-bootstrap-after-bootout.md)     | Service  | macOS    | Fixed, newer version |
| [Opening several terminals at once can fail with an unknown error](macos/ptmx-returns-internal-error.md) | Terminal | macOS    | Not reported         |

### PowerShell

| Issue                                                                                                      | Area          | Platform | State                |
| ---------------------------------------------------------------------------------------------------------- | ------------- | -------- | -------------------- |
| [PowerShell drops PSReadLine while a screen reader runs](powershell/no-psreadline-with-a-screen-reader.md) | Accessibility | Windows  | Fixed, newer version |
| [PowerShell can't say reliably how the last command ended](powershell/no-reliable-command-status.md)       | Terminal      | All      | Open, in part        |

### .NET

| Issue                                                                               | Area     | Platform | State                |
| ----------------------------------------------------------------------------------- | -------- | -------- | -------------------- |
| [.NET's named locks fail without TMPDIR (macOS)](dotnet/named-locks-need-tmpdir.md) | Terminal | macOS    | Fixed, newer version |

### OpenSSH

| Issue                                                                                                                 | Area       | Platform | State        |
| --------------------------------------------------------------------------------------------------------------------- | ---------- | -------- | ------------ |
| [A hidden ssh waits forever for a passphrase (Windows)](openssh/windows-hidden-ssh-waits-for-passphrase.md)           | Connection | Windows  | Not reported |
| [A refused connection is reported late and without the host (Windows)](openssh/windows-refused-connection-unnamed.md) | Connection | Windows  | Open         |
| [`ssh -G` prints lists of paths that can't be read back](openssh/config-dump-unquoted-paths.md)                       | Connection | All      | Not reported |
| [One connection can't be shared by several ssh commands (Windows)](openssh/windows-no-control-master.md)              | Connection | Windows  | Open         |
| [`ssh-keyscan` can't reach a host behind a jump host](openssh/keyscan-ignores-proxyjump.md)                           | Connection | All      | Open         |

### libghostty-vt, the daemon's terminal emulator

| Issue                                                                                                              | Area     | Platform | State        |
| ------------------------------------------------------------------------------------------------------------------ | -------- | -------- | ------------ |
| [The formatter can't read the history behind a full-screen program](libghostty-vt/formatter-active-screen-only.md) | Terminal | All      | Open         |
| [The library doesn't say that a program erased the scrollback](libghostty-vt/erased-scrollback-not-reported.md)    | Terminal | All      | Not reported |
| [The formatter leaves out prompt marks](libghostty-vt/formatter-omits-prompt-marks.md)                             | Terminal | All      | Not reported |
| [Two of iTerm2's sequences are ignored](libghostty-vt/iterm-marks-ignored.md)                                      | Terminal | All      | Not reported |

### OpenRC

| Issue                                                                                                                  | Area    | Platform | State        |
| ---------------------------------------------------------------------------------------------------------------------- | ------- | -------- | ------------ |
| [A service whose supervisor was killed can't be started again (OpenRC)](openrc/killed-supervisor-counts-as-started.md) | Service | Linux    | Not reported |

### wezterm, for its portable-pty crate

| Issue                                                                                            | Area     | Platform     | State         |
| ------------------------------------------------------------------------------------------------ | -------- | ------------ | ------------- |
| [portable-pty does unsafe work between fork and exec](wezterm/portable-pty-unsafe-after-fork.md) | Terminal | macOS, Linux | Open, in part |

### Rust

| Issue                                                                                                       | Area  | Platform | State |
| ----------------------------------------------------------------------------------------------------------- | ----- | -------- | ----- |
| [A static library isn't used if a dynamic one lies beside it (macOS)](rust/apple-linker-takes-the-dylib.md) | Build | macOS    | Open  |

### Git for Windows

| Issue                                                                                               | Area  | Platform | State                |
| --------------------------------------------------------------------------------------------------- | ----- | -------- | -------------------- |
| [grep crashes when it ignores case (Git for Windows)](git-for-windows/grep-aborts-ignoring-case.md) | Build | Windows  | Fixed, newer version |
| [`unzip` disappeared from Git Bash (Git for Windows)](git-for-windows/unzip-missing.md)             | Build | Windows  | Fixed, newer version |

### GitHub

| Issue                                                                                                  | Area  | Platform | State         |
| ------------------------------------------------------------------------------------------------------ | ----- | -------- | ------------- |
| [Jobs on arm64 Macs are cancelled because no runner is free](github/arm64-mac-runners-unavailable.md)  | Build | macOS    | Open          |
| [`gh` says a draft release doesn't exist when it couldn't look](github/cli-draft-release-not-found.md) | Build | All      | Open, in part |

## Adding one

Add a file when you work around something another project could fix. If it works as its makers intend and only surprised
you, add a row to the guide's appendix instead.

1. Pick the folder by where the fix belongs, not by where you noticed it.
2. Copy the shape of an existing file. **Evidence** is the part that matters most: say whether you saw it in our app,
   reproduced it without our app, or only read the source. If nobody has run the example, write that.
3. Search upstream and write down the state with the date. "No report found" is an answer too.
4. Link to source by tag or commit, never by branch: line numbers move.
5. Name the test that guards our workaround, and what must happen before it can go.
6. Add the file to the index above. If a rule has to be remembered while coding, put one line in `CLAUDE.md` with a link.
7. When a dependency is upgraded, look through its folder: some workarounds may go.
