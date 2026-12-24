---
title: 'How to use it with Orca'
description: 'Orca settings and TRC settings for the terminal on Linux, and how to run commands, read long output, and copy it by speech or braille.'
weight: 250
---

This page is for people who use a Linux desktop with Orca, by speech, in braille or both. With Terminal Remote Control
(TRC) you will start a session, hear what your commands print, read long output at your own pace, copy it, and find out
that a command failed. Everything here works from the keyboard.

Orca below means the Orca modifier: Insert in the desktop layout, Caps Lock in the laptop layout. KP means a key on the
numeric keypad. Where the laptop layout has other keys, they are in brackets.

## How this page was checked

Nobody has listened to Orca with TRC and recorded it. Orca 50 did run with TRC on a test GNOME desktop, where a program
read what Orca sent to its speech: typed letters, the prompt, the letter at the cursor after Backspace, a selected word, and a command's output,
once.

Other automated checks read the terminal's text, cursor, selection and review mode through AT-SPI, the interface Orca
uses, on X11 and in GNOME on Wayland. They can't tell how it sounds to work this way for an hour, and nobody has tried
the settings below as a set. If something differs for you, please
[report it](https://github.com/renatorroliveira/terminal-remote-control/issues), with your desktop and Orca version.

## Settings of Orca

Orca+Space opens Orca's preferences. Ctrl+Orca+Space opens them for the program in front, so with TRC in front your
changes count for TRC alone. The names below are those of Orca 50. Earlier versions say "Echo by word",
"Speak description", "Speak child position" and "Enable flash messages", and may have them in another place.

| Setting and its place        | Value                                      | Why                                                                                                          |
| ---------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Key echo, in Echo            | On, as it comes                            | TRC never repeats what you type, so this is your typing echo                                                 |
| Word, in Echo                | To taste                                   | Useful if single letters are too much                                                                        |
| Punctuation level, in Speech | Most, as it comes, or All                  | Paths, options and pipes are mostly punctuation                                                              |
| Description, in Speech       | On, as it comes                            | Orca can then read TRC's shortcut hint after the terminal's name                                             |
| Position in set, in Speech   | On, if you have many sessions              | Tells you which of how many sessions you are on in the list                                                  |
| Speech, Orca+S               | On                                         | Turning it off silences TRC's output too                                                                     |
| Sleep mode, Ctrl+Alt+Shift+Q | Off                                        | In sleep mode, Orca does nothing in the app. Recent versions can turn it on by themselves for apps you chose |
| Speak object under mouse     | Off, as it comes, unless you use the mouse | Reads the line under the pointer in the terminal                                                             |
| Flash messages, in Braille   | On, as it comes                            | What TRC says can appear on the display for a moment                                                         |

Orca+A switches between browse mode and focus mode in web content. In the terminal, you want focus mode, which leaves
your keys to the shell. Pressed twice quickly, Orca+A keeps focus mode on.

## Settings of TRC

Ctrl+, (comma) opens Settings, with the focus in its search field. TRC needs no change to work with Orca. These are the
ones worth knowing, with their section in brackets.

| Setting                                                               | Value                                         | Why                                                                                                             |
| --------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Screen-reader mode (Speech and announcements)                         | Automatic, as it comes                        | It turns on within a second of Orca using the app, and TRC then speaks new output. Choose On if it stays silent |
| Announcements (Speech and announcements)                              | Detailed at first, then Brief                 | Brief leaves out the steps of connecting to a host                                                              |
| Shortcut hint on the terminal (Speech and announcements)              | On until you know it                          | Orca can read the shortcut for accessibility help after the terminal's name                                     |
| Lines a second before output is summarized (Speech and announcements) | 20, or fewer                                  | Faster output than this isn't read. You hear how many lines arrived instead                                     |
| Sound cues (Sound)                                                    | On, if you like tones                         | Short tones for a failed command, the bell, and connections made and lost. TRC says each of these too           |
| Announce failed commands (Commands)                                   | On, as it comes                               | Says the exit code of a command that failed                                                                     |
| Tab moves focus out of the terminal (Keyboard)                        | Off, as it comes                              | The shell needs Tab to complete names. Ctrl+Shift+M turns it on and off                                         |
| Plain F6 moves between regions (Keyboard)                             | On, if you don't use htop or mc               | F6 then does what Ctrl+F6 does                                                                                  |
| Ctrl+C copies when text is selected (Keyboard)                        | Off, as it comes                              | Ctrl+C then always stops the program, even with a selection you forgot                                          |
| Close sessions that exit cleanly (Sessions)                           | On, or Off to keep them                       | Off keeps a session in the list after `exit`, so you can still read its output                                  |
| Scrollback lines (Sessions)                                           | 10,000, or more                               | How far back review mode can read. It counts for sessions you start later                                       |
| Notify of a long command that finishes (Background sessions)          | On, if you work in other apps meanwhile       | Posts a desktop notification for a session you don't have open                                                  |
| Theme (Appearance)                                                    | A high contrast theme, if you have some sight | [Low vision on Linux](low-vision-linux.md) has more about seeing the terminal                                   |

**Leave alone:** Ask before pasting more than one line. It shows you several lines before they go in. One line
that ends with a line break goes in without asking, and some shells run it at once.

[Settings](../settings.md) describes all of them.

## Step by step

### Start Orca and open a session

1. Turn Orca on with Super+Alt+S, before or after you open TRC.
2. Open Terminal Remote Control from your desktop's list of apps, or run `terminal-remote-control-desktop`. You may hear
   "Screen reader mode on." If the app isn't on your computer yet, [Install and update](../install.md) has the steps.
3. The first time, TRC sets up "This computer" by itself. That takes a few seconds.
4. Press Ctrl+Shift+T for a session on your computer. The focus moves to its terminal, and Orca says the session's name
   and "This computer". If TRC says "No host is connected.", wait a moment and press it again.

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

1. Type `echo hello` and press Enter. Orca speaks what you type, and TRC then speaks "hello".
2. Press Ctrl to stop the speech. In the terminal, this also drops the output TRC has still to say.
3. Try `ls /usr/bin`. When more than 20 lines arrive in a second, TRC says how many there were, such as "312 lines of
   output".
4. To silence a session that talks too much, press Ctrl+Shift+A. Press it again to hear it.

Neither TRC nor Orca can tell that a program in TRC is asking for a password, so Orca may speak its letters as you type
them. Use headphones, or turn speech off first with Orca+S. Press it again afterwards.

### Read the screen line by line

1. Use Orca's flat review: KP 7, KP 8 and KP 9 read the previous, the current and the next line (Orca+U, Orca+I and
   Orca+O). The arrow keys alone go to the shell, which uses them to recall commands.
