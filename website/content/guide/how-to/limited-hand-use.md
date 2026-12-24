---
title: 'How to use it with limited use of your hands'
description: 'Fewer keystrokes and one key at a time in TRC: Sticky Keys, single-key shortcuts, one-handed and mouse-only use, and on-screen keyboards.'
weight: 285
---

This page is for people who type with one hand, a few fingers, a stick or a switch, who tire or hurt from typing, or who
use only a mouse or a head pointer with Terminal Remote Control (TRC). At the end you will have the commands you use
most on keys you can reach, and know how to run commands, copy output and change sessions with few presses, or none.

If speaking is easier than pressing, read [How to use it with your voice](voice-control.md) too.

## How this page was checked

Nobody has recorded a try of TRC with Sticky Keys, an on-screen keyboard, dwell clicking, a head pointer or a switch.
Automated checks cover what TRC adds itself: that shortcuts can be changed and work, that Send next key waits while you
press modifier keys one after another, and that a selection and the sidebar's width have a way without dragging.

What follows about each system is from its maker's documentation. If something differs for you, please [report
it](https://github.com/renatorroliveira/terminal-remote-control/issues).

## Settings of your system

Find your need in the first column. The others say where macOS, Windows, GNOME and KDE Plasma have it.

### One key at a time

Sticky Keys turns a combination into keys pressed one after another: Control, then Shift, then T. TRC gets the finished
combination, so every shortcut works.

| System     | Where                                                      | Faster                                                            |
| ---------- | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| macOS      | System Settings, Accessibility, Keyboard, Sticky Keys      | Its Info button can turn it on and off with five presses of Shift |
| Windows    | Settings, Accessibility, Keyboard, Sticky keys             | Shift five times                                                  |
| GNOME      | Settings, Accessibility, Typing, Sticky Keys               | Shift five times, with Enable by Keyboard on                      |
| KDE Plasma | System Settings, Accessibility, Modifier Keys, Sticky keys | "Lock sticky keys" holds a modifier until you press it again      |

### Keys pressed by accident

| System     | Setting                                                       | What it does                                     |
| ---------- | ------------------------------------------------------------- | ------------------------------------------------ |
| macOS      | Slow Keys, in Accessibility, Keyboard                         | A key counts after you hold it for a moment      |
| Windows    | Filter keys, in Accessibility, Keyboard                       | Ignores brief and repeated presses               |
| GNOME      | Slow Keys and Bounce Keys, in Accessibility, Typing           | A key counts after a hold, or not twice in a row |
| KDE Plasma | Slow keys and Bounce keys, in Accessibility, Keyboard Filters | The same                                         |

### A keyboard on the screen

| System  | Where                                                                    | Without clicking                                                              |
| ------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| macOS   | System Settings, Accessibility, Keyboard, Accessibility Keyboard         | Its Info button has Dwell: rest the pointer on a key to press it              |
| Windows | Windows+Ctrl+O, or Settings, Accessibility, Keyboard, On-screen keyboard | Its Options key has "Hover over keys", and "Scan through keys" for one switch |
| GNOME   | Settings, Accessibility, Typing, Screen Keyboard                         | Hover Click, in Accessibility, Pointing & Clicking                            |

### A switch, or keys instead of a mouse

KDE Plasma moves the pointer with the number pad, under Mouse Navigation in Accessibility.

| Need                       | macOS                                         | Windows                                       | GNOME                              |
| -------------------------- | --------------------------------------------- | --------------------------------------------- | ---------------------------------- |
| One or a few switches      | Switch Control, in Accessibility              | "Scan through keys" of the on-screen keyboard | None in its help                   |
| Move the pointer with keys | Mouse Keys, in Accessibility, Pointer Control | Mouse keys, in Accessibility, Mouse           | Mouse Keys, in Pointing & Clicking |

macOS can also move the pointer with your head: Head pointer, in Accessibility, Pointer Control.

## Settings of TRC

Open Settings with Command-, on macOS or Ctrl+, on Windows and Linux, or with the Settings button at the bottom of the
sidebar.

| Setting                                            | Value                             | Why                                                                                                                    |
| -------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Plain F6 moves between regions, in Keyboard        | On                                | One key goes from the sidebar to the terminal to the status bar. htop and mc no longer get F6                          |
| Shortcuts, in Keyboard                             | Single keys for what you use most | A function key alone can be a shortcut. See the next section                                                           |
| New sessions start in, in Sessions                 | The open session's folder         | You don't have to type your way back to the folder you work in                                                         |
| Ask before pasting more than one line, in Sessions | On, as it comes                   | A slip on Paste shows you the lines first. One line with its line break goes in without asking, and some shells run it |
| Seconds Stop waits before forcing, in Sessions     | 5, as it comes                    | This is the program's time, not yours                                                                                  |
| Sidebar width, pixels, in Appearance               | Any number from 300 to 800        | Instead of dragging the sidebar's edge                                                                                 |
| Shell integration, in Hosts                        | On, as it comes                   | One command copies or selects all of the last output                                                                   |

### Shortcuts for one hand, or one finger

In Settings, Keyboard, choose Change beside a command, then press the new key. Pressing Shift, Control, Option, Alt or
Command alone doesn't end the wait, so Sticky Keys works here too. Reset gives the default back.

A set to start from, with no modifier at all:

| Command                  | Key | What it replaces                 |
| ------------------------ | --- | -------------------------------- |
| Go to session            | F7  | Command-P or Ctrl+Shift+G        |
| Copy last command output | F8  | Option-Command-C or Ctrl+Shift+Y |
| Show command palette     | F9  | Shift-Command-P or Ctrl+Shift+P  |

Programs that use these keys, such as htop and mc, no longer get them, and neither does PowerShell on Windows, where F8
searches your history. When you need one there, give Send next key a key
as well, press it, and then the program's key. TRC refuses keys the system needs, such as F10 on Windows and Linux, and
says why.

A function key alone is the surest choice. With Control, Option or Alt, the system or TRC already uses many of them, and
TRC says so when it refuses one. It doesn't take Control with a letter alone, as those are the shell's.

On a Mac laptop, function keys need Fn, a second key. To press them alone, turn on "Use F1, F2, etc. keys as standard
function keys" in System Settings, Keyboard, Keyboard Shortcuts, Function Keys.

## Step by step

### With few keys

1. Open Terminal Remote Control and wait until "This computer" says Connected.
2. Press Command-T, or Ctrl+Shift+T on Windows and Linux. The focus is in the new terminal.
3. Type the first letters of a command and press Tab: the shell completes names of commands and files. Up Arrow brings
   back earlier commands, and in bash and zsh Control-R searches them.
4. Copy the output with one shortcut: F8 if you took the set above. Nothing has to be selected.
5. Change sessions with Go to session: type a few letters of a name or a host, then Return for the first match. That is
   shorter than walking through the sidebar.
6. Leave without closing anything. Quitting TRC, or a computer that goes to sleep, ends no session, so you don't have to set your work up again. The exception is [some Linux hosts](../sessions.md#hosts-that-end-your-programs).

To reach another computer, type it in New host as you would after `ssh` and press Return, once more if a list of
suggestions is open. That adds it, not connected yet. Shift-Tab goes to its button, and Space connects it. Next time TRC
connects to it by itself.

Two more things save keys. The command palette takes part of a name, such as "dup" for Duplicate, so no shortcut has to
be learned or reached. And a short name for a long command, in your shell's startup file, saves it every time:

```sh
alias up='cd ~/work/project && git pull && make'
```

### With only a mouse or a pointer

1. Click the + to the right of This computer, then the first item of its menu. The session opens.
2. For another computer, click New host, type it as you would after `ssh`, and click Add host. Then click the
   button at the end of its row, Connect and the host's name, which connects it. Its name appears in the session list, with a + of its own.
3. Click the letters on your on-screen keyboard. For text you have elsewhere, copy it, right-click in the terminal and
   choose Paste.
4. Scroll with the wheel. When output arrives below, a "New output below" button appears; click it to go to the end.
5. To copy, use the Terminal menu: Copy Last Command Output takes everything, with no dragging. Double-click selects one
   word. Then right-click and choose Copy.
6. Click a session in the sidebar to open it. Right-click it for Rename, Stop, Restart, Duplicate, Move up, Move down
   and Close; Move up and Move down do what dragging does.
7. Review mode, Find and the text size are in the Terminal menu. The command palette is in View, and Settings at the
   foot of the sidebar. On Linux all menus are behind the Menu button at the window's top left.

Buttons act when you release them, so you can slide off one you pressed by mistake.

### With a switch

1. On macOS, turn on Switch Control and scan the Keyboard in its panel to type, or its Pointer to click.
2. On Windows, open the on-screen keyboard with Options set to "Scan through keys".
3. Put the commands you use on function keys, as above: one key to scan to instead of three.
4. Go to session and the command palette wait for as long as you need. So does every question TRC asks.

## Keys you will use most

| Action                         | macOS            | Windows and Linux                         | With the set above |
| ------------------------------ | ---------------- | ----------------------------------------- | ------------------ |
| Next region                    | Command-F6       | Ctrl+F6                                   | F6                 |
| Go to a session by name        | Command-P        | Ctrl+Shift+G                              | F7                 |
| Copy the last command's output | Option-Command-C | Ctrl+Shift+Y                              | F8                 |
| Command palette                | Shift-Command-P  | Ctrl+Shift+P                              | F9                 |
| New session                    | Command-T        | Ctrl+Shift+T                              | Your choice        |
| Review mode                    | Option-F2        | Alt+F2 on Windows, Ctrl+Shift+F2 on Linux | Your choice        |

[Keyboard shortcuts](../keyboard.md) lists every command and every key TRC refuses.

## Problems and answers

| What happens                                                    | What to do                                                                                                                                                                                      |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TRC refuses the shortcut you press                              | It says why: another command has it, or the shell, the system or a screen reader needs it. Function keys alone are nearly all free.                                                             |
| A program doesn't get F6, F7, F8 or F9 any more                 | TRC has the key now. Use Send next key first, or Reset the shortcut.                                                                                                                            |
| In the session list, the second letter you type jumps elsewhere | Letters more than half a second apart each start a new search. Type one letter and use the arrow keys, or use Go to session, which waits.                                                       |
| A click or drag in the terminal selects nothing                 | A program such as htop or vim takes the mouse. On Windows and Linux hold Shift while you drag. On macOS, or if holding Shift is hard, open Review Mode from the Terminal menu and select there. |
| Right-click opens no menu in the terminal                       | The program takes that click as well. Hold Shift and right-click, or press Shift-F10.                                                                                                           |
| Shift and a click don't extend a selection in the terminal      | TRC doesn't do that yet. It works in review mode: click where the text starts, then hold Shift and click where it ends.                                                                         |
| Trust does nothing in the question about a host key             | It waits for one second, so that a double click can't trust a key unread. Press it again.                                                                                                       |

[Settings](../settings.md) describes every setting.
