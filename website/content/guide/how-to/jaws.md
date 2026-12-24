---
title: 'How to use it with JAWS'
description: 'JAWS settings and TRC settings for the terminal on Windows, and ways to read command output that work even if JAWS leaves out announcements.'
weight: 230
---

This page is for people who use Windows with JAWS, by speech, in braille or both. With Terminal Remote Control (TRC) you
will start a session, run commands, read their output, copy it, and find out that a command failed. Everything here
works from the keyboard.

Where JAWS has other keys in its laptop layout, they are in brackets.

## How this page was checked

Nobody has recorded a try of TRC with JAWS. A program reads the terminal's text, cursor, selection and review mode
through the interfaces JAWS can use, and checks that TRC's announcements are sent. The JAWS settings and keys below come
from Freedom Scientific's documentation, and nobody has tried them with TRC.

If you use JAWS, your report is worth more than this page. Please
[tell us what you hear](https://github.com/renatorroliveira/terminal-remote-control/issues), good or bad, with your JAWS
version.

### Whether JAWS speaks new output

TRC speaks output, and says that a command failed, with the web platform's notify function. Windows passes that on to
screen readers as a notification. Whether JAWS speaks it in an app like TRC is not known: reports about web pages
disagree, and we found no statement from Freedom Scientific.

You can find out in a minute, with step 1 of
[Type a command and find out what you hear](#type-a-command-and-find-out-what-you-hear). If JAWS stays silent, you can
still work in TRC. These ways don't depend on that function, because they are ordinary text fields, text and selections:

- **Review mode,** Alt+F2, which you read with the arrow keys.
- **The line at the cursor,** which JAWS reads with INSERT+UP ARROW (CAPS LOCK+I).
- **The last command's output,** which Ctrl+Shift+Up Arrow selects and Ctrl+Shift+Y copies.
- **How the last command ended,** as text in the status bar, such as "Last command failed, exit code 2".
- **Sound cues,** once you turn them on: a tone tells you that a command failed, or succeeded if you ask for that.
- **Windows notifications,** which TRC can post for sessions in the background.
- **The Notifications list,** Ctrl+Shift+N, which keeps connection problems.

## Settings of JAWS

| Setting and its key                                   | Value                                        | Why                                                                                                |
| ----------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Typing Echo, INSERT+2 (CAPS LOCK+2)                   | Characters, or Characters and Words          | TRC never repeats what you type, so this is your only typing echo                                  |
| Punctuation level, INSERT+SHIFT+2 (CAPS LOCK+SHIFT+2) | Most, or All                                 | Paths, options and pipes are mostly punctuation                                                    |
| Auto Forms Mode                                       | On, as it comes                              | The terminal is an edit field, so your keys should go to the shell when you reach it               |
| Virtual cursor, INSERT+Z                              | Off, if the arrow keys don't reach the shell | It uses the arrow keys and letters to read the window. The key turns it on and off for the program |
| Braille mode                                          | Structured, as it comes, or Speech Output    | Speech Output shows what JAWS says, which would include TRC's announcements if JAWS speaks them    |

A change made with INSERT+2 lasts until you switch to another window, and one made with INSERT+SHIFT+2 until JAWS
restarts. To keep them for TRC alone, press INSERT+F2
while TRC is in front and choose Settings Center. Its title bar names the program the settings are for.

Settings that JAWS has for the Windows console or Windows Terminal don't apply here. TRC is an app built like a web
page, and it decides itself which output to speak.

## Settings of TRC

Ctrl+, (comma) opens Settings, with the focus in its search field. These are the ones worth knowing, with their section
in brackets. Sound cues matter more here than with other screen readers, until you know what JAWS speaks.

| Setting                                                               | Value                                         | Why                                                                                                            |
| --------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Screen-reader mode (Speech and announcements)                         | Automatic, as it comes                        | It turns on when JAWS uses the app, and TRC then sends new output to be spoken. Choose On if nothing is spoken |
| Sound cues (Sound)                                                    | On                                            | Short tones for a failed command, the bell, typing that was not sent, and connections made and lost            |
| Sound when a command fails (Commands)                                 | On, as it comes                               | It plays while Sound cues is on                                                                                |
| Sound when a command succeeds (Commands)                              | On, if JAWS doesn't speak output              | Tells you that a command is done                                                                               |
| Announcements (Speech and announcements)                              | Detailed at first, then Brief                 | Brief leaves out the steps of connecting to a host                                                             |
| Shortcut hint on the terminal (Speech and announcements)              | On until you know it                          | JAWS can read the shortcut for accessibility help after the terminal's name                                    |
| Lines a second before output is summarized (Speech and announcements) | 20, or fewer                                  | Faster output than this isn't read. TRC says how many lines arrived instead                                    |
| Announce failed commands (Commands)                                   | On, as it comes                               | Says the exit code of a command that failed, if JAWS speaks announcements                                      |
| Tab moves focus out of the terminal (Keyboard)                        | Off, as it comes                              | The shell needs Tab to complete names. Ctrl+Shift+M turns it on and off                                        |
| Plain F6 moves between regions (Keyboard)                             | On, if you don't use htop or mc               | F6 then does what Ctrl+F6 does                                                                                 |
| Ctrl+C copies when text is selected (Keyboard)                        | Off, as it comes                              | Ctrl+C then always stops the program, even with a selection you forgot                                         |
| Close sessions that exit cleanly (Sessions)                           | On, or Off to keep them                       | Off keeps a session in the list after `exit`, so you can still read its output                                 |
| Scrollback lines (Sessions)                                           | 10,000, or more                               | How far back review mode can read. It counts for sessions you start later                                      |
| Notify of a long command that finishes (Background sessions)          | On                                            | Posts a Windows notification for a session you don't have open                                                 |
| Theme (Appearance)                                                    | A high contrast theme, if you have some sight | [Low vision on Windows](low-vision-windows.md) has more about seeing the terminal                              |

**Leave alone:** Ask before pasting more than one line. It shows you several lines before they go in. One line
that ends with a line break goes in without asking, and some shells run it at once.

[Settings](../settings.md) describes all of them.

## Step by step

### Start JAWS and open a session

1. Start JAWS, then open Terminal Remote Control from the Start menu. You may hear "Screen reader mode on." If you
   do, JAWS speaks TRC's announcements. If you don't, go on: the first command you type will tell. If the app isn't on your computer yet, [Install and update](../install.md) has
   the steps.
2. The first time, TRC sets up "This computer" by itself. That takes a few seconds.
3. Press Ctrl+Shift+T for a session on your computer, in PowerShell. The focus moves to its terminal, an edit field
   named with the session and "This computer". If nothing opens, wait a moment and press it again.
4. If you aren't sure where you are, INSERT+T (CAPS LOCK+T) reads the window's title, which names the open session.

### Connect to another computer

1. Press Ctrl+F6 until you hear "Sessions and hosts", then Tab until you hear "New host".
2. Type the host as you would after `ssh`, such as `ada@build.example.com`, and press ENTER. If suggestions are open,
   the first ENTER closes them and a second one adds the host. The field is then empty. The host isn't connected yet.
3. Press Shift+Tab once. You are on the button of the host you added, "Connect ada@build.example.com". Press SPACEBAR.
4. Once the host is connected, TRC sends "ada@build.example.com connected." If a question about the host's key opens
   instead, the fingerprint is in an edit field. Compare it with one from the host's owner. Tab goes to Reject and
   Trust.
5. The focus is still on the button, now called "Disconnect ada@build.example.com". Press Shift+F10 or the Menu key for
   the host's actions. The first one, "New session on ada@build.example.com", has the focus. Press ENTER, and you are in the new session's terminal.
6. On some Linux hosts, TRC asks first: "Programs on build.example.com end when you disconnect". The focus is on Create
   Session, and ENTER creates it. [Sessions](../sessions.md#hosts-that-end-your-programs) says what that means.

From then on, Ctrl+Shift+T opens more sessions on that host, as long as one of its sessions is open. With no session
open, it takes the computer you used last, or else the first connected one, which is usually "This computer". The
command palette, Ctrl+Shift+P, also has "New session on" with the name of each connected host.

### Type a command and find out what you hear

1. Type `echo hello` and press ENTER. JAWS should speak what you type. If you then hear "hello", JAWS speaks new output,
   and TRC reads commands' output to you as it arrives.
2. If you hear nothing, press Ctrl+Shift+Up Arrow, which selects the last command's output. Then press INSERT+SHIFT+DOWN
   ARROW (CAPS LOCK+SHIFT+A), which reads the selection.
3. Press CTRL to stop the speech. In the terminal, this also drops the output TRC has still to say.
4. To silence a session that talks too much, press Ctrl+Shift+A. Press it again to hear it.

TRC can't tell that a program is asking for a password, so JAWS may speak its letters as you type them. Use headphones,
or turn typing echo off first: press INSERT+2 (CAPS LOCK+2) until JAWS says Off, as one press may only go to the next
choice. Then stay in TRC until you have typed it, because JAWS goes back to your usual echo when you switch to another
window. Try it with a word that is no secret.

### Read output in review mode

1. Press Alt+F2. Review mode opens on the cursor's line. It is a read-only edit field with everything the session kept.
2. Read with the arrow keys. Ctrl+Home goes to the start and Ctrl+End to the end. INSERT+DOWN ARROW (CAPS LOCK+A) reads on
   without stopping.
3. Press Ctrl+Up Arrow to go to the command before the caret, and Ctrl+Down Arrow to the next. TRC selects the command's
   line, so INSERT+SHIFT+DOWN ARROW (CAPS LOCK+SHIFT+A) reads it. DOWN ARROW then goes into its output.
4. New output doesn't move you, and TRC doesn't read it out. Ctrl+End brings it in.
5. Press Escape or Alt+F2 to go back to the terminal.

In the terminal itself, the arrow keys go to the shell, which uses them to recall commands. That is why you read other
lines in review mode.

### Find out how a command ended

1. Type `cmd /c exit 2` in PowerShell and press ENTER. TRC sends "Command failed, exit code 2." With Sound cues on, two
   short low tones play.
2. To read it as text, press Ctrl+F6, which goes from the terminal to the first switch of the status bar. Press UP ARROW
   until you hear "Last command failed, exit code 2". If the arrow does nothing, turn the virtual cursor on with INSERT+Z.
   Ctrl+Shift+F6 goes back to the terminal; if you turned the virtual cursor on, press INSERT+Z again there, so that the
   arrow keys reach the shell.
3. If JAWS speaks announcements, Ctrl+Up Arrow in the terminal says the last command and whether it failed, and
   Ctrl+Shift+R reads its output again, up to its last 100 lines.

This works in PowerShell, and in bash, zsh and fish on other computers, but not in Command Prompt or WSL.
[Commands and their output](../commands.md) says more.

### Select, copy and find text

1. For the whole output of the last command, press Ctrl+Shift+Y. It is on the clipboard, ready to read in Notepad.
2. For part of it, open review mode with Alt+F2, move to where it starts, hold Shift, and move to where it ends. Press
   Ctrl+Shift+C to copy it.
3. Press Alt+F2 to go back to the terminal, then paste with Ctrl+Shift+V. TRC also has Ctrl+Insert and Shift+Insert, but INSERT may be your JAWS key.
4. To find a word, open review mode again with Alt+F2, press Ctrl+Shift+F and type the word. ENTER goes to the match before and
   Shift+ENTER to the one after. The count, such as "3 of 17", is text after the field and
   its buttons, which the virtual cursor reads.
5. Press Escape to close Find. The caret is on the match, so you can read around it with the arrow keys. Alt+F2
   then goes back to the terminal.

### Go to another session

1. Press Ctrl+Shift+G and type part of a session's name or host. The first match is chosen already: ENTER opens it, and
   DOWN ARROW goes on to the next ones.
2. Or press Ctrl+Tab for the next session and Ctrl+Shift+Tab for the previous one. INSERT+T (CAPS LOCK+T) then says which one is open.
3. For the list itself, press Ctrl+F6 until you hear "Sessions and hosts". If you land on a host's button or on New host,
   press Shift+Tab until you hear a session. UP and DOWN ARROW read the sessions without
   opening them, with "new output", "bell" or "command finished" where that applies. ENTER opens one, and Shift+F10 has
   its actions.

### Leave the terminal, quit and come back

1. Ctrl+F6 always leaves the terminal. It goes to the status bar, then the sidebar, then back to the terminal.
2. Alt alone goes to the menu bar: File, Edit, View, Terminal and Help. F10 goes to the program in the terminal.
3. Press Alt+F4. The first time, a dialog tells you that your sessions keep running. Choose Quit.
4. Open TRC again. It connects to your hosts by itself and has your sessions in the list. Open one with Ctrl+Shift+G,
   then press Alt+F2 to read what was printed while you were away.

## Keys you will use most

| To do this                    | TRC                                          | JAWS                                                             |
| ----------------------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| Stop speech                   | Any key in the terminal drops waiting output | CTRL                                                             |
| Silence this session's output | Ctrl+Shift+A                                 | None                                                             |
| Read the current line         | None                                         | INSERT+UP ARROW (CAPS LOCK+I)                                    |
| Read everything               | Alt+F2, then the arrow keys                  | INSERT+DOWN ARROW (CAPS LOCK+A)                                  |
| Select the last output        | Ctrl+Shift+Up Arrow                          | None                                                             |
| Read the selection            | None                                         | INSERT+SHIFT+DOWN ARROW (CAPS LOCK+SHIFT+A)                      |
| Hear it again                 | Ctrl+Shift+R, the last output                | INSERT+SPACEBAR (CAPS LOCK+SPACEBAR), then H, the speech history |
| Previous and next command     | Ctrl+Up Arrow, Ctrl+Down Arrow               | None                                                             |
| Copy the last output          | Ctrl+Shift+Y                                 | None                                                             |
| Where am I                    | Alt+F1, the keys for where you are           | INSERT+T (CAPS LOCK+T), the window's title                       |
| Next region                   | Ctrl+F6                                      | None                                                             |
| Go to a session               | Ctrl+Shift+G                                 | None                                                             |
| New session                   | Ctrl+Shift+T                                 | None                                                             |
| Any command, by name          | Ctrl+Shift+P                                 | None                                                             |
| Send the next key past it     | Ctrl+Shift+K, to the program                 | INSERT+3 (CAPS LOCK+3), to the app                               |

[Keyboard shortcuts](../keyboard.md) has them all.

## With a braille display

No person has tested a braille display with TRC, on any system. This is what it is built to do.

- **In the terminal,** the display should follow the cursor as you type, as in any edit field.
- **In review mode,** it should follow the caret as you read with the arrow keys. Read output here: it needs no
  announcement, and nothing moves you when more arrives.
- **Flash messages** show for about 5 seconds. If JAWS speaks TRC's announcements, they may come this way.
- **Speech Output mode** shows what JAWS says instead of the line you are on. Try it if you want to follow output as it
  arrives.

## Full-screen programs

In programs such as vim, less and nano, TRC sends the line at the cursor to be spoken when the cursor moves to another
line, or when that line changes. If JAWS doesn't speak it, INSERT+UP ARROW (CAPS LOCK+I) reads the line at the cursor.

- **Some programs hide the cursor,** as menus and monitors often do, and TRC then says nothing about them. Press Alt+F2
  to read the screen as it is at that moment. Review mode then has the program's screen, without the output before it.
- **A list that keeps changing,** as in htop, is hard to follow by speech. `ps aux` on Linux, or `Get-Process` in
  PowerShell, prints the processes once, for review mode.
- **git** opens long output in less. `git --no-pager log -20` prints it in the terminal instead.

## Problems and answers

| What happens                                                                 | What to do                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JAWS doesn't speak new output                                                | In the command palette, Ctrl+Shift+P, choose "Screen reader mode: on". If that changes nothing, JAWS may not speak this kind of announcement. Use the ways [listed above](#whether-jaws-speaks-new-output), and please report your JAWS version |
| Only one session stays silent                                                | It may be muted. Go to the status bar with Ctrl+F6 and Tab to the "Mute output" switch, which says whether it is on                                                                                                                             |
| Arrow keys read the window, and letters jump around                          | The virtual cursor is in use. Press ENTER on the terminal, or turn the virtual cursor off for TRC with INSERT+Z                                                                                                                                 |
| A TRC shortcut does nothing, or something of JAWS                            | Press INSERT+3 (CAPS LOCK+3) first, which passes the next key to the app. You can also change the shortcut in Settings, under Keyboard                                                                                                          |
| PowerShell doesn't search its history with Ctrl+R, or complete as you expect | Windows PowerShell 5.1 and PowerShell 7.5 or earlier start without PSReadLine, their line editor, while JAWS runs. PowerShell 7.6 and later load it. TRC notices failed commands either way                                                     |
| No Windows notification appears                                              | They need the installed app, not the one from the zip. The Notifications list, Ctrl+Shift+N, has them either way. JAWS keeps a history of its own: INSERT+SPACEBAR (CAPS LOCK+SPACEBAR), then N                                                 |
| What you type has no effect                                                  | The connection may be down. The window then shows "Disconnected — input not sent", and with Sound cues on, one low tone plays. TRC reconnects by itself after a lost connection                                                                 |
| You are lost in the window                                                   | Press Ctrl+F6 until you hear the terminal's name. Alt+F1 lists the keys for where you are                                                                                                                                                       |

[Troubleshooting](../troubleshooting.md) covers connections, the daemon and shells.