2. KP 5 reads the word (Orca+K), and KP 2 the letter (Orca+Comma).
3. Orca+KP 7 goes to the first line (Orca+Ctrl+U), and Orca+KP 9 to the last (Orca+Ctrl+O).
4. KP Subtract leaves flat review (Orca+P).

### Read long output in review mode

1. Press Ctrl+Shift+F2. Review mode opens on the cursor's line. It is a read-only text field with everything the session
   kept.
2. Read with the arrow keys. Ctrl+Home goes to the start and Ctrl+End to the end. KP Plus reads on without stopping
   (Orca+Semicolon).
3. New output doesn't move you, and TRC doesn't read it out. It says "New output" once, with the key that goes to the
   end.
4. Press Escape to go back to the terminal.

### Move between commands and hear failures

1. In the terminal, press Ctrl+Up Arrow. TRC says the last command you ran, and its exit code if it failed. Press it
   again for the one before, and Ctrl+Down Arrow to go forward.
2. Press Ctrl+Shift+R to hear the last command's output again. TRC reads up to its last 100 lines.
3. Type `ls /nowhere` and press Enter. After the error itself, TRC says "Command failed, exit code 2." The status bar
   keeps it as text.

This works in bash, zsh, fish and PowerShell. [Commands and their output](../commands.md) says why it may not work
somewhere.

### Select, copy and find text

1. For the whole output of the last command, press Ctrl+Shift+Y. TRC says how many lines it copied.
2. For part of it, open review mode with Ctrl+Shift+F2, move to where it starts, hold Shift, and move to where it ends.
   Orca+Shift+Up Arrow reads the selection. Ctrl+Shift+C copies it.
3. Press Ctrl+Shift+F2 to go back to the terminal, then paste with Ctrl+Shift+V. TRC also has Ctrl+Insert and Shift+Insert, but Insert may be your Orca modifier.
4. To find a word, open review mode again with Ctrl+Shift+F2, press Ctrl+Shift+F and type the word. TRC says which match you are on, such as
   "Match 1 of 17." Enter goes to the match before it and Shift+Enter to the one after.
5. Press Escape to close Find. The caret is on the match, so you can read around it. Ctrl+Shift+F2 then goes back to the terminal,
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
2. For the menus, press Ctrl+F6 and then F10. They are File, Edit, View, Terminal and Help. In the terminal, F10 goes to
   the program.
3. Close the window with Alt+F4, or your desktop's own key. The first time, TRC tells you that your sessions keep
   running. Choose Quit.
4. Open TRC again. It connects to your hosts by itself and has your sessions in the list. Open one with Ctrl+Shift+G.
5. TRC doesn't read out what was printed while you were away. Press Ctrl+Shift+R for the last command's output, or
   Ctrl+Shift+F2 to read all of it.

Logging out of your desktop can end the sessions on this computer, though not those on other hosts.
[This computer](../this-computer.md) says when, and how to keep them.

