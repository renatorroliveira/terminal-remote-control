---
title: 'After a restart, and on two computers'
description: 'How TRC brings sessions back after a host restarts, what it saves to disk, how to clear scrollback, and how two computers share a session.'
weight: 60
---

The daemon on each host saves your sessions, so they come back after the host restarts. It can also serve the same
session to several computers at once.

## After a restart

The daemon saves each session's scrollback to disk on the host as it arrives, within 5 seconds of the screen, in a
folder no other user can read under the install location (`~/.trc/sessions`).

When a restart of the host, a logout that ends your processes, or a crash of the daemon's own process for a session ends
a session's processes while it was running, the daemon brings the session back the next time TRC connects. You get the
same shell, name, size, place in the list and environment, in the folder it was last in, below its saved scrollback and
a line such as "Session restored after restart on 2026-11-16 09:30:00 UTC. Previous processes ended." The saved
scrollback is history you can read, select and copy, in [review mode](terminal.md) too. New output continues below the
line.

Only the shell starts. Nothing that ran in it runs again, and variables you exported in the shell are gone.

TRC says how many sessions each host restored, such as "devbox restarted: 3 sessions restored", lists it in
Notifications, and marks each session "restored" until you open it on this computer.

### Sessions that don't come back by themselves

- Sessions you stopped or that had exited stay in the list as they were, with their saved scrollback. So does a session
  whose restore is off, which shows "Ended by restart" or "Processes ended". Close or restart them when you're done.
- A shell that exits, or that something ends on its own, leaves its session "Exited" as always.
- A session whose daemon process ends 3 times within 10 minutes is left "Failed to start" instead of starting again and
  again. Restart starts it again below its saved scrollback.

### The folder it starts in

If the session's folder no longer exists, it starts in your home folder and says so. On Windows it does the same when
the folder leads off your drive letters, such as a folder on a network share or a link to one: a restore never looks at
a folder outside your drive letters. Restarting or duplicating a session, or opening a new one in the open session's
folder, does the same, as the folder comes from what the session reported.

A Windows session started before TRC 0.8.1 would not check its folder, so TRC restarts it only once it has stopped, and
only in a folder on your drive letters. Otherwise it says so, and you can duplicate the session instead.

### What each session keeps

Two switches in a session's Session settings, and in New session with options, choose what it keeps. Both are on for new
sessions.

- **Restore after restart.** Off, the session stays ended after a restart, with its saved scrollback.
- **Save scrollback to disk.** Off, none of its output is written to disk, not even the title its programs set, so it
  comes back without scrollback. Turning it off deletes what was saved. Use it for sessions that print secrets.

Either way, the daemon keeps what bringing a session back needs beside its scrollback: its name, shell, folder, size,
place in the list and the environment variables you gave it in New session with options. Don't put secrets in those
variables.

If the host can't save a session's scrollback, for example because its disk is full, TRC says so once, the session shows
"scrollback not saved", and it keeps running. Saving resumes by itself once it can.

### What starts the daemon again

On a Linux host, or a Mac without a desktop login, nothing starts the daemon when the host boots: TRC registers nothing
outside the install location there. The sessions come back when TRC next connects and starts the daemon. On [This
computer](this-computer.md), and on a Mac host you are logged in to, the system starts it when you log in.

## Clear scrollback

Clear scrollback clears the open session's scrollback in every app that has it open and deletes the copy on disk. TRC
says "Scrollback cleared".

- **Keys:** Command-K on macOS, Ctrl+Shift+L on Windows and Linux.
- **Elsewhere:** the Edit menu, the terminal's context menu or the command palette.

While a full-screen program such as vim runs, the scrollback goes when the program ends. In sessions started before
0.10.1 it comes back then. When a command erases the scrollback itself, as `reset` does, and `clear` on Linux, the copy
on disk goes too.

Closing a session deletes everything saved for it.

## Sharing a session with another computer

The app on another computer can open the same session at the same time. Add the same host there, with the same install
location, and connect it: both see the session's output as it comes, and both can type. [How to use it from two
computers](how-to/two-computers.md) walks through it.

- **Size.** The session's size follows the computer you used last. When the other computer sets it, your terminal shows
  the session at that size, and the status bar and the terminal's description say "Size set by another client". Focus
  the terminal or type to take the size back.
- **Typing.** When the other computer types into the session you have open, a screen reader says "Input from
  another client" once, until it stops typing for a few seconds. Nothing on the screen shows it.
- **Old sessions.** A session started before you updated the host's daemon from 0.2.0 serves one computer at a time
  until you close it. When another computer opens it, your terminal says "Opened on another client — input not sent".
  Open the session again to take it back.
