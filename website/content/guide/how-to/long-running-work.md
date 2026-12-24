---
title: 'How to use it for long-running work'
description: 'Start a build or a test run on a server in TRC, close your laptop, and come back to its output later, with no need for tmux or screen.'
weight: 310
---

This page is for people who start work on a server that takes hours, and now keep it alive with tmux or screen. Terminal
Remote Control (TRC) keeps every session on the server itself, so there is nothing to start first and nothing to attach
to. You will start a long command, close your laptop, come back, and find out how the command ended.

## Settings to change

Open Settings with Command-, on macOS, or Ctrl+, on Windows and Linux. The section is in brackets.

| Setting                                                       | Value           | Why                                                                                              |
| ------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------ |
| Scrollback lines (Sessions)                                   | Up to 100,000   | Keeps more of a long output. The default is 10,000. It counts for sessions you start later.      |
| Notify of a long command that finishes (Background sessions)  | On              | Your system tells you, also while you work in another app, for a session that isn't open in TRC. |
| Notify of a session that ends (Background sessions)           | On              | The same when the shell itself ends.                                                             |
| Seconds before a command counts as long (Background sessions) | 60, for example | The default, 10, also tells you about short commands.                                            |

With a screen reader, TRC already says both. On Windows, notifications need the installed app, not the one from the zip.

## Step by step

1. Add the server if TRC doesn't have it. In the sidebar, type it in the New host field as you would after `ssh`, and
   choose Add host. Then connect it with its button in the Hosts list, "Connect" and its name, which Shift-Tab reaches
   from the field. TRC installs its daemon there, with no root and no packages.
2. Start a session with a name: press Shift-Command-T on macOS, or Ctrl+Shift+Space on Windows and Linux. Choose the
   server, type a name such as `build`, and choose Create.
3. Start the work, for example `make all`.
4. Open another session, also if you then go on in another app: TRC posts no notification and sets no badge for the session you have open.
   When the command finishes, the row of its session in the sidebar shows "command finished" until you open it. With the
   settings above, your system notifies you too, and the Notifications list keeps a line such as "Session build on
   devbox: command finished, exit code 1.", which a screen reader also says.
5. Close the laptop, or quit TRC. The first time you quit while sessions run, TRC says that they keep running. Choose
   Quit, not Quit and Stop All Sessions.
6. Come back. When your computer wakes, TRC reconnects by itself. If you quit it, open it: it connects to every host,
   and your sessions are in the list.
7. Go to the session: press Command-P on macOS, or Ctrl+Shift+G on Windows and Linux, type part of `build`, and press
   Return or Enter. The terminal has the output written while you were away.
8. To go to where the command started, press Option-Command-Up on macOS, or Ctrl+Up on Windows and Linux. With a screen
   reader, TRC also says if it failed, and Option-Command-R or Ctrl+Shift+R reads the end of its output.
9. Find out how the command ended. If TRC was connected when it did, and you had another session open, the Notifications
   list has the exit code: press Shift-Command-N on macOS, or Ctrl+Shift+N on Windows and Linux. Otherwise ask the shell
   before you run anything else: `echo $?` in bash and zsh, `echo $status` in fish, or `$LASTEXITCODE` in PowerShell. 0
   means that it succeeded.
10. When you no longer need the output, close the session with Command-W on macOS, or Ctrl+Shift+W on Windows and Linux.
    TRC asks first, because closing deletes the session and its output.

## Look in from another computer

Add the same server to TRC on another computer, and the session is in its list too. Both computers can have it open at
once: both see the output, and both can type. [How to use it from two computers](two-computers.md) has the details.

## Good to know

- **A restart of the server ends your command.** TRC brings the session back in the same folder, with a new shell below
  the saved output, and never runs a command again. If the work can carry on from where it stopped, start it again
  yourself.
- **Some servers end your programs when you disconnect.** Where `KillUserProcesses=yes` is set and lingering is off for
  your user, the host's status says "Connected; programs end when its last connection closes", and TRC warns you before
  your first session there. Ask the administrator to run `loginctl enable-linger` for your user. Until then, the work
  ends when you quit TRC or the connection drops.
- **This computer** runs sessions the same way, but your work pauses while it sleeps. Logging out ends it on Windows,
  and on Linux with systemd unless your user has lingering on. [This computer](../this-computer.md#what-survives) has
  the details.
- **TRC tells you about a finished command only while it runs and is connected to the server.** For one that finished
  while you were away, do steps 7 to 9.
- **Telling you how a command ended needs shell integration.** bash, zsh, fish and PowerShell have it. In other shells,
  such as `sh`, you still hear that a session ended. See [Commands](../commands.md).
- **Output beyond the scrollback is gone.** For a log you must have whole, write it to a file, as in
  `make all > build.log 2>&1`, and follow it with `tail -f build.log` in another session.
- **The output is saved on the server's disk**, in a folder no other user can read. For work that prints secrets, turn
  off Save scrollback to disk in the session's [settings](../restore.md#what-each-session-keeps).
- **Only TRC opens a TRC session.** From a computer without TRC, plain `ssh` can't reach it. If you need that, run tmux
  or screen inside a TRC session.

## Read more

- [Sessions](../sessions.md): names, states, stopping and closing.
- [Background sessions](../background-sessions.md): every event TRC tells you about.
- [Connections](../connections.md): what happens when a connection drops.
- [After a restart, and on two computers](../restore.md): what is saved, and what comes back.
