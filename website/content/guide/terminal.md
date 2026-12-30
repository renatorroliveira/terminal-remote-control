---
title: 'The terminal'
description: "Type, copy, paste, select and scroll in TRC's terminal on macOS, Windows and Linux, and use review mode, Find and links."
weight: 70
---

The terminal takes every key you type, including Escape, Tab and the arrow keys, and sends it to the session. TRC keeps
only its own [shortcuts](keyboard.md#all-shortcuts). On macOS the Command key belongs to the app; on Windows and Linux
most shortcuts use Ctrl+Shift, and Ctrl or Alt with a letter goes to the program.

| Action                                                                                    | macOS                                                 | Windows and Linux                                   |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------- |
| Copy the selection                                                                        | Command-C                                             | Ctrl+Shift+C or Ctrl+Insert                         |
| Paste                                                                                     | Command-V                                             | Ctrl+Shift+V or Shift+Insert                        |
| Open the terminal's menu: Copy, Paste, List Links, Clear Scrollback, and Look Up on macOS | Shift-F10, the Menu key, Control-click or right-click | Shift+F10, the Menu key or right-click              |
| Select text                                                                               | Drag                                                  | Drag                                                |
| Select a word                                                                             | Double-click                                          | Double-click                                        |
| Scroll back and forward a page                                                            | Shift-Page Up and Shift-Page Down                     | Shift+Page Up and Shift+Page Down                   |
| Clear the scrollback, on the host's disk too                                              | Command-K                                             | Ctrl+Shift+L                                        |
| Look up the selected word                                                                 | Control-Command-D, or Edit, then Look Up              | Not available                                       |
| Speak the selection                                                                       | Edit, then Speech, then Start Speaking                | Not available; use your screen reader's own command |

[Clear scrollback](restore.md#clear-scrollback) says what clearing deletes.

## Typing

- **Alt and Option.** On Windows and Linux, Alt with a letter is the shell's Meta key, such as Alt+B and Alt+F in bash,
  so in the terminal it never opens a menu. On macOS, Option types characters, as in other apps; for the shell's Meta
  key, press Escape, then the letter. Characters you type with AltGr reach the program as text.
- **Closing the window.** On Windows and Linux, Alt+F4 closes the window and Alt+Space opens its window menu, from the
  terminal too. [Send next key](keyboard.md#send-next-key) sends either to the program instead.
- **F10** goes to the program, as htop and mc use it to quit.
- **Modified keys.** Programs that ask for the kitty keyboard protocol (Claude Code, Neovim, Helix and others) receive
  modified keys such as Shift-Return and Control-Tab as distinct keys. Others receive the classic xterm codes. Where a
  chord is one of TRC's shortcuts, as Ctrl+Tab is on Windows and Linux, press Send next key first.
- **Dictation and input methods.** Text you dictate or compose goes in at the cursor. When dictation, an input method or
  an on-screen keyboard corrects a word at the cursor, TRC sends the shell the matching edit. It refuses a change to any
  other text, and shows and says that the edit was not sent.
- **While a host reconnects,** the terminal takes no input, and TRC says so with each key you press. See
  [Connections](connections.md).

The terminal sets `TERM=xterm-256color`, `COLORTERM=truecolor` and `TERM_PROGRAM=trc`. It fits its rows and columns to
the window, up to 140 columns, and resizes the session's PTY to match.

## Copy and paste

- **On macOS,** Command-C and Command-V copy and paste, and Control-C interrupts the program.
- **On Windows and Linux,** copy and paste leave the shell its keys. Ctrl+Shift+C or Ctrl+Insert copies the selection,
  and Ctrl+Shift+V or Shift+Insert pastes. Ctrl+C always reaches the program as an interrupt, even while text is
  selected, since a selection you can't see would otherwise turn an interrupt into a copy. Ctrl+V reaches it too. To
  have Ctrl+C copy while text is selected, turn on "Ctrl+C copies when text is selected" in
  [Settings](settings.md#keyboard).

Wrapped lines come out as the program printed them. Copied text has the line breaks of your system: Windows' own on
Windows, and those Linux and macOS programs expect elsewhere.

A selection of more than 5,000 lines still copies whole. Assistive technology sees its first 5,000 lines, and TRC says
so when you copy.

### Pasting several lines

When you paste more than one line, TRC says how many, shows the text and asks first, because the shell may run each
line. Choose Paste, or press Escape to cancel. To paste without being asked, turn off "Ask before pasting more than one
line" in [Settings](settings.md#sessions).

Programs that ask for bracketed paste, such as bash and zsh, wait for Return before they run anything you pasted. Escape
characters in the text reach them as a visible `␛`, so pasted text can't act as key presses.

### Programs and your clipboard

Programs can't read your clipboard, and by default they can't write it either. To let a host's programs write it, for
example tmux or Neovim copying over OSC 52, turn on that host's switch under "Programs may write the clipboard (OSC 52)"
in [Settings](settings.md#hosts). With a screen reader, TRC then says each time a
program puts text on the clipboard. Nothing on the screen shows it.

## Selecting text

Drag to select. Drag past the top or bottom edge to scroll; the farther you go, the faster it scrolls. A double-click
selects a word, without the space after it. From version 0.11, a drag that starts in selected text starts a
new selection; in earlier versions it drops that text into the program, as if you typed it. Typing clears the selection.
To select from the keyboard, use [review mode](#review-mode).

What you select is the system's own text selection, so screen readers and read-aloud tools can read it, and on macOS
Speak Selection, Look Up and Services work on it.

When a program such as htop or vim uses the mouse, clicks and drags go to it. On Windows and Linux, hold Shift to select
with a drag. On macOS, open review mode and select there. The program gets a right-click too: hold Shift, or press
Shift-F10 (Shift+F10), for TRC's own menu.

### The PRIMARY selection on Linux

What you select in the terminal or in review mode goes to the desktop's PRIMARY selection as well: a middle click in any
app pastes it, and a middle click in the terminal pastes what you selected elsewhere. Several lines are confirmed first,
as in any paste. While a program uses the mouse, a middle click goes to it: hold Shift to paste.

## Scrolling

Scroll with the wheel or the trackpad, or a page at a time with Shift-Page Up and Shift-Page Down (Shift+Page Up and
Shift+Page Down). A session keeps 10,000 lines of scrollback unless you choose another number, from 1,000 to 100,000, in
[Settings](settings.md#sessions).

When you scroll back, the terminal stays where you are while output arrives, and a "New output below" button appears
(TRC says so once). Click it, scroll to the end with Shift-Page Down, or type to return to the bottom.

## The bell

The bell never flashes. When a program in the open session rings it, the status bar shows "Bell" for a few seconds and
TRC says so, with a short tone when sound cues are on. A session in the background gets a "bell" badge in the session
list instead, until you open it. See [Background sessions](background-sessions.md).

## Review mode

Review mode shows the whole scrollback and screen as a read-only text field over the terminal, with the caret on the
cursor's line. Screen readers read it by character, word, line and paragraph, and a braille display follows the caret.
Review mode never sends keys to the program.

| Action                     | macOS                                | Windows and Linux                         |
| -------------------------- | ------------------------------------ | ----------------------------------------- |
| Open review mode           | Option-F2                            | Alt+F2 on Windows, Ctrl+Shift+F2 on Linux |
| Go to the start or the end | Command-Up Arrow, Command-Down Arrow | Ctrl+Home, Ctrl+End                       |
| Select text                | Shift with the arrow keys            | Shift with the arrow keys                 |
| Select everything          | Command-A                            | Edit, then Select All                     |
| Copy the selection         | Command-C                            | Ctrl+Shift+C or Ctrl+Insert               |
| Return to the terminal     | Escape or Option-F2                  | Escape, or the shortcut that opened it    |

- **New output.** Output that arrives while you read doesn't move you. TRC says "New output" once, with the key that
  goes to the end; going to the end brings the output in. TRC doesn't speak other output while review mode is open.
- **Long selections.** A selection can span the whole scrollback, and copying takes all of it. Assistive technology sees
  the part on the 500 lines around the caret, and a screen reader says so when you copy more.
- **Wrapped lines** read as one line.
- **Full-screen programs,** such as vim or less, draw on a screen of their own. While one runs, review mode holds that
  screen, without the scrollback before it.

With [shell integration](commands.md), you can also move from command to command in review mode.

## Find

Press Command-F on macOS, or Ctrl+Shift+F on Windows and Linux, to open Find above the terminal. Type to search, from
the most recent output back.

| Action         | macOS        | Windows and Linux |
| -------------- | ------------ | ----------------- |
| Previous match | Return       | Enter             |
| Next match     | Shift-Return | Shift+Enter       |
| Close Find     | Escape       | Escape            |

The Previous match and Next match buttons do the same. Match case and Regular expression narrow the search. TRC selects
each match and says which it is, such as "Match 3 of 17", and in review mode it moves the caret to the match. Closing
Find returns you to where you were, the terminal or review mode.

## Links

Command-click (macOS) or Ctrl+click (Windows and Linux) a web address in the terminal, or a link a program prints, such
as `ls --hyperlink` does, to open it with the app your system assigns to it, such as your browser. To open one from the
keyboard, press Shift-Command-O, or Ctrl+Shift+O: TRC lists the links on the screen.

Programs decide what links say, so TRC first shows the full address and asks. When the link's text differs from its
address, the dialog says so. Links that name no site or computer, such as `mailto:` links, always ask. TRC never opens
`javascript:` or `data:` links.

### Trusting a site

In that dialog, choose "Always open links that start with https://example.com" to trust the site: from then on its links
open without asking. TRC keeps the trusted prefixes in `accept_urls.json`; see [Files and folders](files.md).

### Links to files

In [This computer](this-computer.md)'s sessions, TRC also finds file paths that start from the root, such as
`/opt/notes/todo.md`, or from a drive on Windows, such as `D:\Projects\notes.txt`, and opens them with the app your
system assigns to the file. Paths in a host's sessions name files on that host, so TRC makes no links of them.

A program on a host can still print a file link itself, as `ls --hyperlink` does. It names a file on that host, but on
macOS and Linux TRC opens the file at the same path on your own computer, if there is one. On Windows, TRC refuses a file link
that names another computer.

A file link opens only a folder or a document, such as text, a PDF, an image, a video or source code. Anything else,
such as a program, a script, a web page, an SVG or XML file, a shortcut or a type TRC doesn't list, could run if opened,
so TRC shows it in its folder instead. It does the same with:

- a folder on a Mac whose name has an extension, such as an app;
- a Windows folder named for a system object, such as `x.{645FF040-5081-101B-9F08-00AA002F954E}`.

On Windows, a link whose path leads to another computer, through a link or a drive mapped to a share, does nothing, and
so does one through links TRC can't read or too many of them.
