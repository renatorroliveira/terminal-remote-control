---
title: 'Background sessions'
description: "How TRC tells you that a session you don't have open rang the bell, ended or finished a long command, and how to choose what it says."
weight: 90
---

One session is open at a time; the others keep running in the background. TRC doesn't read out their output. It tells
you when something happens in one of them.

## What TRC reports

| Event                   | When                                                                                          | The session's row says |
| ----------------------- | --------------------------------------------------------------------------------------------- | ---------------------- |
| A bell                  | The session's program rings the bell                                                          | "bell"                 |
| A session that ends     | Its process ends by itself. A session you stop is not reported                                | "ended"                |
| A long command finishes | A command that ran 10 seconds or longer finishes. This needs [shell integration](commands.md) | "command finished"     |

The row shows an icon too, and keeps both until you open the session. It says "new output" while a session has output
you haven't seen.

## Announcements

TRC says each event politely, after what your screen reader is saying, such as "Session build on devbox-1: command
finished, exit code 1." It speaks once per session for a burst of events.

## Notifications from your system

Each event can also post a notification from macOS, Windows or your Linux desktop. This is off until you turn it on.

- A notification names the session and its host, never its output. For a session you haven't named, it gives the shell
  instead of the title a program set.
- Choosing it opens the session.
- A session posts at most one notification of each kind every 10 seconds.
- Notifications make no sound of their own.
- Every event you asked to be notified of also goes to TRC's own [Notifications list](keyboard.md#notifications), in
  case your system doesn't show it.
- On Windows they show only for the installed app, not for one you unpacked from the zip, as the installed app's Start
  menu shortcut carries its identity.

## Settings for background sessions

They are in [Settings](settings.md#background-sessions), under Background sessions: each event can be announced (on by
default), posted as a notification (off by default), or both, and the 10 seconds can change, from 1 to 3,600.

Only sessions that aren't open post notifications. If you leave TRC for another app and want one from the session you
were in, open another session first.

## Going to a session

Press Command-P on macOS, or Ctrl+Shift+G on Windows and Linux, and type part of the session's name. See
[Go to session](keyboard.md#go-to-session).