## Keys you will use most

| To do this                       | TRC                                          | Orca                                                                           |
| -------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------ |
| Stop speech                      | Any key in the terminal drops waiting output | Ctrl, or any other key                                                         |
| Silence this session's output    | Ctrl+Shift+A                                 | Orca+S, for all speech                                                         |
| Read the current line            | None                                         | KP 8 (Orca+I)                                                                  |
| Read everything                  | Ctrl+Shift+F2, then the arrow keys           | KP Plus (Orca+Semicolon)                                                       |
| Hear the last output again       | Ctrl+Shift+R                                 | None                                                                           |
| Read the selection               | None                                         | Orca+Shift+Up Arrow                                                            |
| Previous and next command        | Ctrl+Up Arrow, Ctrl+Down Arrow               | None                                                                           |
| Copy the last output             | Ctrl+Shift+Y                                 | None                                                                           |
| Where am I                       | Ctrl+Shift+F1, the keys for where you are    | KP Enter (Orca+Return) for the focus, Orca+KP Enter (Orca+Slash) for the title |
| Next region                      | Ctrl+F6                                      | None                                                                           |
| Go to a session                  | Ctrl+Shift+G                                 | None                                                                           |
| New session                      | Ctrl+Shift+T                                 | None                                                                           |
| Any command, by name             | Ctrl+Shift+P                                 | None                                                                           |
| Learn the keys                   | Ctrl+Shift+F1                                | Orca+H, what a key does in Orca                                                |
| Send the next key to the program | Ctrl+Shift+K                                 | None                                                                           |

[Keyboard shortcuts](../keyboard.md) has them all.

## With a braille display

No person has tested a braille display with TRC, on any system. This is what it is built to do.

- **Orca needs BrlTTY** for braille, and "Braille support" in its preferences, "Enable Braille Support" before Orca 50.
- **In the terminal,** the display should follow the cursor as you type.
- **In review mode,** it should follow the caret as you read with the arrow keys. Read long output here, because nothing
  moves you when more arrives.
- **What TRC says** can show as a flash message, for 5 seconds unless you change that. Orca can also keep flash messages
  until you dismiss them.
- **For long output,** mute the session with Ctrl+Shift+A and read in review mode, so that messages don't replace the
  line you are on.

## Full-screen programs

In programs such as vim, less and nano, TRC reads the line at the cursor when the cursor moves to another line, or when
that line changes. Within a line, Orca reads the letters you move over.

- **Some programs are silent.** TRC reads nothing while a program hides the cursor, as menus and monitors often do.
  Press Ctrl+Shift+F2 to read the screen as it is at that moment. Review mode then has the program's screen, without the
  output before it. Flat review reads the screen too.
- **A list that keeps changing,** as in htop, is hard to follow by speech. `ps aux` prints the processes once, for
  review mode.
- **git** opens long output in less. `git --no-pager log -20` prints it in the terminal instead.
- **Escape** goes to the program from the terminal, as vim needs. In review mode, it closes review mode.

## Problems and answers

| What happens                                             | What to do                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orca says nothing in TRC                                 | Check that Orca speaks in other apps. If it does in none, log out and in again: Orca and TRC meet on the desktop's accessibility bus, which starts with your login. If only TRC is silent, sleep mode may be on: press Ctrl+Alt+Shift+Q, and once more if Orca says that it is now on |
| Orca reads the window, but TRC doesn't speak output      | In the command palette, Ctrl+Shift+P, choose "Screen reader mode: on". Then press Ctrl+Shift+A: if TRC says that announcements are on, the session was muted. If it says that they are off, press it again. Output isn't spoken while review mode is open                             |
| A command you recall with Up Arrow is read twice         | This can happen: Orca reads the new line, and so does TRC. Nothing is typed twice                                                                                                                                                                                                     |
| Mouse review reads the wrong word                        | On GNOME with Wayland, Orca doesn't learn where a window is unless it is maximized. It finds the right line, but words in it can be off. Maximize the window                                                                                                                          |
| Arrow keys read the window instead of reaching the shell | Orca is in browse mode. Press Orca+A                                                                                                                                                                                                                                                  |
| No desktop notification appears                          | The Notifications list, Ctrl+Shift+N, keeps each one you asked for                                                                                                                                                                                                                    |
| "Disconnected — input not sent"                          | The connection is down, and what you typed went nowhere. TRC reconnects by itself after a lost connection. Type again once it says so                                                                                                                                                 |
| TRC can't reach your commands                            | It says why. [Commands and their output](../commands.md) explains each reason                                                                                                                                                                                                         |
| You are lost in the window                               | Press Ctrl+F6 until you hear the terminal's name. Ctrl+Shift+F1 lists the keys for where you are                                                                                                                                                                                      |

[Troubleshooting](../troubleshooting.md) covers connections, the daemon and shells.
