---
title: 'How to use it with Narrator'
description: 'Narrator settings and TRC settings for the terminal on Windows, scan mode included, and how to run commands and read what they print.'
weight: 240
---

This page is for people who use Windows with Narrator, by speech, in braille or both. With Terminal Remote Control (TRC)
you will start a session, hear what your commands print, read long output at your own pace, copy it, and find out that a
command failed. Everything here works from the keyboard.

Narrator below means the Narrator key: Caps Lock or Insert.

## How this page was checked

A person has used Narrator with TRC, without a script. That is how a fault in version 0.9.0 was found, which 0.9.1
fixed: Narrator could read the top of the screen instead of the text you had selected.

Otherwise only a program has checked it. It reads the terminal's text, cursor, selection and review mode through UI
Automation, the interface Narrator uses, and that TRC's announcements are sent. It can't tell how Narrator speaks them.
The settings below come from Microsoft's Narrator guide, and nobody has tried them as a set with TRC. If something
differs for you, please [report it](https://github.com/renatorroliveira/terminal-remote-control/issues), with your
Windows version.

## Settings of Narrator

Windows+Ctrl+N opens Narrator's settings.

| Setting and its key                                                               | Value                    | Why                                                                                                                                      |
| --------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Scan mode, Narrator+Spacebar                                                      | Off in TRC               | In scan mode, Up and Down Arrow leave the terminal instead of recalling commands. Narrator remembers for each app that you turned it off |
| Have Narrator announce when I type: letters, numbers, and punctuation, Narrator+2 | On                       | TRC never repeats what you type, so this is your typing echo                                                                             |
| Have Narrator announce when I type: words                                         | To taste                 | Useful with letters off                                                                                                                  |
| Punctuation, Narrator+Alt+Left bracket and Narrator+Alt+Right bracket             | Most, or All             | Paths, options and pipes are mostly punctuation. The Default level reads little to none                                                  |
| Verbosity level, Narrator+V                                                       | 3, as it comes, or lower | Lower levels say less about each control                                                                                                 |
| Speech, Narrator+Shift+S                                                          | On                       | Turning it off silences TRC's output too                                                                                                 |

## Settings of TRC

Ctrl+, (comma) opens Settings, with the focus in its search field. TRC needs no change to work with Narrator. These are
the ones worth knowing, with their section in brackets.

| Setting                                                               | Value                                         | Why                                                                                                    |
| --------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Screen-reader mode (Speech and announcements)                         | Automatic, as it comes                        | It turns on when Narrator uses the app, and TRC then speaks new output. Choose On if it stays silent   |
| Announcements (Speech and announcements)                              | Detailed at first, then Brief                 | Brief leaves out the steps of connecting to a host                                                     |
| Shortcut hint on the terminal (Speech and announcements)              | On until you know it                          | Narrator can read the shortcut for accessibility help after the terminal's name                        |
| Lines a second before output is summarized (Speech and announcements) | 20, or fewer                                  | Faster output than this isn't read. You hear how many lines arrived instead                            |
| Sound cues (Sound)                                                    | On, if you like tones                         | Short tones for a failed command, the bell, and connections made and lost. TRC says each of these too  |
| Announce failed commands (Commands)                                   | On, as it comes                               | Says the exit code of a command that failed                                                            |
| Tab moves focus out of the terminal (Keyboard)                        | Off, as it comes                              | The shell needs Tab to complete names. Ctrl+Shift+M turns it on and off                                |
| Plain F6 moves between regions (Keyboard)                             | On, if you don't use htop or mc               | F6 then does what Ctrl+F6 does                                                                         |
| Ctrl+C copies when text is selected (Keyboard)                        | Off, as it comes                              | Ctrl+C then always stops the program, even with a selection you forgot                                 |
| Close sessions that exit cleanly (Sessions)                           | On, or Off to keep them                       | Off keeps a session in the list after `exit`, so you can still read its output                         |
| Scrollback lines (Sessions)                                           | 10,000, or more                               | How far back review mode can read. It counts for sessions you start later                              |
| Notify of a long command that finishes (Background sessions)          | On, if you work in other apps meanwhile       | Posts a Windows notification for a session you don't have open                                         |
| Theme (Appearance)                                                    | A high contrast theme, if you have some sight | [Low vision on Windows](low-vision-windows.md) has more about seeing the terminal, and about Magnifier |

**Leave alone:** Ask before pasting more than one line. It shows you several lines before they go in. One line
that ends with a line break goes in without asking, and some shells run it at once.

[Settings](../settings.md) describes all of them.

## Step by step

### Start Narrator and open a session

1. Start Narrator with Windows+Ctrl+Enter.
2. Open Terminal Remote Control from the Start menu. You may hear "Screen reader mode on." If the app isn't on your computer
   yet, [Install and update](../install.md) has the steps.
3. The first time, TRC sets up "This computer" by itself. That takes a few seconds.
4. Press Ctrl+Shift+T for a session on your computer, in PowerShell. The focus moves to its terminal, and Narrator says
   the session's name and "This computer". If TRC says "No host is connected.", wait a moment and press it again.
5. Press Narrator+Spacebar until Narrator says that scan mode is off.

### Connect to another computer

1. Press Ctrl+F6 until you hear "Sessions and hosts", then Tab until you hear "New host".
2. Type the host as you would after `ssh`, such as `ada@build.example.com`, and press Enter. If suggestions are open,
   the first Enter closes them and a second one adds the host. The field is then empty. TRC says nothing yet, and the
   host isn't connected.
3. Press Shift+Tab once. You are on the button of the host you added, "Connect ada@build.example.com". Press Spacebar.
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

1. Type `echo hello` and press Enter. Narrator speaks what you type, and TRC then speaks "hello".
2. Press Ctrl to stop the speech. In the terminal, this also drops the output TRC has still to say.
3. Try `Get-Command`, or `ls /usr/bin` on Linux. When more than 20 lines arrive in a second, TRC says how many there
   were, such as "312 lines of output".
4. To silence a session that talks too much, press Ctrl+Shift+A. Press it again to hear it.

TRC can't tell that a program is asking for a password, so Narrator may speak its letters as you type them. Use
headphones, or turn speech off first with Narrator+Shift+S, which Narrator has since April 2026, and press it again
afterwards. Try it with a word that is no secret: if you hear it, use headphones. Narrator+2 is not enough: it turns
the letters off, and Narrator can still speak whole words.

### Read the screen line by line

1. Press Narrator+I to hear the line you are on.
2. Press Narrator+U for the line before it and Narrator+O for the line after it. The arrow keys alone go to the shell,
   which uses them to recall commands.
3. To hear the last thing again, press Narrator+X. On Windows 11, Narrator+Alt+X shows a recap of what Narrator said.

### Read long output in review mode

1. Press Alt+F2. Review mode opens on the cursor's line. It is a read-only text field with everything the session kept.
2. Read with the arrow keys. Ctrl+Home goes to the start and Ctrl+End to the end. Narrator+R reads on from where you
   are.
3. New output doesn't move you, and TRC doesn't read it out. It says "New output" once, with the key that goes to the
   end.
4. Press Escape to go back to the terminal.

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
   Narrator+Shift+Down Arrow reads the selection. Ctrl+Shift+C copies it.
3. Press Alt+F2 to go back to the terminal, then paste with Ctrl+Shift+V. TRC also has Ctrl+Insert and Shift+Insert, but Insert may be your Narrator key.
4. To find a word, open review mode again with Alt+F2, press Ctrl+Shift+F and type the word. TRC says which match you are on, such as
   "Match 1 of 17." Enter goes to the match before it and Shift+Enter to the one after.
5. Press Escape to close Find. The caret is on the match, so you can read around it. Alt+F2 then goes back to the terminal,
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

| To do this                    | TRC                                          | Narrator                                            |
| ----------------------------- | -------------------------------------------- | --------------------------------------------------- |
| Stop speech                   | Any key in the terminal drops waiting output | Ctrl                                                |
| Silence this session's output | Ctrl+Shift+A                                 | Narrator+Shift+S, for all speech                    |
| Read the current line         | None                                         | Narrator+I                                          |
| Read everything               | Alt+F2, then the arrow keys                  | Narrator+R, from where you are                      |
| Hear it again                 | Ctrl+Shift+R, the last output                | Narrator+X, the last thing said                     |
| Read the selection            | None                                         | Narrator+Shift+Down Arrow                           |
| Previous and next command     | Ctrl+Up Arrow, Ctrl+Down Arrow               | None                                                |
| Copy it                       | Ctrl+Shift+Y, the last output                | Narrator+Ctrl+X, the last thing said                |
| Where am I                    | Alt+F1, the keys for where you are           | Narrator+Tab for the item, Narrator+T for the title |
| Next region                   | Ctrl+F6                                      | None                                                |
| Go to a session               | Ctrl+Shift+G                                 | None                                                |
| New session                   | Ctrl+Shift+T                                 | None                                                |
| Any command, by name          | Ctrl+Shift+P                                 | None                                                |
| Scan mode on and off          | None                                         | Narrator+Spacebar                                   |
| Send the next key past it     | Ctrl+Shift+K, to the program                 | Narrator+3, to the app                              |

[Keyboard shortcuts](../keyboard.md) has them all.

## With a braille display

No person has tested a braille display with TRC, on any system. This is what it is built to do.

- **Narrator supports displays on a USB or serial port,** not over Bluetooth. Braille has to be installed first, from
  the Braille section of Narrator's settings.
- **In the terminal,** the display should follow the cursor as you type.
- **In review mode,** it should follow the caret as you read with the arrow keys. Read long output here, because nothing
  moves you when more arrives.
- **What TRC says** may show for a moment as a message. Narrator's braille settings say how long. Panning past the end
  of a message dismisses it.
- **For long output,** mute the session with Ctrl+Shift+A and read in review mode, so that messages don't replace the
  line you are on.

## Full-screen programs

In programs such as vim, less and nano, TRC reads the line at the cursor when the cursor moves to another line, or when
that line changes. Within a line, Narrator reads the letters you move over. Scan mode must be off, or the program
doesn't get the arrow keys.

- **Some programs are silent.** TRC reads nothing while a program hides the cursor, as menus and monitors often do.
  Press Alt+F2 to read the screen as it is at that moment. Review mode then has the program's screen, without the output
  before it.
- **A list that keeps changing,** as in htop, is hard to follow by speech. `ps aux` on Linux, or `Get-Process` in
  PowerShell, prints the processes once, for review mode.
- **git** opens long output in less. `git --no-pager log -20` prints it in the terminal instead.

## Problems and answers

| What happens                                            | What to do                                                                                                                                                                                                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TRC says nothing about output                           | In the command palette, Ctrl+Shift+P, choose "Screen reader mode: on". Then press Ctrl+Shift+A: if TRC says that announcements are on, the session was muted. If it says that they are off, press it again. Output isn't spoken while review mode is open |
| Up Arrow leaves the terminal, or letters jump around    | Scan mode is on. Press Narrator+Spacebar                                                                                                                                                                                                                  |
| Narrator reads the top of the screen, not the selection | That was a fault in version 0.9.0. Update TRC                                                                                                                                                                                                             |
| Narrator doesn't say slashes, dashes or pipes           | Raise the punctuation level with Narrator+Alt+Right bracket                                                                                                                                                                                               |
| A TRC shortcut does nothing                             | Press Narrator+3 first, which passes the next keys to the app. You can also change the shortcut in Settings, under Keyboard                                                                                                                               |
| No Windows notification appears                         | They need the installed app, not the one from the zip. The Notifications list, Ctrl+Shift+N, has them either way                                                                                                                                          |
| "Disconnected — input not sent"                         | The connection is down, and what you typed went nowhere. TRC reconnects by itself after a lost connection. Type again once it says so                                                                                                                     |
| TRC can't reach your commands                           | It says why. [Commands and their output](../commands.md) explains each reason                                                                                                                                                                             |
| You are lost in the window                              | Press Ctrl+F6 until you hear the terminal's name. Alt+F1 lists the keys for where you are                                                                                                                                                                 |

PowerShell works as usual with Narrator. It leaves out its line editor only for screen readers that announce themselves
to Windows, as NVDA and JAWS do.

[Troubleshooting](../troubleshooting.md) covers connections, the daemon and shells.
