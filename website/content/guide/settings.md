---
title: 'Settings'
description: 'Every TRC setting with its default and what it does, themes and text size, and the config.json file that keeps your settings.'
weight: 110
---

Press Command-, (comma) on macOS, or Ctrl+, (comma) on Windows and Linux, to open Settings. The Settings button at the
bottom of the sidebar opens it too, as do the command palette and the menu: Terminal Remote Control, then Settings, on
macOS, and File, then Settings, elsewhere.

Settings shows in the terminal's place. It has a list of sections, with the Search settings field above it. Choose a
section to see its settings, or type in Search settings to show the settings of every section whose name or description
holds what you type; the line under the field says how many are shown.

Every change applies at once and is kept. Close, or Escape, returns to where you were; with text in Search settings,
Escape clears it first. Opening a session shows its terminal again. If TRC can't save a change, it says so and puts the
setting back.

## Appearance

These change how the window and the terminal look. [Themes, text size and spacing](#themes-text-size-and-spacing) says
more.

| Setting                  | Default            | What it does                                                                                                                                             |
| ------------------------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme                    | Midnight           | Midnight, System, Light, Dark, High contrast light or High contrast dark                                                                                 |
| Minimum text contrast    | 4.5 to 1 (WCAG AA) | Adjusts the colors programs choose to keep at least this contrast; the other choice is 7 to 1 (WCAG AAA). Text a program prints as dim can stay below it |
| Text size, percent       | 100                | The terminal's text, from 50 to 200 in steps of 10                                                                                                       |
| Line height              | 1                  | The height of the terminal's rows, from 1 to 2                                                                                                           |
| Letter spacing, pixels   | 0                  | Extra space between the terminal's columns, from 0 to 4                                                                                                  |
| Cursor shape             | Block              | Block, Bar or Underline                                                                                                                                  |
| Bar cursor width, pixels | 2                  | How thick a bar cursor is, from 1 to 6                                                                                                                   |
| Blinking cursor          | Off                | Stops after 5 seconds without typing, and never blinks while your system reduces motion                                                                  |
| Sidebar width, pixels    | 400                | From 300 to 800                                                                                                                                          |

## Speech and announcements

These decide what TRC says to a screen reader. See [Accessibility](accessibility.md#spoken-output).

| Setting                                    | Default   | What it does                                                                                                            |
| ------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| Screen-reader mode                         | Automatic | Speaks new output. Automatic turns on when a screen reader or other assistive technology is in use; On and Off force it |
| Announcements                              | Detailed  | Brief leaves out the steps of connecting to a host                                                                      |
| Shortcut hint on the terminal              | On        | Your screen reader reads the accessibility help shortcut after the terminal's name                                      |
| Lines a second before output is summarized | 20        | Above this, from 5 to 100, TRC stops reading line by line and says how many lines arrived                               |

## Sound

Sound cues are short tones beside an announcement or something TRC shows, so nothing depends on hearing them.
[Accessibility](accessibility.md#sound-cues) lists them.

| Setting                   | Default | What it does                                                                                           |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| Sound cues                | Off     | Short tones for the bell, a host connecting, a lost or failed connection, and typing that was not sent |
| Sound cue volume, percent | 50      | From 0 to 100. Changing it plays the bell tone                                                         |

## Keyboard

[Keyboard shortcuts](keyboard.md) explains these.

| Setting                             | Default           | What it does                                                                                                                                     |
| ----------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tab moves focus out of the terminal | Off               | Tab focus mode. Its shortcut and the status bar's switch change the same setting, which TRC keeps for the next launch                            |
| Plain F6 moves between regions      | Off               | F6 goes to the next region and Shift-F6 back. Programs such as htop and mc then don't get them                                                   |
| Ctrl+C copies when text is selected | Off               | Windows and Linux only. Off, Ctrl+C always interrupts, even with a selection you may not see                                                     |
| Shortcuts                           | Each system's own | Every command's shortcut. Change records a new one, and Reset gives the default back. See [Changing a shortcut](keyboard.md#changing-a-shortcut) |

## Sessions

| Setting                               | Default         | What it does                                                                                               |
| ------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------- |
| New sessions start in                 | The home folder | For the New session command: the home folder, or the open session's folder                                 |
| Scrollback lines                      | 10,000          | What each session created from now on keeps, from 1,000 to 100,000 in steps of 1,000                       |
| Seconds Stop waits before forcing     | 5               | How long Stop gives a program to end by itself, from 1 to 60                                               |
| Close sessions that exit cleanly      | On              | A session that ends with code 0 leaves the list. One that exits with another code or a signal always stays |
| Ask before pasting more than one line | On              | Shows the text and asks first. See [Pasting several lines](terminal.md#pasting-several-lines)              |

## Commands

These need [shell integration](commands.md), and are about the open session.

| Setting                       | Default | What it does                                                   |
| ----------------------------- | ------- | -------------------------------------------------------------- |
| Announce failed commands      | On      | Says that a command failed and its exit code, after its output |
| Sound when a command succeeds | Off     | Plays while sound cues are on                                  |
| Sound when a command fails    | On      | Plays while sound cues are on                                  |

## Background sessions

These are about sessions that aren't open. "Notify" posts a notification from macOS, Windows or your Linux desktop. See
[Background sessions](background-sessions.md).

| Setting                                 | Default | What it does                                                                                     |
| --------------------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| Seconds before a command counts as long | 10      | A command that finishes after this long is an event, from 1 to 3,600. It needs shell integration |
| Announce a bell                         | On      | Says that a session's program rang the bell                                                      |
| Notify of a bell                        | Off     | Posts a notification for it. Choosing it opens the session                                       |
| Announce a session that ends            | On      | Says that a session's process ended                                                              |
| Notify of a session that ends           | Off     | Posts a notification for it                                                                      |
| Announce a long command that finishes   | On      | Says that a long command finished, with its exit code                                            |
| Notify of a long command that finishes  | Off     | Posts a notification for it                                                                      |

## Hosts

Each of these has one choice for every host you added, and one for This computer.

| Setting                                   | Default                | What it does                                                                                                                                             |
| ----------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default shell                             | The host's own default | What a new session starts in when you don't choose a shell. Connect a host to choose among the shells it has                                             |
| Programs may write the clipboard (OSC 52) | Off                    | Lets the host's programs put text on your clipboard. A screen reader says each time one does; nothing on the screen shows it. Programs can never read it |
| Shell integration                         | On                     | Marks each prompt and command in bash, zsh, fish and PowerShell. A change applies when a shell next starts                                               |

The host's own default is your login shell, or on Windows PowerShell 7 when it is installed and Windows PowerShell
otherwise. If the shell you chose is gone from the host, TRC starts its own default and says so.

## Themes, text size and spacing

### Themes

Pick one in Settings, or in the View menu under Theme, where System is called Match System.

- **Midnight,** the default, is a high-contrast theme: light text and green lines on black.
- **System** follows your system's light or dark appearance, and its contrast setting.
- **Light, Dark, High contrast light and High contrast dark** stay as they are, whatever your system shows.

What TRC follows on each system:

| Your system's setting    | macOS                                    | Windows                                                                                                               | Linux                                              |
| ------------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Light or dark appearance | With the System theme                    | With the System theme                                                                                                 | With the System theme                              |
| More contrast            | Increase contrast, with the System theme | A contrast theme gives the sidebar and the dialogs its own colors; with the System theme, the terminal takes them too | The desktop's High Contrast, with the System theme |
| Less motion              | Reduce motion, with every theme          | Animation effects turned off, with every theme                                                                        | Reduced Animation, with every theme                |

With less motion, TRC plays no animation and the cursor never blinks. On Linux, GNOME's Large Text setting also makes
the whole window larger.

### Text size and window zoom

| Action                     | macOS                           | Windows and Linux      |
| -------------------------- | ------------------------------- | ---------------------- |
| Bigger terminal text       | Command-= (equals sign)         | Ctrl+= (equals sign)   |
| Smaller terminal text      | Command-- (minus sign)          | Ctrl+- (minus sign)    |
| Default terminal text size | Command-0                       | Ctrl+Shift+0           |
| Zoom the whole window in   | Control-Command-= (equals sign) | View, then Zoom In     |
| Zoom the whole window out  | Control-Command-- (minus sign)  | View, then Zoom Out    |
| The window's actual size   | Control-Command-0               | View, then Actual Size |

The terminal's text changes in steps of 10%, from 50% to 200%, also from the Terminal menu. Every session follows and
resizes to fit, and TRC says the new size and remembers it. Zooming the window scales everything in it, sidebar
included. On macOS, Option-Command with the equals sign or the minus sign stays Zoom's own.

### Cursor and spacing

The cursor is a block that doesn't blink, and an outline while the terminal doesn't have focus. Programs can change its
shape and stop the blinking, but not start it. Line height and letter spacing apply to the terminal and don't change the
rest of the window.

### Sidebar width

Drag the sidebar's edge, between 300 and 800 pixels. Or move focus to the edge with Tab and use Left and Right (10
pixels a press), Home (narrowest) and End (widest); Return (Enter) hides the sidebar and shows it again. You can also
type the width in Settings, under Appearance. TRC remembers the width and whether the sidebar is hidden.

## The settings file

TRC keeps your settings in `config.json` in the TRC home: `~/.trc` on macOS and Linux, and `%USERPROFILE%\.trc` on
Windows, or the folder `TRC_HOME` names. See [Files and folders](files.md). Edit it while the app is closed. A key you
leave out has its default, and a value TRC can't use falls back to its default. Before TRC then changes the file, it
saves a copy of what you wrote, such as `config.unusable-1.json`. It drops keys it doesn't know the next time it saves.
This file, for Windows or Linux, sets a theme, bigger text, wider rows, a thick bar cursor, spoken output and a shortcut
for Find:

```json
{
    "theme": "hc-dark",
    "terminalZoom": 150,
    "terminalAppearance": { "lineHeight": 1.3, "cursorStyle": "bar", "cursorWidth": 4 },
    "screenReaderMode": "on",
    "shortcuts": { "terminal.find": "Ctrl+Shift+J" }
}
```

| Key                                | Setting                                    | Default        | Allowed values                                                           |
| ---------------------------------- | ------------------------------------------ | -------------- | ------------------------------------------------------------------------ |
| `theme`                            | Theme                                      | `"midnight"`   | `"midnight"`, `"system"`, `"light"`, `"dark"`, `"hc-light"`, `"hc-dark"` |
| `minimumContrast`                  | Minimum text contrast                      | `4.5`          | `4.5` or `7`                                                             |
| `terminalZoom`                     | Text size, percent                         | `100`          | 50 to 200, a multiple of 10                                              |
| `terminalAppearance`               | The next five, in one object               | Their defaults | An object with any of the next five keys                                 |
| `terminalAppearance.lineHeight`    | Line height                                | `1`            | A number from 1 to 2                                                     |
| `terminalAppearance.letterSpacing` | Letter spacing, pixels                     | `0`            | A number from 0 to 4                                                     |
| `terminalAppearance.cursorStyle`   | Cursor shape                               | `"block"`      | `"block"`, `"bar"`, `"underline"`                                        |
| `terminalAppearance.cursorWidth`   | Bar cursor width, pixels                   | `2`            | A whole number from 1 to 6                                               |
| `terminalAppearance.cursorBlink`   | Blinking cursor                            | `false`        | `true` or `false`                                                        |
| `sidebarWidth`                     | Sidebar width, pixels                      | `400`          | A whole number from 300 to 800                                           |
| `sidebarCollapsed`                 | Whether the sidebar is hidden              | `false`        | `true` or `false`                                                        |
| `screenReaderMode`                 | Screen-reader mode                         | `"auto"`       | `"auto"`, `"on"`, `"off"`                                                |
| `verbosity`                        | Announcements                              | `"detailed"`   | `"detailed"`, `"brief"`                                                  |
| `hints`                            | Shortcut hint on the terminal              | `true`         | `true` or `false`                                                        |
| `floodThreshold`                   | Lines a second before output is summarized | `20`           | A whole number from 5 to 100                                             |
| `audioCues`                        | Sound cues                                 | `false`        | `true` or `false`                                                        |
| `audioVolume`                      | Sound cue volume, percent                  | `50`           | A whole number from 0 to 100                                             |
| `tabFocusMode`                     | Tab moves focus out of the terminal        | `false`        | `true` or `false`                                                        |
| `plainF6`                          | Plain F6 moves between regions             | `false`        | `true` or `false`                                                        |
| `ctrlCCopies`                      | Ctrl+C copies when text is selected        | `false`        | `true` or `false`; no effect on macOS                                    |
| `shortcuts`                        | Shortcuts                                  | `{}`           | An object of commands and keys; see below                                |
| `newSessionFolder`                 | New sessions start in                      | `"home"`       | `"home"`, `"open-session"`                                               |
| `scrollbackLines`                  | Scrollback lines                           | `10000`        | A whole number from 1000 to 100000                                       |
| `stopGraceSeconds`                 | Seconds Stop waits before forcing          | `5`            | A whole number from 1 to 60                                              |
| `autoClose`                        | Close sessions that exit cleanly           | `true`         | `true` or `false`                                                        |
| `pasteConfirmation`                | Ask before pasting more than one line      | `true`         | `true` or `false`                                                        |
| `announceFailedCommands`           | Announce failed commands                   | `true`         | `true` or `false`                                                        |
| `commandSucceededCue`              | Sound when a command succeeds              | `false`        | `true` or `false`                                                        |
| `commandFailedCue`                 | Sound when a command fails                 | `true`         | `true` or `false`                                                        |
| `longCommandSeconds`               | Seconds before a command counts as long    | `10`           | A whole number from 1 to 3600                                            |
| `announceBackgroundBell`           | Announce a bell                            | `true`         | `true` or `false`                                                        |
| `notifyBackgroundBell`             | Notify of a bell                           | `false`        | `true` or `false`                                                        |
| `announceBackgroundEnd`            | Announce a session that ends               | `true`         | `true` or `false`                                                        |
| `notifyBackgroundEnd`              | Notify of a session that ends              | `false`        | `true` or `false`                                                        |
| `announceBackgroundCommand`        | Announce a long command that finishes      | `true`         | `true` or `false`                                                        |
| `notifyBackgroundCommand`          | Notify of a long command that finishes     | `false`        | `true` or `false`                                                        |
| `quitNoticeShown`                  | Whether the first-quit message was shown   | `false`        | `true` or `false`                                                        |

### Shortcuts in the settings file

`shortcuts` holds only the shortcuts you changed, each as a command's name and its keys. Write the keys with `+` between
them, such as `Shift+Cmd+J` or `Ctrl+Shift+J`. The modifiers are `Ctrl`, `Shift`, `Cmd`, and `Option` or `Alt`, which
mean the same key. The key itself is a letter, a digit, a mark, `F1` to `F24`, or one of `Up`, `Down`, `Left`, `Right`,
`Home`, `End`, `PageUp`, `PageDown`, `Enter`, `Tab`, `Space`, `Escape`, `Backspace`, `Delete` and `Menu`. A shortcut
[TRC refuses](keyboard.md#what-trc-refuses) leaves the command its default.

The commands' names are:

- Moving around: `region.next`, `region.previous`, `palette.show`, `sidebar.toggle`, `notifications.show`,
  `settings.show`, `help.accessibility`, `help.userGuide`.
- Sessions: `session.new`, `session.newWithOptions`, `session.next`, `session.previous`, `session.close`,
  `session.rename`, `session.quickSwitch`, `app.quitAndStopAll`.
- The terminal: `terminal.toggleTabFocus`, `terminal.sendNextKey`, `announcements.toggleMute`, `review.toggle`,
  `terminal.find`, `terminal.listLinks`, `terminal.clearScrollback`, `terminal.zoomIn`, `terminal.zoomOut`,
  `terminal.zoomReset`.
- Commands you ran: `command.previous`, `command.next`, `command.readOutput`, `command.selectOutput`,
  `command.copyOutput`.

### Settings kept for each host

The settings under Hosts are in `hosts.json`, beside `config.json`, in each host's entry. [Files and folders](files.md)
shows the whole file.

| Key                    | Setting                                   | Default                  | Allowed values                             |
| ---------------------- | ----------------------------------------- | ------------------------ | ------------------------------------------ |
| `defaultShell`         | Default shell                             | Left out: the host's own | An object with the shell's `id` and `name` |
| `allowClipboardWrites` | Programs may write the clipboard (OSC 52) | Left out: off            | `true` or `false`                          |
| `shellIntegrationOff`  | Shell integration, the other way around   | Left out: on             | `true` turns shell integration off         |

Set the default shell in Settings rather than by hand, as only a connected host can say which shells it has.
