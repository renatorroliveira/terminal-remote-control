---
title: 'Sessions'
description: 'Start, open, rename, reorder, stop, restart and close terminal sessions in TRC, read their states, and quit the app while they keep running.'
weight: 50
---

A session is a shell on a host, with its own terminal and scrollback. It belongs to the host's daemon, so it keeps
running when you quit TRC, when the app crashes, and when the connection drops. [Some Linux
hosts](#hosts-that-end-your-programs) are the exception.

## The Sessions list

The Sessions list, at the top of the sidebar, is a tree: each connected host, then its sessions. It is one stop for Tab.

| Action                          | macOS                                                     | Windows and Linux                                         |
| ------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| Move through hosts and sessions | Up and Down Arrow, Home, End, or type the start of a name | Up and Down Arrow, Home, End, or type the start of a name |
| Expand or collapse a host       | Right or Left Arrow, Return, or click its name            | Right or Left Arrow, Enter, or click its name             |
| Go from a session to its host   | Left Arrow                                                | Left Arrow                                                |
| Open a session                  | Return, Space or click                                    | Enter, Space or click                                     |
| Actions for a session or host   | Shift-F10, the Menu key, Control-click or right-click     | Shift+F10, the Menu key or right-click                    |
| Rename a session                | F2                                                        | F2                                                        |

These work anywhere in the window:

| Action                                   | macOS                               | Windows and Linux           |
| ---------------------------------------- | ----------------------------------- | --------------------------- |
| New session, on the open session's host  | Command-T                           | Ctrl+Shift+T                |
| New session with a shell, folder or name | Shift-Command-T                     | Ctrl+Shift+Space            |
| Next and previous session                | Shift-Command-] and Shift-Command-[ | Ctrl+Tab and Ctrl+Shift+Tab |
| Go to any session by name, host or title | Command-P                           | Ctrl+Shift+G                |
| Close the open session                   | Command-W                           | Ctrl+Shift+W                |

[Settings](settings.md), under Keyboard, changes these shortcuts. [Keyboard](keyboard.md) has every shortcut.

Moving through the list doesn't switch sessions. Opening one moves focus to its terminal, and TRC says its name, host
and state, and whether it has output you haven't seen.

Each session's name starts with the last two folders it's working in, such as `src/trc`, with your home folder shown as
`~`, as in `~/src`. TRC shows it once the host has connected. The name itself is the one you gave the session, or else
the title its program sets, or else its shell's name.

## Start a session

The + beside a connected host's name, and the host's actions, offer a new session in its default shell, and one in each
shell it has when there are several. The default is your login shell on the host, or PowerShell on
[Windows](this-computer.md#shells), until you choose another in Settings, under Hosts. These sessions start in your home
folder.

New session (Command-T, or Ctrl+Shift+T on Windows and Linux) starts one on the open session's host. It starts in your
home folder too, or in the open session's folder if Settings, under Sessions, says so.

New session with options asks for the host, the shell, the working folder, a name, and environment variables (one
`NAME=value` per line; `NAME=` removes a variable). Two switches also choose whether the session is [restored after a
restart](restore.md#what-each-session-keeps) and whether its scrollback is saved to disk. They need a daemon of version
0.4.0 or later on the host.

From version 0.11, the working folder can start with `~`, for your home folder on the host, as in `~/src`. If the folder
isn't there, the session starts in your home folder, and its first line says so. From version 0.11, TRC also announces it
and adds it to the [Notifications list](keyboard.md#notifications).

## Session states

A shape at the end of each session says its state: filled while it runs, half filled while it starts or its host
reconnects, hollow while its host is disconnected, and a circle with a dash once it has exited, stopped or failed to
start. Pointing at the shape shows the state's name, and a screen reader reads the state with the session's name:

| State            | What it means                                                   |
| ---------------- | --------------------------------------------------------------- |
| Starting         | The shell is starting                                           |
| Running          | The shell runs                                                  |
| Exited           | The shell ended; the state adds its exit code or signal         |
| Stopped          | You stopped it                                                  |
| Failed to start  | The shell couldn't start, or the session kept ending            |
| Ended by restart | The host restarted, and the session's restore is off            |
| Processes ended  | A logout or a crash ended its processes, and its restore is off |
| Disconnected     | Its host isn't connected                                        |
| Reconnecting     | Its host is reconnecting                                        |

A session can also show:

- "new output" while it has output you haven't seen.
- "bell", "ended" or "command finished" after something happened in it while another was open; see [Background
  sessions](background-sessions.md).
- "restored" until you open a session that its host [restored](restore.md#after-a-restart).
- "scrollback not saved" while the host can't save its scrollback. A screen reader reads why with the host's name.

A screen reader also reads a session's position, such as "2 of 3".

## Session actions

- **Rename** changes the name. An empty name shows the title the program sets.
- **Session settings** has two switches: restore after a restart, and save the scrollback to disk.
- **Stop** asks the program to end, asks more firmly after the seconds Settings sets (5 by default), and forces it
  after as many again. On Windows it asks
  the shell to close, as closing its window does.
- **Restart** starts the same shell again, in the same folder and environment. The scrollback stays.
- **Duplicate** starts a new session with the same shell and folder.
- **Move up** and **Move down** reorder the host's sessions. You can also drag a session up or down its host's list.
- **Close** asks first, because it deletes the session and its scrollback, on the host's disk too.

Close Session is also in the menus: Session on macOS, File on Windows and Linux. It closes the open session the same
way, whether it runs or has ended. The command palette (Shift-Command-P on macOS, Ctrl+Shift+P on Windows and Linux)
lists the open session's actions too.

## When a session ends

Type `exit`, or end its program. A session that exits cleanly (code 0) leaves the list, unless you turn off "Close
sessions that exit cleanly" in Settings, under Sessions. One that failed stays, so you can read its last output.

While an ended session is open, a banner above its terminal says why it ended, and a screen reader reads it when it
ends. Its Restart Session button starts the shell again below the scrollback, and Remove Session asks, then takes it out
of the list.

## Quit the app

Sessions keep running on the host when you quit the app, when it crashes or is forced to quit, and when the connection
drops. When the app connects again, it lists them, and opening one shows its screen as the host has it now, with the
output it wrote while you were away. They also come back after the host restarts; see [After a
restart](restore.md#after-a-restart).

The first time you quit while sessions run, TRC says that they keep running and offers Quit, Quit and Stop All Sessions,
and Cancel. It doesn't ask again.

To end every session, choose Quit and Stop All Sessions in the command palette, in the Terminal Remote Control menu on
macOS or in the File menu on Linux. On Windows, the File menu calls it Exit and Stop All Sessions. TRC says how many
sessions on how many hosts it will stop, and names any host that isn't connected, where sessions keep running. Once you
confirm, it stops them and quits. If a host refuses, TRC stays open and says which.

## Hosts that end your programs

On a Linux host where your user has lingering on (`loginctl enable-linger`), the host's systemd keeps the TRC daemon
running and restarts it if it fails. Elsewhere the daemon runs on its own. Either way your sessions outlive the
connection.

The exception is a host that ends your processes when your last connection closes (`KillUserProcesses=yes`) while
lingering is off. Its status says "Connected; programs end when its last connection closes", and TRC warns you before
the first session you create there. The sessions themselves come back the next time TRC connects, each in a new shell
below its [saved scrollback](restore.md#after-a-restart), but whatever ran in them has ended. TRC never turns lingering
on for you; the host's administrator can.

[This computer](this-computer.md#what-survives) says what logging out of your own computer does.
