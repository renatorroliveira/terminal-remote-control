---
title: 'How to use it with many servers'
description: 'Keep dozens of servers in TRC: add them from your SSH config, go through jump hosts, name sessions and reach any of them with one shortcut.'
weight: 320
---

This page is for people who look after many servers. Terminal Remote Control (TRC) reads the hosts you already have in
your SSH config, keeps the sessions of all of them in one list, and takes you to any session when you type part of its
name or its host's. You will add a few servers behind a jump host, name your sessions, and move between them from the
keyboard.

## Settings to change

Open Settings with Command-, on macOS, or Ctrl+, on Windows and Linux. The section is in brackets.

| Setting                                  | Value                     | Why                                                                                      |
| ---------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------- |
| Announcements (Speech and announcements) | Brief                     | Leaves out the steps of connecting, which add up when many hosts connect at launch.      |
| New sessions start in (Sessions)         | The open session's folder | A second session on the same host starts where you are. The default is your home folder. |
| Default shell (Hosts), for each host     | The shell you want there  | New sessions start in it. The default is your login shell on that host.                  |

Leave "Programs may write the clipboard (OSC 52)", under Hosts, off for every host whose programs you don't trust with
your clipboard. It's off by default, and each host has its own switch.

## Step by step

1. Put your servers in your SSH config, if they aren't there yet. This names a jump host, and three servers behind it:

    ```sh
    Host bastion
        HostName bastion.example.org
        User me

    Host web1 web2 db1
        HostName %h.internal.example.org
        User me
        ProxyJump bastion
    ```

2. Check that `ssh web1` works in a terminal without asking for a password. TRC uses the same configuration, keys and
   agent, and never asks for one.
3. In TRC, move to the sidebar with Command-F6 on macOS, or Ctrl+F6 on Windows and Linux, and press Tab until you reach
   New host.
4. Type the first letters, such as `web`. TRC offers the matching `Host` names of your SSH config and of the files it
   includes, and hosts you added before. Press Down Arrow to pick one, then Return or Enter to take it, and add it with
   Return or Enter, or Add host. Then press Shift-Tab, which goes to its button, "Connect web1", and press Space. Do the
   same for each server.
5. Answer the question about each new host key. Read which machine it names: the first is likely the jump host, and the
   server's own comes next. Compare the fingerprint, then choose Trust.
6. Start a session with a name on a server: press Shift-Command-T on macOS, or Ctrl+Shift+Space on Windows and Linux.
   Choose the host, and give the session a name that says what it's for, such as `web1 logs`. For one you have already,
   press F2 on it in the Sessions list.
7. Go to any session: press Command-P on macOS, or Ctrl+Shift+G on Windows and Linux. Type part of a session's name, its
   host or the title of what runs in it. TRC says how many match. Return or Enter opens the first, and Down Arrow goes on to the
   others.
8. Reorder a host's sessions with Move up and Move down in a session's actions (Shift-F10 on macOS, Shift+F10 on Windows
   and Linux), or drag them.
9. Collapse a host you don't need to see: press Left Arrow on it in the Sessions list, and Right Arrow to expand it.

The command palette (Shift-Command-P on macOS, Ctrl+Shift+P on Windows and Linux) also reaches every host. Type part of
a host's name to find New session, Connect, Disconnect and Details for it.

## Servers that need something else

- **A home folder that can't run programs.** On a server whose home is mounted `noexec`, the connection fails and says
  so. Choose Change install location in the host's actions and pick a folder on another disk, in one that exists. Only
  you, or root, may be able to change it and the folders above it.
- **Another user or port.** Set them in your SSH config, or type them in the New host field, as `admin@web1` or
  `web1:2222`. The same server with another user is another host in TRC, with its own daemon.
- **A security key.** TRC says "Touch your security key for web1" when ssh waits for the touch. Each host needs a touch
  of its own, and so may the jump host on the way. A key that needs a PIN must be in your agent first, with `ssh-add`.

## Good to know

- **TRC connects to every known host when it opens,** except one whose daemon you removed. You can work in any host that is
  back while the others connect, and a host that fails shows no dialog.
- **Disconnecting ends no session.** Disconnect takes a host's sessions out of the list until you connect it again. They
  keep running on the server, unless its status says that programs end when its last connection closes.
- **Hosts stay in the order you added them.** Sessions move only within their host.
- **An update of TRC updates the daemons.** TRC upgrades each server's daemon the next time it connects. Every session
  keeps running.
- **Forget doesn't remove the daemon, unless you ask.** Forget and leave sessions running keeps everything on the
  server. Stop sessions, remove the daemon and forget cleans up first.
- **A Windows PC can't be a host.** Hosts are Linux computers and Macs.

## Read more

- [Hosts](../hosts.md): adding, trusting, moving and forgetting a host.
- [Connections](../connections.md): what each state means, and when TRC tries again.
- [Sessions](../sessions.md): names, states and actions.
- [Troubleshooting](../troubleshooting.md#a-host-does-not-connect): what to do for each reason a host doesn't connect.
