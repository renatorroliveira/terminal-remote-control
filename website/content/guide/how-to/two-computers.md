---
title: 'How to use it from two computers'
description: 'Open the same terminal sessions from a desktop and a laptop with TRC, including the sessions that run on your own Mac or Linux computer.'
weight: 340
---

This page is for people who work on more than one computer, such as a desktop at work and a laptop at home. With
Terminal Remote Control (TRC) on both, you can start something on one and go on with it on the other, or have the same
session open on both at once. It covers sessions on a host you reach from both, and sessions on your own Mac or Linux
computer.

## Settings to change

| Setting                                                         | Value                                          | Why                                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| Change install location, in the host's actions                  | The same on both, `~/.trc` unless you moved it | Both apps then reach the same daemon, and so the same sessions                        |
| Restore after restart, in a session's settings                  | On, the default                                | The session comes back after its computer restarts, whichever of yours connects first |
| Default shell and Programs may write the clipboard, under Hosts | The same on both, if you changed them          | Each computer keeps its own settings; the sessions are shared, the settings aren't    |

Use the same version of TRC on both computers if you can. The newer one updates the daemon on the host, which ends no
session. If the other app is then too old for it, it says so when it connects: update that app.

## Step by step

### The same host from both computers

1. On the first computer, add the host and start a session. [Hosts](../hosts.md) says how. Start something in it, such
   as a build.
2. On the second computer, check that your key reaches the host: `ssh` to it must work without a password.
3. Open TRC there and add the same host. Press Command-F6, or Ctrl+F6, until you are in Sessions and hosts, Tab to New
   host, type the host and choose Add host. Then press its button in the Hosts list, "Connect" and its name, which
   Shift-Tab reaches from the field. TRC lists the sessions that already run there.
4. Open the session. In the session list, move to it with the arrow keys and press Return (Enter), or press Command-P
   (Ctrl+Shift+G) and type part of its name. You see its scrollback and its screen, and what it prints from now on
   arrives on both computers.
5. Type. The session takes the size of this computer's window. The first computer shows it at that size. If it
   has the session open, a screen reader there says "Input from another client".
6. Back at the first computer, move focus to the terminal or type, and the session takes that window's size again.

### Your own computer as the host

The sessions of This computer on a Mac or a Linux computer can be opened from another computer too. A Windows PC can
open sessions elsewhere, but can't be a host for another computer.

1. On the computer with the sessions, let SSH in. On a Mac, open System Settings, General, Sharing, and turn on Remote
   Login. On Linux, run your distribution's SSH server. It must accept your key.
2. On the other computer, check that `ssh you@desktop` works without a password, with your own user and computer name.
3. In TRC there, add `you@desktop` as a host, with the default install location, and connect it. This works while the first computer's
   TRC home is the default, `~/.trc`.
4. The sessions listed under This computer on the first are listed under that host on the second. Open one as above.

## Good to know

- **The size belongs to the computer you used last.** When the other one set it, the status bar and the terminal's
  description say "Size set by another client". A large text size or window zoom gives a session fewer columns, on both
  screens. Focus the terminal, or type, to take the size back.
- **Both can type at once.** With a screen reader, TRC says "Input from another client" once, until the other computer
  has been still for a few seconds. Nothing on the screen shows it. What both type goes to the same program.
- **What both share:** the list of sessions, their names and order, their scrollback, and what you do to them. Stopping
  or closing a session, clearing its scrollback, and Remove daemon take effect for both, and so does Quit and Stop All
  Sessions. To leave the other computer's work alone, choose Quit.
- **What each keeps for itself:** its settings, the "bell" and "new output" marks, and which sessions you muted.
- **Forgetting a host** on one computer, with Forget and leave sessions running, changes nothing on the other.
- **The first computer can be off or asleep** when the sessions run on a host. When they run on that computer itself, it
  must be awake and reachable.
- **Logging out.** On a Linux computer, logging out can end what runs in its sessions;
  [This computer](../this-computer.md) says when. On a Mac it doesn't.
- **A session that the other computer restored** on a Linux computer, before TRC ran there after a restart, has your
  desktop's environment only once you restart the session.
- **If the sessions don't show,** compare the user, the computer's name and the install location on both. A host added
  with another user or another install location has another daemon.
- **Nothing goes between the two computers' apps.** Each connects to the host over SSH on its own, or directly on the
  computer itself.

See also [Sharing a session with another computer](../restore.md#sharing-a-session-with-another-computer),
[Hosts](../hosts.md) and [Connections](../connections.md).
