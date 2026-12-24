---
title: 'How to use it with your voice'
description: 'Run sessions in TRC with Voice Control on a Mac or Voice Access on Windows, dictate commands safely, and know what Linux lacks.'
weight: 280
---

This page is for people who use their voice instead of a keyboard and mouse, or beside them, with Terminal Remote
Control (TRC): Voice Control and Dictation on macOS, Voice Access and voice typing on Windows. At the end you will be
able to open a session, dictate a command, check it, run it, and move between sessions by speaking.

## How this page was checked

Nobody has recorded a try of Voice Control, Voice Access or voice typing with TRC. macOS Dictation was tried by a person
in a prototype, before the first release: it put the dictated text in the terminal, and did not double it. Automated checks cover what is
under these tools: that buttons and lists have names, and that a correction made by dictation reaches the shell as the
same change, or is refused with a message.

The phrases below are Apple's and Microsoft's, from their own guides. So treat this page as a plan to try, start in a
session where a wrong command does no harm, and please [report what works and what
doesn't](https://github.com/renatorroliveira/terminal-remote-control/issues).

## What each system has

| System  | Control by voice                                                                     | Dictation alone                                                                        |
| ------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| macOS   | Voice Control, in System Settings, Accessibility. It downloads a file the first time | Dictation, in System Settings, Keyboard. It is not available while Voice Control is on |
| Windows | Voice Access, in Settings, Accessibility, Speech. It needs Windows 11 22H2 or later  | Voice typing, Windows+H. It needs an internet connection                               |
| Linux   | None in GNOME or KDE Plasma                                                          | None in GNOME or KDE Plasma                                                            |

On Linux, the help of GNOME and KDE Plasma lists no voice control and no dictation among their accessibility features.
Tools from others exist, but nobody has checked one with TRC. If your tool types text or presses keys, the shortcuts in
the last column under What to say are the ones to give it.

## Settings of macOS

| Setting and its place                                                        | Value                                          | Why                                                                                    |
| ---------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Voice Control, in Accessibility                                              | On                                             | Say "Stop listening" and "Start listening" to pause and resume it                      |
| Commands, in Voice Control: a command of your own for each shortcut you need | Action: Press Keyboard Shortcut. For TRC alone | One phrase then stops a program or opens the command palette. See the table of phrases |
| Vocabulary, in Voice Control                                                 | The names of your hosts and tools              | Dictation then writes them right                                                       |
| Auto-punctuation, in Keyboard, Dictation, if you use Dictation               | Off                                            | A period at the end of a command changes it                                            |

A command of your own in Voice Control needs a name of two or more words. Choose one you would not say while dictating.
To make one, macOS asks you to press its keys on a keyboard, so you may need someone to do that once.

Voice Control may have phrases of its own for the keys you need. Apple's help doesn't list them, but lists that users
made name "Press Return key" and "Press Escape key", and "Press Command" with a letter. Say "Show commands" to see those
your Mac has, before you make your own.

## Settings of Windows

| Setting and its place                                                 | Value                       | Why                                                                                       |
| --------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------- |
| Voice access, in Accessibility, Speech                                | On                          | Say "Voice access wake up" and "Voice access sleep" to start and pause it                 |
| Voice shortcuts: say "Open voice shortcuts"                           | Action: Press keyboard keys | One phrase for a key combination you use often. "Press Control Shift P" works without one |
| Automatic punctuation, in the settings of voice typing, if you use it | Off                         | A period at the end of a command changes it                                               |

## Settings of TRC

| Setting                                            | Value                  | Why                                                                                                                 |
| -------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Ask before pasting more than one line, in Sessions | On, as it comes        | A stop before several commands run                                                                                  |
| Close sessions that exit cleanly, in Sessions      | On, as it comes        | Fewer names on the screen                                                                                           |
| Shell integration, in Hosts                        | On, as it comes        | One phrase can then copy or select the output of the last command                                                   |
| Sidebar width, pixels, in Appearance               | 400 to 500             | Long session names fit, so you can read what to say                                                                 |
| Screen-reader mode, in Speech and announcements    | Automatic, as it comes | It may turn itself on, as your voice tool is assistive technology. Without a screen reader you hear nothing from it |

You can leave the shortcuts as they are: a phrase can press any of them, so nothing is gained by making them shorter.

## Step by step

### Open a session by voice

1. Say "Open Terminal Remote Control".
2. Wait until "This computer", the first row of the sidebar, says Connected.
3. Press the shortcut for a new session. On Windows, say "Press Control Shift T". On macOS, say the phrase you gave
   Command-T, or say "Show numbers", then "Click" and the number of the + button beside This computer. That button opens
   a menu; "New session on This computer" is its first item.

### Dictate a command, check it, run it

1. Say the command. For letters and signs that dictation gets wrong, spell: on macOS say "Spelling mode" and use the
   code words Alfa, Bravo, Charlie; on Windows say "Spell out".
2. Read the line on the screen before you run it. Dictation can add a capital letter, a space or a period, and each
   changes what a shell does. On Windows, "Lowercase that" and "No space that" change what you said last.
3. If it is wrong, say "Delete that" on Windows and say it again. TRC sends the shell the matching deletes when the text
   is at the cursor. To clear the whole line, press Control-U in bash and zsh, or Escape in PowerShell.
4. Run it by pressing Return: "Press Enter" on Windows; on macOS "Press Return key", or your own phrase if your Mac
   doesn't know that one.
5. To stop a program, press Control-C: "Press Control C" on Windows, or your phrase for it on macOS.

Dictating long commands is slow, and a small slip spoils them. Give those you use often a name you can say, in your
shell's startup file, such as `~/.bashrc` or `~/.zshrc`:

```sh
alias changes='git status'
alias tests='npm test'
```

### Add a computer by voice

1. Say "Click New host", then the computer as you would type it after `ssh`. Spell it: names of computers are seldom
   words.
2. Press Return, as above. If a list of suggestions is open, the first
   one closes it and the second adds the host.
3. The host isn't connected yet. Say "Click Connect devbox", with your host's name instead of devbox. The button is at the
   end of the host's row, so "Show numbers" and its number work too. Connected, it becomes "Disconnect
   devbox".
4. If TRC asks whether to trust the host's key, say "Click Trust" or "Click Reject".
   [Hosts](../hosts.md#trust-a-host-key) says how to check it.
5. The host is now in the session list. Say "Click New session on devbox", with your host's name, which is the + button
   beside it, then choose the first item of its menu.

### Read, copy and move around

1. Scroll with "Scroll up" and "Scroll down".
2. Copy what the last command printed with its shortcut: Option-Command-C on macOS, Ctrl+Shift+Y on Windows. No dragging
   is needed.
3. Go to another session through Go to session: press Command-P or Ctrl+Shift+G, say part of its name, and press Return
   for the first match. If nothing opens, press Down Arrow first. Or say "Show numbers", then "Click" and the number of
   its row.
4. For anything else, open the command palette with Shift-Command-P or Ctrl+Shift+P, say part of what you want, such as
   "find", and press Return for the first match. It has every command, and the actions of every host and of the open
   session.

## What to say

On macOS, make a command of your own for each key in the last column that you use and your Mac has no phrase for. The
names in the second column are suggestions.

| To do this                     | macOS                                         | Windows                              | The keys                         |
| ------------------------------ | --------------------------------------------- | ------------------------------------ | -------------------------------- |
| Run the line                   | "Press Return key", or your own: "Run it now" | "Press Enter"                        | Return                           |
| Stop a program                 | Your own: "Stop the program"                  | "Press Control C"                    | Control-C                        |
| New session                    | Your own: "New session"                       | "Press Control Shift T"              | Command-T or Ctrl+Shift+T        |
| Go to a session                | Your own: "Go to session"                     | "Press Control Shift G"              | Command-P or Ctrl+Shift+G        |
| Command palette                | Your own: "Command palette"                   | "Press Control Shift P"              | Shift-Command-P or Ctrl+Shift+P  |
| Copy the last command's output | Your own: "Copy the output"                   | "Press Control Shift Y"              | Option-Command-C or Ctrl+Shift+Y |
| Choose a button                | "Click Settings"                              | "Click Settings"                     | Tab, then Space                  |
| See what can be clicked        | "Show names" or "Show numbers"                | "Show numbers"                       | None                             |
| Point where there is no name   | "Show grid" or "Show window grid"             | "Show grid" or "Show window grid"    | None                             |
| Only commands, no typing       | "Command mode", then "Dictation mode"         | "Commands mode", then "Default mode" | None                             |
| Every phrase you can say now   | "Show commands"                               | "What can I say"                     | None                             |

Buttons with a word on them answer to that word: Settings, Add host, Restart Session. Those with an icon have a name
that says what they do and to which host, such as "New session on devbox", "Connect devbox" or "Disconnect devbox".
"Show names" shows these names on macOS. A session answers to its folder, its name and its state together, so its number
is quicker to say.

## Problems and answers

| What happens                                                 | What to do                                                                                                                                                                    |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speech becomes text in the terminal when you meant a command | Say "Command mode" on macOS or "Commands mode" on Windows before you give several commands in a row.                                                                          |
| "Edit not sent — only text at the cursor can change"         | You corrected a word further back. A terminal can change text at its cursor alone. Delete back to the word, or clear the line, and say it again.                              |
| "Edit not sent — clear the selection to type"                | Text is selected in the terminal. Click in the terminal once, then dictate.                                                                                                   |
| A command has a capital letter or a period you didn't want   | Turn off automatic punctuation, and spell the word, or give the command a name of your own as above.                                                                          |
| Two things have the same name                                | Say "Show numbers" and use the number.                                                                                                                                        |
| "Reconnecting — input not sent"                              | The connection dropped, and what you said was not kept. Wait until the host says Connected and say it again.                                                                  |
| Your voice tires                                             | Use names for long commands, the shell's history, and Copy last command output. [How to use it with limited use of your hands](limited-hand-use.md) has more ways to do less. |

[Keyboard shortcuts](../keyboard.md) lists every command you can give a phrase to.
