---
title: 'Connections'
description: 'How TRC connects to your hosts at launch, what each connection state means, and what happens when a connection drops, fails or comes back.'
weight: 40
---

TRC keeps one connection to each host, through your system's OpenSSH client. Your sessions belong to the daemon on the
host, not to the connection, so they keep running when it drops, except on [some Linux hosts](sessions.md#hosts-that-end-your-programs).

## When the app opens

The app connects to every known host at once, except one whose daemon you removed. The sessions each host had when you
last quit show right away, marked Reconnecting, and you can work in any host that is back while the others reconnect. A
host that fails shows no dialog. If the network might fix the failure, TRC keeps trying, as after a lost connection.

## Connection states

Each host in the Hosts section has a button that shows its state as an icon, and a screen reader reads the state as text
with it. The Sessions list and the status bar write the state out.

| State                              | What it means                                                                                                                       | What the button does              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Not connected                      | TRC hasn't connected to it since the app opened                                                                                     | Connects                          |
| Connecting                         | TRC is connecting; the state names each step, such as Uploading the daemon                                                          | Cancels                           |
| Touch your security key for devbox | ssh waits for you to touch the key                                                                                                  | Cancels                           |
| Host key needs confirmation        | A [question about the host's key](hosts.md#trust-a-host-key) waits for you                                                          | Nothing, as the question is open  |
| Connected                          | You can work in its sessions; the state adds when programs end with the [last connection](sessions.md#hosts-that-end-your-programs) | Disconnects                       |
| Reconnecting                       | The connection dropped or failed, and TRC is trying again by itself                                                                 | Tries again now                   |
| Connection failed                  | The connection failed, or you told TRC to stop trying after it had, and TRC isn't trying again                                      | Tries again                       |
| Disconnected                       | The connection dropped, and you told TRC to stop before another try had failed                                                      | Connects                          |
| Closed                             | You disconnected the host; its sessions keep running there, and leave the Sessions list until you connect it again                  | Connects                          |
| Daemon removed                     | You removed the daemon, so TRC doesn't connect the host by itself                                                                   | Connects, and installs the daemon |

## When a connection drops

When a working connection drops, TRC says "Connection to devbox lost", lists it in the notifications, and reconnects by
itself: at once, then after 1, 2 and 4 seconds, then every 5 seconds for 5 minutes, then every 30 seconds. When your
computer wakes or its network changes, a host waiting to reconnect tries at once, and a connected host is checked within
5 seconds.

Your sessions keep running on the host the whole time, except on [some Linux hosts](sessions.md#hosts-that-end-your-programs). While TRC reconnects, the host's sessions show Reconnecting and
their terminals take no input: a key press is not sent and not kept for later, and TRC shows and says "Reconnecting —
input not sent".

Once the host is back, TRC says "Reconnected to devbox" and each open terminal picks up where it left off, with the
output it missed added below what it already showed. When a host has more missed output than it keeps, the terminal
shows the session's whole buffer again instead.

### Stop reconnecting

To stop TRC trying, choose Stop reconnecting in the host's [actions](hosts.md#host-actions) or the command palette. The
host's sessions then show Disconnected until you connect it.

When reconnecting needs you, for example because the agent has no key the host accepts, TRC stops trying, says why and
lists it. The host's button tries again.

## When a connection fails

When a connection you started fails, a dialog names the host, explains the reason (for example, the agent has no key the
host accepts, the host is unreachable, or the connection timed out) and offers the details ssh reported. Choose OK to
close it. [Troubleshooting](troubleshooting.md#a-host-does-not-connect) has what to do for each reason.

## Security keys

If your SSH key is on a security key, TRC shows and says "Touch your security key for devbox" while ssh waits for the
touch. A key that also needs a PIN must be in your SSH agent first: TRC can't ask for the PIN, and `ssh-add` can.
