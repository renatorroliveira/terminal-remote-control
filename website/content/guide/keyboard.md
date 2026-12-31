---
title: 'Keyboard shortcuts'
description: 'Every TRC shortcut on macOS, Windows and Linux, how to move around the window without a mouse, and how to change a shortcut.'
weight: 100
---

Every function in TRC works from the keyboard, and the terminal never traps focus. The window has three regions: the
sidebar (sessions and hosts), the terminal, and the status bar at the bottom.

Accessibility help lists the shortcuts for where you are, then those that work everywhere, with the keys each command
has now: press Option-F1 on macOS, Alt+F1 on Windows or Ctrl+Shift+F1 on Linux.

## Regions

Command-F6 moves to the next region and Shift-Command-F6 to the previous one; on Windows and Linux, Ctrl+F6 and
Ctrl+Shift+F6. They always leave the terminal. Moving to a region puts you back where you were in it, and a hidden
sidebar is skipped.

"Plain F6 moves between regions", in [Settings](settings.md#keyboard), lets F6 and Shift-F6 do the same. It is off at
first because programs such as htop and mc use F6.

Control-Command-S (macOS) or Ctrl+Shift+S hides the sidebar and shows it again. In a window up to 800 pixels wide, which
includes a wider one you have zoomed in, the sidebar is a panel over the terminal: the same shortcut, or the Sessions
and hosts button, opens and closes it.

## Tab focus mode

The terminal normally sends Tab to the shell. With Tab focus mode on, Tab and Shift-Tab leave the terminal as in any
other field. Turn it on and off with Shift-Command-M, or Ctrl+Shift+M on Windows and Linux. The status bar shows the
mode, and TRC says which way Tab goes. TRC keeps your choice for the next launch; it is the same switch as "Tab moves
focus out of the terminal" in [Settings](settings.md#keyboard).

## Send next key

After Shift-Command-K, or Ctrl+Shift+K on Windows and Linux, the next key you press goes to the program, even if it is
one of TRC's shortcuts. Use it, for example, to send Ctrl+Tab or Alt+F4 to a program.

## Command palette

Press Shift-Command-P, or Ctrl+Shift+P. Type part of a name, then press Return (Enter). The palette lists every command
with its shortcut, every host action (connect, disconnect, new session), the open session's actions, the screen-reader
modes and every session to open. Escape clears what you typed, and with nothing typed it closes the palette.

## Go to session

Press Command-P, or Ctrl+Shift+G, for a list of every session on every host. Type part of a session's name, its host or
what runs in it; TRC says how many sessions match. Return (Enter) opens the first match, and Down Arrow goes on to the
others. Escape goes back.

Shift-Command with the right bracket goes to the next session in the list, and with the left bracket to the previous
one; on Windows and Linux, Ctrl+Tab and Ctrl+Shift+Tab do.

## Status bar

The status bar shows the open session's host and its connection, and the daemon version on that host. After a command it
shows how the last one ended, and for a few seconds "Bell" when the session rang the bell. It says "Size set by another
client" while [another computer](how-to/two-computers.md) has set the session's size. Its controls are the "Tab moves
focus" and "Mute output" switches, and the Notifications button, which says how many notifications wait.

Mute output stops TRC speaking the open session's output, as Shift-Command-A or Ctrl+Shift+A does. It counts for that
session until you turn it off or quit TRC.

## Notifications

Shift-Command-N, or Ctrl+Shift+N, opens the list of notifications, newest first, each with its time. Connection failures
and lost connections stay there until you dismiss them, including failures while connecting at launch. Dismiss removes
one, and Clear all removes every one. TRC also says when a host connects, reconnects or loses its connection.

## Menus

- **On macOS,** the menu bar has Terminal Remote Control, Session, Edit, View, Terminal, Window and Help.
- **On Windows,** the menu bar in the window has File, Edit, View, Terminal and Help. Press Alt alone to move to it,
  from the terminal too. F10 also does, outside the terminal.
- **On Linux,** the same menus are behind the Menu button, at the top left of the window. Click it, or press F10 when
  focus is outside the terminal; from the terminal, press Ctrl+F6 first. Drag the window by the strip beside the button.

Session (File on Windows and Linux) has the commands for sessions. View has the command palette, notifications, the
sidebar, the regions, the theme, the window's zoom and full screen. Terminal has Tab focus mode, Send next key, mute,
links, review mode, Find, the commands for [moving between commands](commands.md) and the text size. Settings is under
Terminal Remote Control on macOS and under File elsewhere.

The menus show the shortcuts that use Command on macOS, and those that use Ctrl with a letter, a digit or a mark on
Windows and Linux. The others, such as those on function keys, work the same, though the menus leave them out.

## All shortcuts

<!-- shortcuts:start -->

### Moving around

| Action                   | macOS             | Windows        | Linux          |
| ------------------------ | ----------------- | -------------- | -------------- |
| Next region              | Command-F6        | Ctrl+F6        | Ctrl+F6        |
| Previous region          | Shift-Command-F6  | Ctrl+Shift+F6  | Ctrl+Shift+F6  |
| Show command palette     | Shift-Command-P   | Ctrl+Shift+P   | Ctrl+Shift+P   |
| Go to session            | Command-P         | Ctrl+Shift+G   | Ctrl+Shift+G   |
| Show or hide the sidebar | Control-Command-S | Ctrl+Shift+S   | Ctrl+Shift+S   |
| Show notifications       | Shift-Command-N   | Ctrl+Shift+N   | Ctrl+Shift+N   |
| Settings                 | Command-, (comma) | Ctrl+, (comma) | Ctrl+, (comma) |

### Sessions

| Action                                          | macOS                           | Windows          | Linux            |
| ----------------------------------------------- | ------------------------------- | ---------------- | ---------------- |
| New session                                     | Command-T                       | Ctrl+Shift+T     | Ctrl+Shift+T     |
| New session with options                        | Shift-Command-T                 | Ctrl+Shift+Space | Ctrl+Shift+Space |
| Next session                                    | Shift-Command-] (right bracket) | Ctrl+Tab         | Ctrl+Tab         |
| Previous session                                | Shift-Command-[ (left bracket)  | Ctrl+Shift+Tab   | Ctrl+Shift+Tab   |
| Rename the focused session in the Sessions list | F2                              | F2               | F2               |
| Close session                                   | Command-W                       | Ctrl+Shift+W     | Ctrl+Shift+W     |
| Quit and Stop All Sessions                      | None                            | None             | None             |

### In the terminal

| Action                    | macOS           | Windows      | Linux         |
| ------------------------- | --------------- | ------------ | ------------- |
| Review mode               | Option-F2       | Alt+F2       | Ctrl+Shift+F2 |
| Find                      | Command-F       | Ctrl+Shift+F | Ctrl+Shift+F  |
| List links                | Shift-Command-O | Ctrl+Shift+O | Ctrl+Shift+O  |
| Clear scrollback          | Command-K       | Ctrl+Shift+L | Ctrl+Shift+L  |
| Tab moves focus           | Shift-Command-M | Ctrl+Shift+M | Ctrl+Shift+M  |
| Send next key to terminal | Shift-Command-K | Ctrl+Shift+K | Ctrl+Shift+K  |
| Mute output announcements | Shift-Command-A | Ctrl+Shift+A | Ctrl+Shift+A  |

### Commands you ran

| Action                     | macOS                     | Windows             | Linux               |
| -------------------------- | ------------------------- | ------------------- | ------------------- |
| Previous command           | Option-Command-Up Arrow   | Ctrl+Up Arrow       | Ctrl+Up Arrow       |
| Next command               | Option-Command-Down Arrow | Ctrl+Down Arrow     | Ctrl+Down Arrow     |
| Read last command output   | Option-Command-R          | Ctrl+Shift+R        | Ctrl+Shift+R        |
| Select last command output | Option-Command-A          | Ctrl+Shift+Up Arrow | Ctrl+Shift+Up Arrow |
| Copy last command output   | Option-Command-C          | Ctrl+Shift+Y        | Ctrl+Shift+Y        |

### Text size

| Action                     | macOS                   | Windows              | Linux                |
| -------------------------- | ----------------------- | -------------------- | -------------------- |
| Bigger terminal text       | Command-= (equals sign) | Ctrl+= (equals sign) | Ctrl+= (equals sign) |
| Smaller terminal text      | Command-- (minus sign)  | Ctrl+- (minus sign)  | Ctrl+- (minus sign)  |
| Default terminal text size | Command-0               | Ctrl+Shift+0         | Ctrl+Shift+0         |

### Help

| Action             | macOS     | Windows | Linux         |
| ------------------ | --------- | ------- | ------------- |
| Accessibility help | Option-F1 | Alt+F1  | Ctrl+Shift+F1 |
| User guide         | None      | None    | None          |

<!-- shortcuts:end -->

## Other keys

These keys and gestures aren't commands, so Settings can't change them, apart from F2.

### In the session list

| Action                          | macOS                                                     | Windows and Linux                                         |
| ------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| Move through hosts and sessions | Up and Down Arrow, Home, End, or type the start of a name | Up and Down Arrow, Home, End, or type the start of a name |
| Expand or collapse a host       | Right or Left Arrow, Return, or click its name            | Right or Left Arrow, Enter, or click its name             |
| Go from a session to its host   | Left Arrow                                                | Left Arrow                                                |
| Open a session                  | Return, Space or click                                    | Enter, Space or click                                     |
| Rename a session                | F2                                                        | F2                                                        |
| A session's or host's actions   | Shift-F10, the Menu key, Control-click or right-click     | Shift+F10, the Menu key or right-click                    |
| Move a session up or down       | Move up and Move down in its actions, or drag it          | Move up and Move down in its actions, or drag it          |

The session list is one stop for Tab. Moving through it doesn't switch sessions.

### In the terminal and review mode

| Action                                 | macOS                                                 | Windows and Linux                      |
| -------------------------------------- | ----------------------------------------------------- | -------------------------------------- |
| Scroll a page up or down               | Shift-Page Up, Shift-Page Down                        | Shift+Page Up, Shift+Page Down         |
| Copy the selection                     | Command-C                                             | Ctrl+Shift+C or Ctrl+Insert            |
| Paste                                  | Command-V                                             | Ctrl+Shift+V or Shift+Insert           |
| Paste the PRIMARY selection            | None                                                  | Middle click, on Linux                 |
| Open the terminal's menu               | Shift-F10, the Menu key, Control-click or right-click | Shift+F10, the Menu key or right-click |
| Open the link under the pointer        | Command-click                                         | Ctrl+click                             |
| Look up the selected word              | Control-Command-D                                     | None                                   |
| Select while a program uses the mouse  | None; use review mode                                 | Shift with a drag                      |
| Go to the start or end, in review mode | Command-Up Arrow, Command-Down Arrow                  | Ctrl+Home, Ctrl+End                    |
| Select text, in review mode            | Shift with the arrow keys                             | Shift with the arrow keys              |
| Close review mode                      | Escape                                                | Escape                                 |

### In Find, dialogs and lists

| Action                                     | macOS                | Windows and Linux  |
| ------------------------------------------ | -------------------- | ------------------ |
| Previous match, next match, in Find        | Return, Shift-Return | Enter, Shift+Enter |
| Pick a suggested host, in New host         | Down Arrow, Return   | Down Arrow, Enter  |
| Open the chosen link, in the list of links | Return               | Enter              |
| Close Find, a dialog, a menu or Settings   | Escape               | Escape             |

Closing a dialog returns focus to where it was.

### The window and the sidebar

| Action                                          | macOS                                   | Windows and Linux                        |
| ----------------------------------------------- | --------------------------------------- | ---------------------------------------- |
| Zoom the whole window in                        | Control-Command-= (equals sign)         | View, then Zoom In                       |
| Zoom the whole window out                       | Control-Command-- (minus sign)          | View, then Zoom Out                      |
| Return the window to its actual size            | Control-Command-0                       | View, then Actual Size                   |
| Full screen                                     | Control-Command-F                       | View, then Full Screen                   |
| Make the sidebar narrower or wider, on its edge | Left and Right Arrow, 10 pixels a press | Left and Right Arrow, 10 pixels a press  |
| Narrowest or widest sidebar, on its edge        | Home, End                               | Home, End                                |
| Hide or show the sidebar, on its edge           | Return                                  | Enter                                    |
| Move to the menus                               | Control-F2, macOS' own shortcut         | Alt on Windows; F10 outside the terminal |
| Close the window and quit TRC                   | Command-Q                               | Alt+F4                                   |

The sidebar's edge, between the sidebar and the terminal, takes focus with Tab, as "Sidebar width". You can also drag
it. Quitting leaves your sessions running.

## Changing a shortcut

1. Open [Settings](settings.md) with Command-, (comma) or Ctrl+, (comma) and choose Keyboard. The Shortcuts table lists
   every command, with a Change and a Reset button for each.
2. Choose Change, then press the new shortcut. It works at once, and the menus, the command palette and accessibility
   help show it. Escape keeps the shortcut you had.
3. Reset gives a command its default back.

A few commands, such as User guide and Quit and Stop All Sessions, start without a shortcut; Change gives them one.

### On other keyboard layouts

From version 0.11, a shortcut's letter is the one your key types, so on AZERTY, QWERTZ or Dvorak you press the key with
that letter on it. The rest works like this:

- On Linux, if you use two layouts with Latin letters, TRC learns which one is in use as you type. Until you type a
  letter that the other layout has on another key, or not at all, a shortcut with a punctuation key can count as the
  letter the other layout has there.
- A digit or a mark, such as a bracket, is the key that types it by itself. A key that types a plus sign by itself
  counts as `=`, which makes the terminal's text bigger, unless it is one of the keys 1 to 0 and you press it with Ctrl.
- If no key types a digit or mark by itself, it is the key in its place on a US keyboard. On AZERTY, for example, 0 is
  the key with à and 0 on it. On German, Spanish and Italian keyboards, Shift+Command+] is Shift+Command with the plus
  key.
