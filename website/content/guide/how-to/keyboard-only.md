---
title: 'How to use it with only a keyboard'
description: 'Work in TRC without a mouse on macOS, Windows and Linux: regions, menus, selecting and copying text, and macOS Full Keyboard Access.'
weight: 270
---

This page is for people who use Terminal Remote Control (TRC) without a mouse or trackpad, with no screen reader or
voice control. At the end you will be able to add a computer, run commands in a session, read and copy their output, and
reach every button, list and setting with the keyboard.

If pressing several keys at once is hard, read [How to use it with limited use of your hands](limited-hand-use.md) as
well.

## How this page was checked

A person went through the dialogs and menus that version 0.3 added with the keyboard alone, with macOS Full Keyboard
Access on. All of them could be reached and closed. What later versions added, and Windows and Linux, have automated
checks only: they press the shortcuts, move through the regions and use the dialogs and lists.

If you find a control you can't reach, or a place you can't leave, please [report
it](https://github.com/renatorroliveira/terminal-remote-control/issues). Either is a serious fault in TRC.

## How moving around works

- **Regions.** The window has three: the sidebar with sessions and hosts, the terminal, and the status bar at the
  bottom. Command-F6 on macOS, or Ctrl+F6 on Windows and Linux, goes to the next one, also from the terminal. Add Shift
  to go back. A region remembers where you were in it.
- **Within the sidebar and the status bar,** Tab and Shift-Tab go from control to control. A ring marks the one with the
  focus.
- **Lists are one stop for Tab.** In the session list, Up and Down Arrow move and Return (Enter) opens. Moving alone
  never switches the session.
- **The terminal keeps your keys,** Tab and Escape included, for the program in it. Only TRC's own shortcuts are held
  back.
- **Escape** closes a dialog, a menu, Find, review mode or Settings, and puts you back where you were.

## Settings of your system

Windows and Linux need nothing for TRC. On macOS, two settings make the rest of the system reachable too.

| Setting and its place                                                                                    | Value                | Why                                                                                           |
| -------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| macOS: Keyboard navigation, in System Settings, Keyboard                                                 | On                   | Tab and Shift-Tab move between all controls, in macOS dialogs as well                         |
| macOS: Full Keyboard Access, in System Settings, Accessibility, Keyboard                                 | On, if you want more | Adds its own highlight and commands: Tab-H lists them, and Fn-Control-F2 goes to the menu bar |
| macOS: "Use F1, F2, etc. keys as standard function keys", in Keyboard, Keyboard Shortcuts, Function Keys | On                   | Command-F6, Option-F1, Option-F2, F2 and Shift-F10 then work without holding Fn               |
| Windows: Underline access keys, in Settings, Accessibility, Keyboard                                     | On                   | Shows the letter that opens each menu                                                         |

Full Keyboard Access uses Tab for commands of its own. How that goes together with Tab in a terminal isn't recorded. If
Tab stops completing names in your shell, press Control-Option-Command-P to pause Full Keyboard Access, and again to
resume it.

## Settings of TRC

Open Settings with Command-, on macOS or Ctrl+, on Windows and Linux. The focus is in the search field: type part of a
name, or press Tab to reach the list of sections.

| Setting                                          | Value                         | Why                                                                                                    |
| ------------------------------------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Plain F6 moves between regions, in Keyboard      | On, unless you use htop or mc | F6 alone goes to the next region and Shift-F6 to the one before. Programs that use F6 no longer get it |
| Tab moves focus out of the terminal, in Keyboard | Off, as it comes              | Tab completes names in the shell. Shift-Command-M or Ctrl+Shift+M turns it on for as long as you want  |
| Shortcuts, in Keyboard                           | As they come, then your own   | Change records the next keys you press. Reset gives the default back                                   |
| Theme, in Appearance                             | One whose focus ring you see  | The ring is orange in Midnight, yellow in High contrast dark and dark blue in High contrast light      |
| Shell integration, in Hosts                      | On, as it comes               | Moving between commands and copying their output need it                                               |

In Settings, arrow keys choose among the options of a setting, Space turns a switch on and off, and Up and Down Arrow
change a number.

## Step by step

### Open a session and run a command

1. Open Terminal Remote Control. "This computer" is first in the sidebar. The first time, TRC sets it up, which takes a
   few seconds. Go on when it says Connected.
2. Press Command-T on macOS, or Ctrl+Shift+T on Windows and Linux. A session opens in your shell and the focus is in its
   terminal.
3. Type a command, such as `ssh -V`, and press Return.

### Add another computer

1. Press Command-F6 (Ctrl+F6) until the ring is in the sidebar, then Tab until it is on New host.
2. Type the host as you would after `ssh`, such as `ada@build.example.com`. If suggestions show, Down Arrow and Return
   take one. Press Return to add the host. While the suggestions are open, the first Return closes them and the second
   adds. The field empties, and the host joins the Hosts list, not connected yet.
3. Press Shift-Tab once. The focus is on the button of the host you added, "Connect" and its name. Press Space. The
   focus stays there, and once the host is connected the button is "Disconnect" and its name.
4. If TRC asks whether to trust the host's key, compare the fingerprint with one you got from its owner. Tab goes to
   Reject and Trust, and Space presses the button. Trust can be chosen a second after the question appears. Escape
   rejects.
5. Press Shift-F10 on that same button and choose New session, which moves you to its terminal. Command-T (Ctrl+Shift+T)
   opens a session on the computer of the session you have open, or on the last one you used.

The command palette can do steps 3 and 5 as well: type the host's name, and choose "Connect" or "New session on" with
that name.

### Read long output

1. Shift-Page Up and Shift-Page Down (Shift+Page Up and Shift+Page Down) scroll. On a Mac laptop they are Fn-Shift-Up
   Arrow and Fn-Shift-Down Arrow.
2. Option-Command-Up goes back to the command you ran, with its output below it; on Windows and Linux it is Ctrl+Up.
3. For a caret in the text, open review mode: Option-F2 on macOS, Alt+F2 on Windows, Ctrl+Shift+F2 on Linux. The arrow
   keys move it. Command-Up and Command-Down, or Ctrl+Home and Ctrl+End, go to the start and the end.
4. Command-F (Ctrl+Shift+F) finds text. Return goes to the match before, Shift-Return to the one after.

### Select and copy without a mouse

1. For the whole output of the last command, press Option-Command-C, or Ctrl+Shift+Y on Windows and Linux. That is all.
2. For part of it, open review mode, move to where it starts, hold Shift and move to where it ends.
3. Press Command-C, or Ctrl+Shift+C, then Escape to go back to the terminal.
4. Paste with Command-V, or Ctrl+Shift+V. When you paste more than one line, TRC shows the text and asks first.

### Switch, rename and close sessions

1. Press Command-P, or Ctrl+Shift+G, and type part of a session's name or host. Return opens the first match, and Down
   Arrow goes to the others.
2. For the next or previous session, press Shift-Command-] or Shift-Command-[, or Ctrl+Tab or Ctrl+Shift+Tab.
3. For everything else about a session, go to its row in the session list and press Shift-F10 or the Menu key: Rename,
   Stop, Restart, Duplicate, Move up, Move down and Close are there. F2 renames the session.
4. Closing a session deletes it and its output, so TRC asks first. Quitting TRC, with Command-Q or Alt+F4, ends nothing, except on [some Linux hosts](../sessions.md#hosts-that-end-your-programs).

## Keys you will use most

| Action                              | macOS                        | Windows and Linux                         |
| ----------------------------------- | ---------------------------- | ----------------------------------------- |
| Next region, previous region        | Command-F6, Shift-Command-F6 | Ctrl+F6, Ctrl+Shift+F6                    |
| Command palette, with every command | Shift-Command-P              | Ctrl+Shift+P                              |
| Shortcuts for where you are         | Option-F1                    | Alt+F1 on Windows, Ctrl+Shift+F1 on Linux |
| New session                         | Command-T                    | Ctrl+Shift+T                              |
| Go to a session by name             | Command-P                    | Ctrl+Shift+G                              |
| Actions for the row you are on      | Shift-F10 or the Menu key    | Shift+F10 or the Menu key                 |
| Review mode                         | Option-F2                    | Alt+F2 on Windows, Ctrl+Shift+F2 on Linux |
| Copy the last command's output      | Option-Command-C             | Ctrl+Shift+Y                              |
| Links on the screen, to open one    | Shift-Command-O              | Ctrl+Shift+O                              |
| Tab leaves the terminal, on and off | Shift-Command-M              | Ctrl+Shift+M                              |
| Send the next key to the program    | Shift-Command-K              | Ctrl+Shift+K                              |
| The menus                           | Control-F2                   | Alt on Windows; F10 outside the terminal  |

[Keyboard shortcuts](../keyboard.md) has them all. If you remember only one, remember the command palette: type part of
what you want, and it shows the command with its shortcut.

## Problems and answers

| What happens                                                 | What to do                                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Tab types a tab or completes a name instead of moving on     | That is the terminal. Leave it with Command-F6 (Ctrl+F6), or turn on Tab focus mode with Shift-Command-M (Ctrl+Shift+M).        |
| Tab leaves the terminal, and you wanted it in the shell      | Tab focus mode is on. The same shortcut turns it off, and the "Tab moves focus" switch in the status bar shows its state.       |
| Command-F6 or Option-F2 does nothing on a Mac laptop         | Hold Fn too, or make F1 to F12 standard function keys, as above.                                                                |
| F10 quits a program instead of opening the menus             | In the terminal, F10 is the program's. Leave the terminal first. On Windows, Alt alone reaches the menus from the terminal too. |
| A shortcut of TRC is one your program needs                  | Press Send next key, then the key. For good, give the command another shortcut in Settings, Keyboard.                           |
| Ctrl+Up doesn't move to the last command                     | The shell doesn't mark its commands, or a full-screen program is running. [Commands](../commands.md) says which shells do.      |
| Command-F6 skips the sidebar                                 | It is hidden. Control-Command-S or Ctrl+Shift+S shows it.                                                                       |
| Typing two letters in the session list goes to the wrong one | Letters more than half a second apart each start a new search. Use Go to session, which waits for you.                          |
