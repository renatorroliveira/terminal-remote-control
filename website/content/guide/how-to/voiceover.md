---
title: 'How to use it with VoiceOver'
description: 'Set up VoiceOver and TRC on a Mac, then run commands, hear their output, read long results and copy them, by speech or on a braille display.'
weight: 210
---

This page is for people who use a Mac with VoiceOver, by speech, in braille or both. With Terminal Remote Control (TRC)
you will start a session, hear what your commands print, read long output at your own pace, copy it, and find out that a
command failed. Everything here works from the keyboard.

VO below means the VoiceOver keys: Control-Option, or Caps Lock if you use it.

## How this page was checked

A person ran scripted checks with VoiceOver on version 0.3, and all of them passed: quitting, opening the app again,
lost connections, and a session shared with another computer. Before the first release, a
person also tried reading, typing and selecting with VoiceOver in an early trial of the terminal, not in the finished app.

Since then, a program reads the terminal's text, cursor, selection and review mode as VoiceOver would, in sessions on the
Mac itself too. It doesn't check moving between commands or news from background sessions, and nobody has listened to
those with VoiceOver. Nobody has tried the VoiceOver settings below as a set with TRC. If something differs for you, please
[report it](https://github.com/renatorroliveira/terminal-remote-control/issues), with your macOS version.

## Settings of VoiceOver

VO-Fn-F8 opens VoiceOver Utility, which has most of these. The names are those of macOS 27.

| Setting and its place                                | Value                               | Why                                                                                                                                              |
| ---------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| While typing speak, in Verbosity, Text               | Characters, or Characters and Words | TRC never repeats what you type, so this is your only typing echo                                                                                |
| Punctuation, in Verbosity, Text                      | All, or Some                        | Paths, options and pipes are mostly punctuation. VO-V changes it at any time: Left and Right Arrow find Punctuation, Up and Down Arrow change it |
| Repeated punctuation, in Verbosity, Text             | With a count                        | Programs draw lines of dashes and equals signs                                                                                                   |
| Line Indentation, in Verbosity, Text                 | To taste                            | Tells you the indentation of code and YAML                                                                                                       |
| When deleting text, in Verbosity, Text               | Speak, or Play Tone                 | Tells a deleted letter from a typed one                                                                                                          |
| Arrow-key Quick Nav, VO-Shift-Q                      | Off in the terminal                 | It uses the arrow keys to move VoiceOver, and the shell needs them                                                                               |
| Single-key Quick Nav, VO-Q                           | Off in the terminal                 | It uses letters to jump around the window, and the shell needs them                                                                              |
| Show alert messages for duration, in Braille, Layout | Longer than it comes                | What TRC says stays on the braille display for this long                                                                                         |

To keep these for TRC alone, make an activity: in VoiceOver Utility, choose Activities and add one, name it, select the
settings it changes and set them. Then choose Terminal Remote Control in its Apps and Websites menu.

### Function keys on a Mac laptop

TRC uses Command-F6, Option-F1, Option-F2 and Shift-F10. On a Mac keyboard whose top row changes brightness and sound,
hold Fn as well, as in Fn-Command-F6 and Fn-Option-F2. To leave Fn out, open System Settings, Keyboard, Keyboard
Shortcuts, Function Keys, and turn on "Use F1, F2, etc. keys as standard function keys". VoiceOver's own commands with a
function key then need no Fn either.

## Settings of TRC

Command-, (comma) opens Settings, with the focus in its search field. TRC needs no change to work with VoiceOver. These
are the ones worth knowing, with their section in brackets.

| Setting                                                               | Value                                         | Why                                                                                                               |
| --------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Screen-reader mode (Speech and announcements)                         | Automatic, as it comes                        | It turns on when VoiceOver uses the app, and TRC then speaks new output. Choose On if it stays silent             |
| Announcements (Speech and announcements)                              | Detailed at first, then Brief                 | Brief leaves out the steps of connecting to a host                                                                |
| Shortcut hint on the terminal (Speech and announcements)              | On until you know it                          | TRC describes the terminal with the shortcut for accessibility help. Nobody has confirmed that VoiceOver reads it |
| Lines a second before output is summarized (Speech and announcements) | 20, or fewer                                  | Faster output than this isn't read. You hear how many lines arrived instead                                       |
| Sound cues (Sound)                                                    | On, if you like tones                         | Short tones for a failed command, the bell, and connections made and lost. TRC says each of these too             |
| Announce failed commands (Commands)                                   | On, as it comes                               | Says the exit code of a command that failed                                                                       |
| Tab moves focus out of the terminal (Keyboard)                        | Off, as it comes                              | The shell needs Tab to complete names. Shift-Command-M turns it on and off                                        |
| Plain F6 moves between regions (Keyboard)                             | On, if you don't use htop or mc               | F6 then does what Command-F6 does                                                                                 |
| Close sessions that exit cleanly (Sessions)                           | On, or Off to keep them                       | Off keeps a session in the list after `exit`, so you can still read its output                                    |
| Scrollback lines (Sessions)                                           | 10,000, or more                               | How far back review mode can read. It counts for sessions you start later                                         |
| Notify of a long command that finishes (Background sessions)          | On, if you work in other apps meanwhile       | Posts a macOS notification for a session you don't have open, and keeps it in the Notifications list              |
| Theme (Appearance)                                                    | A high contrast theme, if you have some sight | [Low vision on a Mac](low-vision-macos.md) has more about seeing the terminal                                     |

**Leave alone:** Ask before pasting more than one line. It shows you several lines before they go in. One line
that ends with a line break goes in without asking, and some shells run it at once.

[Settings](../settings.md) describes all of them.

## Step by step

### Start VoiceOver and open a session

1. Turn VoiceOver on with Command-F5. On a keyboard with Touch ID, hold Command and press Touch ID three times.
2. Open Terminal Remote Control. You may hear "Screen reader mode on." If the app isn't on your Mac yet,
   [Install and update](../install.md) has the steps.
3. The first time, TRC sets up "This computer", your Mac, by itself. That takes a few seconds.
4. Press Command-T for a session on your Mac. The focus moves to its terminal, and VoiceOver says the session's name and
   "This computer". If TRC says "No host is connected.", wait a moment and press it again.

### Connect to another computer

1. Press Command-F6 until you hear "Sessions and hosts", then Tab until you hear "New host".
2. Type the host as you would after `ssh`, such as `ada@build.example.com`, and press Return. If suggestions are open,
   the first Return closes them and a second one adds the host. The field is then empty. TRC says nothing yet, and the
   host isn't connected.
3. Press Shift-Tab once. You are on the button of the host you added, "Connect ada@build.example.com". Press Space.
4. TRC says that it is connecting, then "ada@build.example.com connected." If it asks about the host's key instead, the
   fingerprint is in a text field. Compare it with one from the host's owner. Tab goes to Reject and Trust.
5. The focus is still on the button, now called "Disconnect ada@build.example.com". Press Shift-F10 for the host's
   actions. The first one, "New session on ada@build.example.com", has the focus. Press Return, and you are in the new session's terminal.
6. On some Linux hosts, TRC asks first: "Programs on build.example.com end when you disconnect". The focus is on Create
   Session, and Return creates it. [Sessions](../sessions.md#hosts-that-end-your-programs) says what that means.

From then on, Command-T opens more sessions on that host, as long as one of its sessions is open. With no session open,
it takes the computer you used last, or else the first connected one, which is usually "This computer". The command
palette, Shift-Command-P, also has "New session on" with the name of each connected host.

### Type a command and hear it

1. Type `echo hello` and press Return. VoiceOver speaks what you type, and TRC then speaks "hello".
2. Press Control to stop the speech. In the terminal, this also drops the output TRC has still to say. Pressing Control
   again lets VoiceOver go on.
3. Try `ls /usr/bin`. When more than 20 lines arrive in a second, TRC says how many there were, such as "312 lines of
   output".
4. To silence a session that talks too much, press Shift-Command-A. Press it again to hear it.

TRC can't tell that a program is asking for a password, so VoiceOver may speak its letters as you type them. Use
headphones, or set While typing speak to Nothing first, in your activity for TRC if you made one. Try it with a word that is
no secret, and set it back afterwards.

### Read the screen line by line

1. Press VO-L to hear the line at the cursor. VO-W reads the word and VO-C the letter.
2. Press VO-Up Arrow and VO-Down Arrow for the lines before and after it. The arrow keys alone go to the shell, which
   uses them to recall commands.
3. To hear the last phrase again, press VO-Z.

### Read long output in review mode

1. Press Option-F2. Review mode opens on the cursor's line. It is a read-only text field with everything the session
   kept.
2. Read with the arrow keys. Command-Up Arrow goes to the start and Command-Down Arrow to the end. To read on from there
   without stopping, press VO-Shift-Down Arrow to interact with the text, then VO-A, which may otherwise start at the top.
3. New output doesn't move you, and TRC doesn't read it out. It says "New output" once, with the key that goes to the
   end.
4. Press Escape to go back to the terminal.

### Move between commands and hear failures

1. In the terminal, press Option-Command-Up Arrow. TRC says the last command you ran, and its exit code if it failed.
   Press it again for the one before, and Option-Command-Down Arrow to go forward.
2. Press Option-Command-R to hear the last command's output again. TRC reads up to its last 100 lines.
3. Type `ls /nowhere` and press Return. After the error itself, TRC says "Command failed, exit code 1." The status bar
   keeps it as text.

This works in bash, zsh, fish and PowerShell. [Commands and their output](../commands.md) says why it may not work
somewhere.

### Select, copy and find text

1. For the whole output of the last command, press Option-Command-C. TRC says how many lines it copied.
2. For part of it, open review mode with Option-F2, move to where it starts, hold Shift, and move to where it ends.
   VO-Fn-F6 reads the selection. Command-C copies it.
3. Press Option-F2 to go back to the terminal. Command-V pastes there.
4. To find a word, open review mode again with Option-F2, press Command-F and type the word. TRC says which match you are on, such as "Match
   1 of 17." Return goes to the match before it and Shift-Return to the one after.
5. Press Escape to close Find. The caret is on the match, so you can read around it. Option-F2 then goes back to the terminal,
   where TRC speaks output again.

### Go to another session

1. Press Command-P and type part of a session's name or host. The first match is chosen already: Return opens it, and
   Down Arrow goes on to the next ones. TRC says the opened session's name, host and state.
2. Or press Shift-Command-] (right bracket) for the next session and Shift-Command-[ (left bracket) for the previous
   one.
3. For the list itself, press Command-F6 until you hear "Sessions and hosts". If you land on a host's button or on New host,
   press Shift-Tab until you hear a session. Up and Down Arrow read the sessions
   without opening them, Return opens one, and Shift-F10 has its actions.

### Leave the terminal, quit and come back

1. Command-F6 always leaves the terminal. It goes to the status bar, then the sidebar, then back to the terminal.
2. Press Command-Q. The first time, TRC tells you that your sessions keep running. Choose Quit.
3. Open TRC again. It connects to your hosts by itself and has your sessions in the list. Open one with Command-P.
4. TRC doesn't read out what was printed while you were away. Press Option-Command-R for the last command's output, or
   Option-F2 to read all of it.

## Keys you will use most

| To do this                    | TRC                                                | VoiceOver                          |
| ----------------------------- | -------------------------------------------------- | ---------------------------------- |
| Stop speech                   | Any key in the terminal drops waiting output       | Control                            |
| Silence this session's output | Shift-Command-A                                    | None                               |
| Read the current line         | None                                               | VO-L                               |
| Read everything               | Option-F2, then the arrow keys                     | VO-A                               |
| Hear it again                 | Option-Command-R, the last output                  | VO-Z, the last phrase              |
| Read the selection            | None                                               | VO-Fn-F6                           |
| Previous and next command     | Option-Command-Up Arrow, Option-Command-Down Arrow | None                               |
| Copy it                       | Option-Command-C, the last output                  | VO-Shift-C, the last phrase        |
| Next region                   | Command-F6                                         | None                               |
| Go to a session               | Command-P                                          | None                               |
| New session                   | Command-T                                          | None                               |
| Any command, by name          | Shift-Command-P                                    | None                               |
| Learn the keys                | Option-F1, those for where you are                 | VO-K, what a key does in VoiceOver |
| Send the next key past it     | Shift-Command-K, to the program                    | VO-Tab, to the app                 |

[Keyboard shortcuts](../keyboard.md) has them all.

## With a braille display

No person has tested a braille display with TRC, on any system. This is what it is built to do.

- **In the terminal,** the display shows the line VoiceOver is on, which should follow the terminal's cursor as you
  type.
- **In review mode,** it should follow the caret as you read with the arrow keys. Read long output here, because nothing
  moves you when more arrives. A router key puts the caret on a letter, and with Shift held on the keyboard a second one
  selects up to there.
- **What TRC says** goes to VoiceOver as an announcement, and Show alert messages for duration sets how long those stay.
  Dots 1-3-4-5 with Space list the announcements.
- **For long output,** mute the session with Shift-Command-A and read in review mode, so that messages don't replace the
  line you are on.

## Full-screen programs

In programs such as vim, less and nano, TRC reads the line at the cursor when the cursor moves to another line, or when
that line changes. Within a line, VoiceOver reads the letters you move over.

- **Some programs are silent.** TRC reads nothing while a program hides the cursor, as menus and monitors often do.
  Press Option-F2 to read the screen as it is at that moment. Review mode then has the program's screen, without the
  output before it.
- **A list that keeps changing,** as in htop, is hard to follow by speech. `ps aux` prints the processes once, for
  review mode.
- **git** opens long output in less. `git --no-pager log -20` prints it in the terminal instead.
- **Escape** goes to the program from the terminal, as vim needs. In review mode, it closes review mode.

## Problems and answers

| What happens                                           | What to do                                                                                                                                                                                                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TRC says nothing about output                          | In the command palette, Shift-Command-P, choose "Screen reader mode: on". Then press Shift-Command-A: if TRC says that announcements are on, the session was muted. If it says that they are off, press it again. Output isn't spoken while review mode is open |
| The arrow keys move VoiceOver, not the shell's history | Arrow-key Quick Nav is on. Press VO-Shift-Q                                                                                                                                                                                                                     |
| Letters jump around instead of typing                  | Single-key Quick Nav is on. Press VO-Q                                                                                                                                                                                                                          |
| Command-F6 or Option-F2 does something else            | Hold Fn as well, or [turn on standard function keys](#function-keys-on-a-mac-laptop)                                                                                                                                                                            |
| VO-Fn-F6 says that nothing is selected                 | Select in review mode. Up to version 0.9.0, a selection that touched an empty line could be lost, so update TRC                                                                                                                                                 |
| "Disconnected — input not sent"                        | The connection is down, and what you typed went nowhere. TRC reconnects by itself after a lost connection. Type again once it says so                                                                                                                           |
| TRC can't reach your commands                          | It says why. [Commands and their output](../commands.md) explains each reason                                                                                                                                                                                   |
| You missed what TRC said about a connection            | Shift-Command-N opens the Notifications list, which keeps problems until you dismiss them                                                                                                                                                                       |
| No macOS notification appears                          | Nobody has confirmed that macOS shows them for TRC. The Notifications list has them either way                                                                                                                                                                  |
| You are lost in the window                             | Press Command-F6 until you hear the terminal's name. Option-F1 lists the keys for where you are                                                                                                                                                                 |

[Troubleshooting](../troubleshooting.md) covers connections, the daemon and shells.
