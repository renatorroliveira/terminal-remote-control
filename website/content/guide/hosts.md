---
title: 'Hosts'
description: 'Add a Linux or macOS host to TRC, trust its host key, and use its actions: details, daemon upgrade, install location, removal and Forget.'
weight: 30
---

A host is a Linux computer or a Mac that you reach with `ssh` and a key. [Install and update](install.md#on-each-host)
says what a host needs. The sidebar's Hosts section lists This computer first, then your hosts in the order you added
them, and ends with the New host field.

## Add a host

1. Move to the sidebar with Command-F6 on macOS, or Ctrl+F6 on Windows and Linux. Press Tab until you reach New host.
2. Type the host as you would after `ssh`: an alias from your SSH config (`devbox`), or `user@host`, `host:port` or
   `user@host:port`. An IPv6 address with a port goes in brackets, as in `[2001:db8::7]:2222`. As you type, TRC offers
   hosts you added before and the `Host` entries of your `~/.ssh/config` and the files it includes. Press Down Arrow to
   pick one.
3. Press Return or Enter, or choose Add host. While the list of suggestions is open, the first press closes it and the
   second adds the host. The host joins the Hosts list as "Not connected".
4. Connect it. From the New host field, Shift-Tab goes to the button of the host you added, such as "Connect devbox";
   press Space. With a mouse, choose the round button at the end of the host's row. The command palette and the host's
   actions have Connect as well.
5. Start a session on it. While its button has focus, press Shift-F10 (Shift+F10, or the Menu key) for the host's actions,
   and press Return or Enter on the first, "New session on devbox". The + beside the host's name in the Sessions list does
   the same.

The first time, TRC installs its daemon, `trcd`, under `~/.trc` on the host, which takes a few seconds. Each step shows in
the host's state, and TRC says when it starts to connect and when it has connected. From then on it connects to the host by
itself whenever the app opens.

To log in as another user than your SSH config names, put it in the host, as `user@host`.

On a Mac host, the daemon is a LaunchAgent while you're logged in to that Mac's desktop, so it starts at login there.
Otherwise it runs on its own, and after that Mac restarts, its sessions come back when you connect again.

## How TRC uses your SSH setup

TRC uses the SSH setup you have: `~/.ssh/config` (aliases, `ProxyCommand`, `ProxyJump`, ports, users), your agent and
your `known_hosts`. On Windows, the config and `known_hosts` are in `%USERPROFILE%\.ssh`. It never changes your SSH
configuration or your keys.

- **The known hosts file** is the one file TRC writes, and only when you trust a new host key. OpenSSH itself may
  also update a known host's keys there, as it does in a terminal. The file is the first
  `UserKnownHostsFile` your SSH config names, or `~/.ssh/known_hosts` unless you set another. If your config sends known
  hosts to `/dev/null`, as some generated configs do, TRC's own connections use `~/.ssh/known_hosts` instead, so a key
  you trust is kept and checked. `ssh` in a terminal still follows your config.
- **Keys only.** TRC never asks for a password, a passphrase or a PIN. A key that needs a passphrase or a PIN must be in
  your agent already.
- **What TRC leaves out.** TRC runs its own command on the host, so it ignores `RemoteCommand`, `SessionType`,
  `StdinNull` and `ForkAfterAuthentication` in your SSH config. Its connections also forward no ports, no X11 and no
  agent, and run no `LocalCommand`, whatever your config says. For a port forward, run `ssh` beside TRC.

## Trust a host key

When your `known_hosts` doesn't know the host yet, a dialog shows the host, its key type and the SHA-256 fingerprint in
a field you can select and copy. Compare it with one you got from the host's owner. Then choose Trust, which adds the
key to your known hosts file, or Reject (or press Escape).

- Take as long as you need: the question never times out.
- Trust can be chosen a second after the question appears, so that a double click can't trust a key unread.
- The dialog names the machine the key belongs to. Behind a jump host, that can be the jump host, which has a key of its
  own.
- When several hosts ask at once, TRC asks about one at a time.

TRC refuses a host whose key changed. If you expected the change, remove the old key yourself (`ssh-keygen -R <host>`)
and connect again.

## Host actions

Open a host's actions with Shift-F10, the Menu key, a right-click, or Control-click on macOS, on it in the Hosts list or
the Sessions list, or find them in the command palette (Shift-Command-P on macOS, Ctrl+Shift+P on Windows and Linux):

- **New session**, while the host is connected, and one for each shell it has when there are several.
- **Connect**, **Disconnect** or **Cancel connecting**, and while it reconnects, **Reconnect now** and **Stop
  reconnecting**.
- **Test connection**, while the host isn't connected: connects, says whether it works, and disconnects again.
- **Details**: what TRC knows about the host, and its daemon's upgrade, restart and removal.
- **Change install location**: where the daemon goes on that host.
- **Forget**: removes the host from TRC.

This computer has no Change install location and no Forget.

### Details and the daemon

Details shows the connection, the daemon's version, how long it has run, how it runs (such as a systemd user service, a
LaunchAgent, or on its own), whether it fails to save some sessions' scrollback, and its install and log locations,
which you can select and copy. From there:

- **Upgrade daemon** shows when the host runs an older daemon than this app brings. TRC also upgrades an older daemon by
  itself when it connects. Either way every session keeps running, each in the version it was started with until you
  close it. [Update the app](install.md#update-the-app) says when that matters.
- **Restart daemon** restarts the daemon's core. Sessions keep running, and TRC reconnects at once.
- **Remove daemon from host** lists the sessions that will stop and what it deletes, and asks first. If the host isn't
  connected, TRC can't tell which sessions run there, and says that all of them stop.

Removing the daemon stops every session, then deletes the daemon's programs, the sessions' saved scrollback and its logs
from the install location. Files you put there stay. The host stays in TRC as "Daemon removed" and isn't connected
again, even at launch, until you connect it, which installs the daemon again.

### Change the install location

Use this for a host whose home folder can't run programs (mounted `noexec`). Pick another folder, such as one on another
disk, as a path that starts with `/` or `~/`. TRC creates the folder, inside one that exists. The next connection uses
it.

Only you, or root, may be able to change that folder and each folder above it. A shared folder is fine only with the
sticky bit, as `/var/tmp` has. TRC refuses a location other users could change, since they could swap the daemon it
runs.

### Forget a host

TRC asks what happens to the host's sessions:

- **Forget and leave sessions running** keeps them on the host. Adding the host again and connecting it shows them.
- **Stop sessions, remove the daemon and forget** removes the daemon first, as above, and keeps the host if that fails.

TRC still offers the address of a forgotten host in the New host field. The list is in `hosts.json`, described in [Files
and folders](files.md).
