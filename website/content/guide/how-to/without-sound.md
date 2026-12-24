---
title: 'How to use it without sound'
description: 'What TRC shows instead of playing or saying: the bell in the status bar, badges in the session list, notifications, and what has no sign yet.'
weight: 290
---

This page is for people who are deaf or hard of hearing, and for anyone who works with the sound off, who use Terminal
Remote Control (TRC) by looking at it. At the end you will know where each event shows, have your system tell you when a
long command finishes, and know the few messages that TRC gives to screen readers alone.

If you are deaf and use a braille display, read the page for your screen reader: [VoiceOver](voiceover.md),
[NVDA](nvda.md), [JAWS](jaws.md) or [Orca](orca.md).

## How this page was checked

The table of what shows where comes from the app's code, and automated checks cover the bell, the badges, the state of
the last command and the notices over the terminal. Nobody who is deaf has recorded a try of TRC with this page in hand.

If you missed something because TRC didn't show it, please [report
it](https://github.com/renatorroliveira/terminal-remote-control/issues).

## What TRC does with sound

TRC is silent as you install it. It has short tones, called sound cues, and they are off until you turn them on in
Settings, under Sound. It has no voice of its own: where this guide says that TRC "says" something, it hands the text to
your screen reader, if you run one. A program that rings the terminal's bell makes no sound and no flash.

| Event                                            | Where it shows                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| A program rings the bell in the open session     | "Bell" in the status bar, for 3 seconds                                                                                            |
| A program rings the bell in another session      | "bell" and an icon on its row in the session list, until you open it                                                               |
| A command ends in the open session               | "Last command succeeded" or "Last command failed, exit code 2" in the status bar, until the next one ends                          |
| A long command ends in another session           | "command finished" and an icon on its row, until you open it                                                                       |
| Another session ends                             | "ended" and an icon on its row, unless it ended cleanly and left the list. See Settings of TRC                                     |
| The open session ends                            | A banner above the terminal: "This session ended", why, and Restart Session                                                        |
| Output arrives in another session                | "new output" on its row, until you open it                                                                                         |
| Output arrives below while you are scrolled back | A "New output below" button over the terminal                                                                                      |
| You type and nothing is sent                     | A notice at the top of the terminal, such as "Reconnecting — input not sent"                                                       |
| A connection drops, fails or comes back          | The host's state in the session list and the status bar, and a new number on the Notifications button. The list keeps each message |
| ssh waits for your security key                  | "Touch your security key for" and the host's name, as its state in the session list, if the host is there. See the next section    |
| A host restored your sessions after a restart    | "restored" on each row, and a line in the Notifications list                                                                       |

The badges, and the hosts' states in the session list, are words. A session's own state is a shape at the end of its
row: point at it to read the word.

## What TRC only tells a screen reader

These messages show nowhere on the screen yet. None is lost work, but it helps to know them.

- **The steps of connecting to a host that isn't in the session list,** such as one you added a moment ago, and the
  request to touch your security key for it. In the Hosts list only the icon of its button changes. Details, in the
  host's actions (right-click it), has the state in words, and the host joins the session list once it is connected.
- **The connection works,** after Test connection. When it doesn't, a dialog says why.
- **Copied the last command's output.** Nothing shows that it worked. Paste to check.
- **Read last command output.** The command is for a screen reader and shows nothing.
- **Why moving between commands, or copying output, does nothing:** no command has run yet, there is no earlier or later
  one, the shell doesn't mark its commands, or a full-screen program is running. [Commands](../commands.md) lists the reasons.
- **Why New session does nothing:** no host is connected.
- **Why a link doesn't open, or the list of links doesn't:** TRC refuses that kind of link, or none is on the screen.
- **New output while review mode is open.** It waits at the end of the text, where Ctrl+End or Command-Down Arrow goes.
- **A copy of more lines than assistive technology sees.** All of them are copied.
- **The next key goes to the terminal,** after Send next key.
- **A program put text on the clipboard,** on a host where you allow that.
- **Input from another client:** someone, or you on another computer, types in the same session. When the other computer
  sets the size, the status bar does say "Size set by another client".

## Settings of your system

TRC can post a notification from your system when something happens in a session that isn't open. Those notifications
make no sound, so settings that flash the screen when a sound plays may not react to them. Make the notifications stay
longer instead.

| System     | Setting and its place                                                                                | Value                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| macOS      | Allow notifications, and the alert style, in System Settings, Notifications, Terminal Remote Control | Allowed, and Persistent, which macOS 15 calls Alerts: they stay until you dismiss them |
| Windows    | Dismiss notifications after this amount of time, in Settings, Accessibility, Visual effects          | Longer than the 5 seconds it starts with                                               |
| GNOME      | Notifications, in Settings                                                                           | On for Terminal Remote Control, and Do Not Disturb off                                 |
| KDE Plasma | Hide after, in the notification settings of System Settings                                          | Up to 120 seconds                                                                      |

For the sounds of other apps, macOS has "Flash the screen when an alert sound occurs" in Accessibility, Audio; Windows
has "Flash my screen during audio notifications" in Accessibility, Audio; GNOME has Visual Alerts in Accessibility,
Hearing; and KDE Plasma has "Visual bell" in Accessibility, System Bell. They aren't needed for TRC.

## Settings of TRC

Open Settings with Command-, on macOS or Ctrl+, on Windows and Linux.

| Setting                                                         | Value                                     | Why                                                                                                                       |
| --------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Notify of a long command that finishes, in Background sessions  | On                                        | You see it while you work in another app, for a session that isn't open. It is off at first                               |
| Notify of a session that ends, in Background sessions           | On                                        | The same                                                                                                                  |
| Notify of a bell, in Background sessions                        | On, if your programs ring it for a reason | Some ring it at every Tab that finds nothing                                                                              |
| Seconds before a command counts as long, in Background sessions | 10, or more                               | Raise it if you get too many                                                                                              |
| Close sessions that exit cleanly, in Sessions                   | Off                                       | A session that ends stays, with "ended" on its row. On, as it comes, one that ends cleanly leaves the list without a sign |
| Shell integration, in Hosts                                     | On, as it comes                           | Without it TRC can't show how a command ended, nor that a long one finished                                               |
| Sound cues, in Sound                                            | Off, as they come                         | Everything they play also shows                                                                                           |

The three "Announce" settings beside them are for screen readers. Leave them; they change nothing you see.

The first time TRC posts a notification, macOS asks whether it may. Allow it. Nobody has recorded that these
notifications show on macOS; if none does, TRC's own Notifications list still has the event. On Windows, notifications
come only from the installed app, not from one you unpacked from the zip.

## Step by step

### Know when a long command is done

1. Open Terminal Remote Control and wait until "This computer" says Connected.
2. Open Settings, choose Background sessions, and turn on "Notify of a long command that finishes". Press Escape.
3. Press Command-T, or Ctrl+Shift+T on Windows and Linux, for a session, and once more for a second one.
4. In the second, type `sleep 15` and press Return, then open the first session from the session list. A session you are
   looking at posts no notification, so leave the long command in one that isn't open.
5. After 15 seconds, its row says "command finished", and your system shows a notification with the session's name and
   how the command ended. Choose the notification, or the row, to go there.

### Read what happened while you were away

1. Look down the session list for "command finished", "ended", "bell" and "new output". Opening a session clears them.
2. For how a command ended, look in the Notifications list, such as "command finished, exit code 1". The status bar
   knows only the commands that ended while their session was open.
3. Open the Notifications list: the button with a bell and a number at the end of the status bar, Shift-Command-N, or
   Ctrl+Shift+N. It has lost connections and every event you asked to be notified of, with the time.
4. For long output, go back to its command with Option-Command-Up, or Ctrl+Up on Windows and Linux, and scroll from
   there. Copy it all with Option-Command-C, or Ctrl+Shift+Y.
5. For another session, press Command-P, or Ctrl+Shift+G, type part of its name, and choose it.

## Keys you will use most

| Action                         | macOS                            | Windows and Linux        |
| ------------------------------ | -------------------------------- | ------------------------ |
| Notifications list             | Shift-Command-N                  | Ctrl+Shift+N             |
| Go to a session by name        | Command-P                        | Ctrl+Shift+G             |
| Next session, previous session | Shift-Command-], Shift-Command-[ | Ctrl+Tab, Ctrl+Shift+Tab |
| Go to the command before       | Option-Command-Up                | Ctrl+Up                  |
| Copy the last command's output | Option-Command-C                 | Ctrl+Shift+Y             |
| Show or hide the sidebar       | Control-Command-S                | Ctrl+Shift+S             |

Keep the sidebar in view: the badges are there. [Keyboard shortcuts](../keyboard.md) lists every key.

## Problems and answers

| What happens                                   | What to do                                                                                                                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No notification comes                          | Look in TRC's Notifications list: if the event is there, your system held it back. Check its notification settings and Do Not Disturb. If it isn't there, the setting is off or the session was open. |
| The status bar never shows how a command ended | The shell doesn't mark its commands. bash, zsh, fish and PowerShell do; see [Commands](../commands.md).                                                                                               |
| A session vanished from the list               | It ended cleanly. Turn off "Close sessions that exit cleanly".                                                                                                                                        |
| "Bell" is gone before you look                 | It stays 3 seconds. Work in another session: the "bell" badge stays until you open that row.                                                                                                          |
| Typing has no effect                           | Read the notice at the top of the terminal: the host may be reconnecting. What you typed was not kept.                                                                                                |

[Background sessions](../background-sessions.md) has more on badges and notifications, and
[Connections](../connections.md) on what each state means.
