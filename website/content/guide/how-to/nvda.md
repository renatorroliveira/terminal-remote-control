---
title: 'How to use it with NVDA'
description: 'NVDA settings and TRC settings for the terminal on Windows, and how to run commands, read long output, and copy it by speech or braille.'
weight: 220
---

This page is for people who use Windows with NVDA, by speech, in braille or both. With Terminal Remote Control (TRC) you
will start a session, hear what your commands print, read long output at your own pace, copy it, and find out that a
command failed. Everything here works from the keyboard.

Where NVDA has other keys in its laptop layout, they are in brackets.

## How this page was checked

A person has used NVDA with TRC, without a script. That is how two faults in version 0.8.0 were found, both fixed in
0.8.1: NVDA's mouse tracking read nothing, and failed PowerShell commands weren't announced while a screen reader ran.

Otherwise only a program has checked it. It reads the terminal's text, cursor, selection and review mode through the
interfaces NVDA uses, and that TRC's announcements are sent. It can't tell how NVDA speaks them. The settings below come
from NVDA's own guide, version 2026.3, and nobody has tried them as a set with TRC. If something differs for you, please
[report it](https://github.com/renatorroliveira/terminal-remote-control/issues), with your NVDA version.

## Settings of NVDA

| Setting and its key                                                      | Value                                      | Why                                                                                                               |
| ------------------------------------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Speak typed characters, NVDA+2                                           | Only in edit controls, or Always           | TRC never repeats what you type, so this is your typing echo. The terminal is an edit control to NVDA             |
| Speak typed words, NVDA+3                                                | To taste                                   | Useful with typed characters off                                                                                  |
| Punctuation/Symbol Level, NVDA+P                                         | Most, or All                               | Paths, options and pipes are mostly punctuation                                                                   |
| Report line indentation, in Document Formatting                          | Tones, or Speech                           | Tells you the indentation of code and YAML                                                                        |
| Speech interrupt for typed characters and for the Enter key, in Keyboard | On, as they come                           | Typing stops old output, and TRC drops what it had still to say                                                   |
| Paragraph Style, in Document Navigation                                  | Handled by application, as it comes        | TRC uses Ctrl+Up Arrow and Ctrl+Down Arrow to move between commands. With another value, NVDA can take those keys |
| Report notifications, in Object Presentation                             | On, as it comes                            | Speaks the Windows notifications you can ask TRC for                                                              |
| Sleep mode, NVDA+Shift+S (NVDA+Shift+Z)                                  | Off                                        | In sleep mode, NVDA says nothing in the app                                                                       |
| Speech mode, NVDA+S                                                      | Talk                                       | In the other modes, output stays silent or beeps                                                                  |
| Show Messages, in Braille                                                | Use timeout, with a longer Message Timeout | What TRC says can appear on the display as a message                                                              |

To keep these for TRC alone, make a profile before you change them: press NVDA+Ctrl+P while TRC is in front, choose New,
and let the profile start with the current application. Without one, they change NVDA in every app. NVDA+Ctrl+C saves the
configuration.

### NVDA settings that don't apply to TRC

NVDA has settings for the Windows console and Windows Terminal, in Advanced: "Speak new text in Windows Terminal via",
"Diff algorithm" and "Speak passwords in all enhanced terminals". They change nothing here, because TRC is not one of
the terminals NVDA knows. TRC decides itself which output to speak.

### Focus mode and the Escape key

The window is built like a web page, so NVDA can use browse mode in it. In the terminal you need focus mode, which sends
your keys to the shell. NVDA should switch to it by itself.

One thing may surprise you. When NVDA switched to focus mode by itself, its Escape key goes back to browse mode, and TRC
doesn't get that Escape. This matters in vim, in review mode and in Find. To avoid it, choose focus mode yourself: press
NVDA+Space until you hear the sound or words for focus mode, twice if you were in it already. NVDA then stays in focus
mode until you press NVDA+Space again, and Escape goes to TRC. This comes from NVDA's guide, and nobody has checked it
in TRC.

## Settings of TRC

Ctrl+, (comma) opens Settings, with the focus in its search field. TRC needs no change to work with NVDA. These are the
ones worth knowing, with their section in brackets.

| Setting                                                               | Value                                         | Why                                                                                                                                                |
| --------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Screen-reader mode (Speech and announcements)                         | Automatic, as it comes                        | It turns on when NVDA uses the app, and TRC then speaks new output. Choose On if it stays silent                                                   |
| Announcements (Speech and announcements)                              | Detailed at first, then Brief                 | Brief leaves out the steps of connecting to a host                                                                                                 |
| Shortcut hint on the terminal (Speech and announcements)              | On until you know it                          | NVDA can read the shortcut for accessibility help after the terminal's name                                                                        |
| Lines a second before output is summarized (Speech and announcements) | 20, or fewer                                  | Faster output than this isn't read. You hear how many lines arrived instead                                                                        |
| Sound cues (Sound)                                                    | On, if you like tones                         | Short tones for a failed command, the bell, and connections made and lost. TRC says each of these too                                              |
| Announce failed commands (Commands)                                   | On, as it comes                               | Says the exit code of a command that failed                                                                                                        |
| Tab moves focus out of the terminal (Keyboard)                        | Off, as it comes                              | The shell needs Tab to complete names. Ctrl+Shift+M turns it on and off                                                                            |
| Plain F6 moves between regions (Keyboard)                             | On, if you don't use htop or mc               | F6 then does what Ctrl+F6 does                                                                                                                     |
| Ctrl+C copies when text is selected (Keyboard)                        | Off, as it comes                              | Ctrl+C then always stops the program, even with a selection you forgot                                                                             |
| Close sessions that exit cleanly (Sessions)                           | On, or Off to keep them                       | Off keeps a session in the list after `exit`, so you can still read its output                                                                     |
| Scrollback lines (Sessions)                                           | 10,000, or more                               | How far back review mode can read. It counts for sessions you start later                                                                          |
| Notify of a long command that finishes (Background sessions)          | On, if you work in other apps meanwhile       | NVDA speaks TRC's own announcements only while TRC is in front. A Windows notification reaches you elsewhere, for a session that isn't open in TRC |
| Theme (Appearance)                                                    | A high contrast theme, if you have some sight | [Low vision on Windows](low-vision-windows.md) has more about seeing the terminal                                                                  |

**Leave alone:** Ask before pasting more than one line. It shows you several lines before they go in. One line
that ends with a line break goes in without asking, and some shells run it at once.

[Settings](../settings.md) describes all of them.

## Step by step

### Start NVDA and open a session

1. Start NVDA with Ctrl+Alt+N.
2. Open Terminal Remote Control from the Start menu. You may hear "Screen reader mode on." If the app isn't on your computer
   yet, [Install and update](../install.md) has the steps.
3. The first time, TRC sets up "This computer" by itself. That takes a few seconds.
4. Press Ctrl+Shift+T for a session on your computer, in PowerShell. The focus moves to its terminal, and NVDA says the
   session's name and "This computer". If TRC says "No host is connected.", wait a moment and press it again.

### Connect to another computer

1. Press Ctrl+F6 until you hear "Sessions and hosts", then Tab until you hear "New host".
2. Type the host as you would after `ssh`, such as `ada@build.example.com`, and press Enter. If suggestions are open,
   the first Enter closes them and a second one adds the host. The field is then empty. TRC says nothing yet, and the
   host isn't connected.
3. Press Shift+Tab once. You are on the button of the host you added, "Connect ada@build.example.com". Press Space.
4. TRC says that it is connecting, then "ada@build.example.com connected." If it asks about the host's key instead, the
   fingerprint is in a text field. Compare it with one from the host's owner. Tab goes to Reject and Trust.
5. The focus is still on the button, now called "Disconnect ada@build.example.com". Press Shift+F10 or the Menu key for
   the host's actions. The first one, "New session on ada@build.example.com", has the focus. Press Enter, and you are in the new session's terminal.
6. On some Linux hosts, TRC asks first: "Programs on build.example.com end when you disconnect". The focus is on Create
   Session, and Enter creates it. [Sessions](../sessions.md#hosts-that-end-your-programs) says what that means.

From then on, Ctrl+Shift+T opens more sessions on that host, as long as one of its sessions is open. With no session
open, it takes the computer you used last, or else the first connected one, which is usually "This computer". The
command palette, Ctrl+Shift+P, also has "New session on" with the name of each connected host.

### Type a command and hear it

1. Type `echo hello` and press Enter. NVDA speaks what you type, and TRC then speaks "hello".
2. Press Ctrl to stop the speech. In the terminal, this also drops the output TRC has still to say. Shift pauses NVDA
   instead.
3. Try `Get-Command`, or `ls /usr/bin` on Linux. When more than 20 lines arrive in a second, TRC says how many there
   were, such as "312 lines of output".
4. To silence a session that talks too much, press Ctrl+Shift+A. Press it again to hear it.

TRC can't tell that a program is asking for a password, so NVDA may speak its letters as you type them. Use headphones,
or turn typing echo off first: press NVDA+2 until NVDA says that typed characters are off, and NVDA+3 until it says that
typed words are off. One press isn't always enough, as each key goes through several choices. Try it with a word that is no
secret, and turn the echo on again afterwards.

### Read the screen line by line

1. Press NVDA+Up Arrow (NVDA+L) to hear the line at the cursor.
2. For other lines, use NVDA's review keys: numpad 7, 8 and 9 read the previous, the current and the next line (NVDA+Up
   Arrow, NVDA+Shift+Period and NVDA+Down Arrow). The arrow keys alone go to the shell, which uses them to recall
   commands.
3. Shift+numpad 7 goes to the top of the screen (NVDA+Ctrl+Home), and Shift+numpad 9 to the bottom (NVDA+Ctrl+End).
4. To hear the last thing again, press NVDA+X. Pressed twice, it shows it in a window you can read.

### Read long output in review mode

1. Press Alt+F2. Review mode opens on the cursor's line. It is a read-only text field with everything the session kept.
2. Read with the arrow keys. Ctrl+Home goes to the start and Ctrl+End to the end. NVDA+Down Arrow (NVDA+A) reads on
   without stopping.
3. New output doesn't move you, and TRC doesn't read it out. It says "New output" once, with the key that goes to the
   end.
4. Press Escape or Alt+F2 to go back to the terminal. If Escape only changes NVDA's mode, press Alt+F2.

### Move between commands and hear failures

1. In the terminal, press Ctrl+Up Arrow. TRC says the last command you ran, and its exit code if it failed. Press it
   again for the one before, and Ctrl+Down Arrow to go forward.
2. Press Ctrl+Shift+R to hear the last command's output again. TRC reads up to its last 100 lines.
3. Type `cmd /c exit 2` in PowerShell and press Enter. TRC says "Command failed, exit code 2." The status bar keeps it
   as text.

This works in PowerShell, and in bash, zsh and fish on other computers, but not in Command Prompt or WSL.
[Commands and their output](../commands.md) says more.

### Select, copy and find text

1. For the whole output of the last command, press Ctrl+Shift+Y. TRC says how many lines it copied.
2. For part of it, open review mode with Alt+F2, move to where it starts, hold Shift, and move to where it ends.
   NVDA+Shift+Up Arrow (NVDA+Shift+S) reads the selection. Ctrl+Shift+C copies it.
3. Press Alt+F2 to go back to the terminal, then paste with Ctrl+Shift+V. TRC also has Ctrl+Insert and Shift+Insert, but Insert may be your NVDA key.
4. To find a word, open review mode again with Alt+F2, press Ctrl+Shift+F and type the word. TRC says which match you are on, such as
   "Match 1 of 17." Enter goes to the match before it and Shift+Enter to the one after.
5. Press Escape to close Find, twice if the first one only changes NVDA's mode. The caret is on the match, so you can read around it. Alt+F2 then goes back to the terminal,
   where TRC speaks output again.

### Go to another session

1. Press Ctrl+Shift+G and type part of a session's name or host. The first match is chosen already: Enter opens it, and
   Down Arrow goes on to the next ones. TRC says the opened session's name, host and state.
2. Or press Ctrl+Tab for the next session and Ctrl+Shift+Tab for the previous one.
3. For the list itself, press Ctrl+F6 until you hear "Sessions and hosts". If you land on a host's button or on New host,
   press Shift+Tab until you hear a session. Up and Down Arrow read the sessions without
   opening them, Enter opens one, and Shift+F10 has its actions.

### Leave the terminal, quit and come back

1. Ctrl+F6 always leaves the terminal. It goes to the status bar, then the sidebar, then back to the terminal.
2. Alt alone goes to the menu bar: File, Edit, View, Terminal and Help. F10 goes to the program in the terminal.
3. Press Alt+F4. The first time, TRC tells you that your sessions keep running. Choose Quit.
4. Open TRC again. It connects to your hosts by itself and has your sessions in the list. Open one with Ctrl+Shift+G.
5. TRC doesn't read out what was printed while you were away. Press Ctrl+Shift+R for the last command's output, or
   Alt+F2 to read all of it.

## Keys you will use most

| To do this                    | TRC                                          | NVDA                                         |
| ----------------------------- | -------------------------------------------- | -------------------------------------------- |
| Stop speech                   | Any key in the terminal drops waiting output | Ctrl                                         |
| Silence this session's output | Ctrl+Shift+A                                 | NVDA+S, for all speech                       |
| Read the current line         | None                                         | NVDA+Up Arrow (NVDA+L)                       |
| Read everything               | Alt+F2, then the arrow keys                  | NVDA+Down Arrow (NVDA+A)                     |
| Hear it again                 | Ctrl+Shift+R, the last output                | NVDA+X, the last thing said                  |
| Read the selection            | None                                         | NVDA+Shift+Up Arrow (NVDA+Shift+S)           |
| Previous and next command     | Ctrl+Up Arrow, Ctrl+Down Arrow               | None                                         |
| Copy it                       | Ctrl+Shift+Y, the last output                | NVDA+Ctrl+X, the last thing said             |
| Where am I                    | Alt+F1, the keys for where you are           | NVDA+Tab for the focus, NVDA+T for the title |
| Next region                   | Ctrl+F6                                      | None                                         |
| Go to a session               | Ctrl+Shift+G                                 | None                                         |
| New session                   | Ctrl+Shift+T                                 | None                                         |
| Any command, by name          | Ctrl+Shift+P                                 | None                                         |
| Focus mode and browse mode    | None                                         | NVDA+Space                                   |
| Send the next key past it     | Ctrl+Shift+K, to the program                 | NVDA+F2, to the app                          |

[Keyboard shortcuts](../keyboard.md) has them all.

## With a braille display

No person has tested a braille display with TRC, on any system. This is what it is built to do.

- **Tether Braille,** NVDA+Ctrl+T, should be "automatically" or "to focus". The display then follows the terminal's
  cursor as you type.
- **In review mode,** it should follow the caret as you read with the arrow keys. Read long output here, because nothing
  moves you when more arrives.
- **What TRC says** can show as an NVDA message, for as long as Message Timeout allows. A routing key dismisses it.
- **For long output,** mute the session with Ctrl+Shift+A and read in review mode, so that messages don't replace the
  line you are on.
- **Show selection,** in NVDA's Braille settings, marks what you have selected.

## Full-screen programs

In programs such as vim, less and nano, TRC reads the line at the cursor when the cursor moves to another line, or when
that line changes. Within a line, NVDA reads the letters you move over.

- **vim needs Escape.** Choose focus mode yourself first, as [described above](#focus-mode-and-the-escape-key).
- **Some programs are silent.** TRC reads nothing while a program hides the cursor, as menus and monitors often do.
  Press Alt+F2 to read the screen as it is at that moment. Review mode then has the program's screen, without the output
  before it.
- **A list that keeps changing,** as in htop, is hard to follow by speech. `ps aux` on Linux, or `Get-Process` in
  PowerShell, prints the processes once, for review mode.
- **git** opens long output in less. `git --no-pager log -20` prints it in the terminal instead.

## Problems and answers

| What happens                                                                 | What to do                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TRC says nothing about output                                                | In the command palette, Ctrl+Shift+P, choose "Screen reader mode: on". Then press Ctrl+Shift+A: if TRC says that announcements are on, the session was muted. If it says that they are off, press it again. Output isn't spoken while review mode is open, or while another app is in front |
| NVDA says nothing at all in TRC                                              | Sleep mode may be on for the app. Press NVDA+Shift+S (NVDA+Shift+Z), and once more if NVDA says that it is now on. If the speech mode is off, press NVDA+S until NVDA says "talk"                                                                                                           |
| Arrow keys read the window, and letters jump around                          | NVDA is in browse mode. Press NVDA+Space                                                                                                                                                                                                                                                    |
| Escape doesn't reach vim, or doesn't close review mode                       | NVDA used it to leave focus mode. Press NVDA+Space until you are in focus mode. Alt+F2 also closes review mode                                                                                                                                                                              |
| Ctrl+Up Arrow reads a paragraph and not a command                            | Set Paragraph Style to "Handled by application" in NVDA                                                                                                                                                                                                                                     |
| PowerShell doesn't search its history with Ctrl+R, or complete as you expect | Windows PowerShell 5.1 and PowerShell 7.5 or earlier start without PSReadLine, their line editor, while NVDA runs. PowerShell 7.6 and later load it. TRC announces failed commands either way                                                                                               |
| You hear nothing from TRC in another app                                     | NVDA leaves out announcements of apps in the background. Turn on the "Notify of" settings under Background sessions, and open another session before you leave: the open one posts none                                                                                                     |
| No Windows notification appears                                              | They need the installed app, not the one from the zip. The Notifications list, Ctrl+Shift+N, has them either way                                                                                                                                                                            |
| "Disconnected — input not sent"                                              | The connection is down, and what you typed went nowhere. TRC reconnects by itself after a lost connection. Type again once it says so                                                                                                                                                       |
| NVDA reads nothing under the mouse                                           | Press NVDA+M until NVDA says that mouse tracking is on. In version 0.8.0, it found no text, so update TRC                                                                                                                                                                                   |
| You are lost in the window                                                   | Press Ctrl+F6 until you hear the terminal's name. Alt+F1 lists the keys for where you are                                                                                                                                                                                                   |

[Troubleshooting](../troubleshooting.md) covers connections, the daemon and shells.