- On a layout without Latin letters, such as Cyrillic, Greek or Arabic, a letter is the key in its place on your Latin
  layout, or else on a US keyboard.
- Ctrl with one of the keys 1 to 0 always counts as the digit, so on AZERTY Ctrl with the 6 and minus key doesn't make
  the text smaller. Ctrl with the key to the right of 0 does.
- Some layouts have no key for a mark: Turkish has none for `=` without Shift, Bépo none for brackets nor for Ctrl with
  the minus sign, and German none for `/`. The `\` key of a Norwegian keyboard counts as `=`, but not with Ctrl alone,
  which goes to the program. Choose another shortcut with Change, or use the command palette.

Earlier versions go by where a key is on a US keyboard throughout. If you changed a shortcut there on another layout,
the table shows the letter it now needs; record it again with Change if you prefer the old key.

### What TRC refuses

When TRC can't take a shortcut, it says why and waits for another. On every system it refuses:

- a shortcut that another command has, F6 included while "Plain F6 moves between regions" is on;
- a key alone or with Shift alone, unless it is a function key, as those type.

The rest depends on the system, as each has keys of its own that a shell, a screen reader or the desktop needs.

### Refused on macOS

- Control with a letter, a digit, a bracket (`[` or `]`), a slash, a backslash or Space, without Command: the shell uses
  them. Control-M is Return and Control-I is Tab, for example.
- Control with Option: VoiceOver uses them.
- Option with any key but a function key, unless Command is held too: it types characters.
- What macOS uses: Command-Tab with or without Shift, Command-Space, Control-Space, Command with the grave accent,
  Command-F5, Option-Command-F5, Control-F1 to Control-F8, Shift-Command-3 to Shift-Command-5, Control-Command-Q and
  Option-Command-D.
- What macOS Zoom uses: Option-Command with 8, the equals sign or the minus sign.
- The menus' own: Command with Z, X, C, V, A, H, M or Q, Shift-Command-Z, Option-Command-H, Control-Command-F,
  Control-Command-D, and Control-Command with 0, the equals sign or the minus sign.

### Refused on Windows

- Ctrl with a letter, a digit, a bracket (`[` or `]`), a slash, a backslash or Space, without Shift, and Ctrl+Shift with
  2, 6 or the minus sign: the shell uses them.
- Alt with a letter, a digit or a mark: it is the shell's Meta key, and opens menus outside the terminal.
- Ctrl with Alt: it types characters with AltGr on many keyboards, and Magnifier uses it.
- The Windows key.
- What Windows uses: Alt+F4, Alt+Space, Alt+Tab with or without Shift, Alt+Esc, Ctrl+Esc, Ctrl+Shift+Esc, F10 and
  Shift+F10.
- Alt+Shift+B and Alt+Shift+C, which are Voice Access's for the microphone.
- Ctrl+Shift+C and Ctrl+Shift+V, for copy and paste.

### Refused on Linux

- What the shell uses with Ctrl and with Alt, as on Windows.
- Ctrl with Alt: it types characters on many keyboards, and the desktop switches workspaces and consoles with it.
- The Super key.
- What GNOME and KDE Plasma use: Alt+F1 to Alt+F8, Alt+F10, Alt+Space, Alt+Tab and Alt+Esc with or without Shift,
  Alt+Shift+F2, Alt+Shift+F6, Ctrl+F1 to Ctrl+F4, Ctrl+F7, Ctrl+F9, Ctrl+F10 and Ctrl+F12.
- F10 and Shift+F10, for menus, and Ctrl+Shift+U, with which IBus enters a character by its code.
- Ctrl+Shift+C and Ctrl+Shift+V, for copy and paste.

## Why Windows and Linux use Ctrl+Shift

A terminal needs Ctrl with a letter for the program: Ctrl+C interrupts, Ctrl+M is Enter and Ctrl+W deletes a word in the
shell and is vim's window key. So the shortcuts that use Command on a Mac use Ctrl+Shift, as Windows Terminal's do. That
is why closing a session takes Ctrl+Shift+W, as closing a tab does in Windows Terminal.

On Linux two shortcuts differ from those on Windows, because GNOME and KDE take Alt+F1 and Alt+F2: accessibility help is
Ctrl+Shift+F1 and review mode Ctrl+Shift+F2.
