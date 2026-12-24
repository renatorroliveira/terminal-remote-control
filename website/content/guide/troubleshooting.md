---
title: 'Troubleshooting'
description: 'What to do when TRC does not start, a host does not connect, a session ends or is not restored, or a screen reader says nothing in TRC.'
weight: 150
---

Find what you see in the tables below. [Look deeper](#look-deeper) says where TRC and `ssh` tell you more.

## The app does not start

| What happens                                                           | What to do                                                                                                                                                                                      |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS blocks the app after you download it                             | In System Settings, Privacy & Security, choose Open Anyway, as in [Install and update](install.md#on-macos), step 3.                                                                            |
| Windows says "Windows protected your PC" when you run the installer    | Choose More info, then Run anyway. 0.x builds aren't signed.                                                                                                                                    |
| Linux: a window says "Terminal Remote Control cannot run safely here"  | The system keeps the AppImage from using its sandbox, as Ubuntu 24.04 and later do. Install the deb or the rpm instead.                                                                         |
| Linux: the terminal says "No usable sandbox" or names `chrome-sandbox` | Unprivileged user namespaces are turned off for every program. An administrator can turn them on: `user.max_user_namespaces` above 0, and `kernel.unprivileged_userns_clone` 1 where it exists. |
| Linux: the AppImage says "No suitable fusermount binary found"         | Install FUSE 3 (`fuse3`), or the package for your distribution instead.                                                                                                                         |
| An option or `TRC_HOME` has no effect                                  | TRC was already running, so the new launch only brought its window to the front. Quit TRC first. See [Command line](command-line.md#start-it-a-second-time).                                    |

If the app from a Linux package doesn't start from the app menu, run `terminal-remote-control-desktop` in a terminal to
see what it says.

## A host does not connect

The dialog names the host and says one of these. Its details have what ssh reported.

### Your key and the SSH agent

| The dialog says                                      | What to do                                                                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| No SSH agent is running, or your agent holds no keys | Start `ssh-agent` and add your key with `ssh-add`, then connect again.                                                                               |
| Windows' OpenSSH Authentication Agent isn't running  | Have an administrator turn it on, as in [The SSH agent on Windows](install.md#the-ssh-agent-on-windows), then add your key with `ssh-add`.           |
| Your key needs its passphrase, or its PIN            | Add the key with `ssh-add`, which asks for it, then connect again.                                                                                   |
| Your SSH certificate has expired                     | Renew it, then connect again.                                                                                                                        |
| The host refused every key ssh offered               | Check that `ssh` to the host works in a terminal without a password, and that your public key is in the host's `authorized_keys` for the right user. |

On Windows, if the details say that your key file is unprotected, give your account alone access to it, from its
Properties, Security, Advanced. Windows' OpenSSH refuses a key other accounts can read.

### The network and the host key

| The dialog says                                            | What to do                                                                                                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The host couldn't be found, or didn't answer in 15 seconds | Check the name, your network or VPN, and any `ProxyCommand` or `ProxyJump` your config needs.                                                                 |
| The host refused or dropped the connection                 | Check that the host is running and that SSH listens on the port the dialog names.                                                                             |
| The jump host couldn't be found, didn't answer or refused  | Check the jump host the dialog names in your SSH config, and that it runs and is reachable.                                                                   |
| The host key has changed                                   | Ask the administrator of the host the message names, which can be a jump host. Only if the new fingerprint matches, run the `ssh-keygen -R` command it shows. |
| The known hosts file didn't keep the key you trusted       | Check that you can write the file the dialog names, and that your SSH config's `UserKnownHostsFile` includes it.                                              |

### Your computer's ssh and the daemon

| The dialog says                                            | What to do                                                                                                                                            |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| This computer has no OpenSSH client, or one before 8.5     | Install or update OpenSSH, then connect again. TRC uses the system's own, as [Install and update](install.md#what-you-need) says.                     |
| The host runs an operating system or processor TRC lacks   | Hosts are Linux computers and Macs, on x86_64 or arm64.                                                                                               |
| The host has neither `sha256sum` nor `shasum`              | Install one of them, or `openssl`, on the host. TRC checks the daemon it uploads with it.                                                             |
| The host stopped answering while the app set up its daemon | Check that your shell's startup files on the host don't wait for input or run a long command.                                                         |
| The daemon speaks protocol versions this app doesn't       | Another computer installed a newer TRC on this host. [Update the app](install.md#update-the-app).                                                     |
| The host runs an older daemon, and it wasn't replaced      | Choose Upgrade daemon in the host's details. Your sessions keep running.                                                                              |
| The install location doesn't allow running programs        | [Choose another install location](hosts.md#change-the-install-location) from the host's actions, then connect again.                                  |
| Other users can change the install location                | If the folder named in the details is yours, run `chmod go-w` on it on the host. Otherwise choose a location only you can change. Then connect again. |
| The daemon couldn't be installed                           | Check free space and permissions in the install location on the host, and that the folder above it exists.                                            |

## A connection drops

| What happens                                               | What to do                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Reconnecting — input not sent" while you type             | Nothing: TRC [reconnects by itself](connections.md#when-a-connection-drops), and your session keeps running, except on [some Linux hosts](sessions.md#hosts-that-end-your-programs). Type again once it says "Reconnected". |
| A host stays Reconnecting                                  | The host's button tries again now. A screen reader reads why the last try failed with it. Stop reconnecting, in the host's actions, ends the tries.                                                                         |
| A host isn't connected at launch and says "Daemon removed" | You removed its daemon. Connect the host, which installs it again.                                                                                                                                                          |

## This computer

| What happens                                                                | What to do                                                                                                                                                                                    |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS: TRC says the daemon runs without its LaunchAgent                     | Allow `trcd` in System Settings, General, Login Items & Extensions, then choose Restart daemon in This computer's details.                                                                    |
| macOS asks whether "trcd" may read a folder, again and again                | A command in one of your sessions reads it. Answer, or give `trcd` Full Disk Access, as in [Folders that macOS protects](this-computer.md#folders-that-macos-protects).                       |
| Windows: TRC says the daemon won't start at sign-in                         | Turn TRC daemon on in Settings, Apps, Startup, then choose Restart daemon in This computer's details.                                                                                         |
| Linux: TRC says nothing starts the daemon at login                          | Your user has no systemd or OpenRC session, or it refused the daemon: OpenRC takes none from a folder whose path has spaces or special characters. Sessions come back when TRC next connects. |
| Linux: the daemon's service stays after another computer removed the daemon | Apps older than 0.9 don't know the service. Remove it as in [Files and folders](files.md#remove-the-daemon-on-linux), or connect TRC here and choose Remove daemon from host.                 |

## Sessions and commands

| What happens                                               | What to do                                                                                                                                                 |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A session's programs ended when you signed out of Windows  | Windows ends them at sign-out. The sessions come back, each in a new shell, when TRC next connects to This computer.                                       |
| A session's programs ended when you logged out of Linux    | systemd ends them unless your user has lingering on: `loginctl enable-linger`.                                                                             |
| A host says "programs end when its last connection closes" | Ask its administrator to turn lingering on for your user. [Sessions](sessions.md#hosts-that-end-your-programs) says why.                                   |
| A session shows "scrollback not saved"                     | The host can't write it, for example because its disk is full or your quota is used up. The notification says why. Saving resumes by itself.               |
| A session shows "Failed to start" after it came back       | Its daemon process ended 3 times within 10 minutes. Choose Restart to start it again below its saved scrollback.                                           |
| A session disappeared when you typed `exit`                | Sessions that exit cleanly leave the list. Turn off "Close sessions that exit cleanly" in [Settings](settings.md), under Sessions, to keep them.           |
| "Opened on another client — input not sent"                | The session started before the host's daemon was updated from 0.2.0, and serves one computer at a time. Open it again to take it back, or start a new one. |
| Previous command and Next command do nothing               | With a screen reader, TRC says why. The session needs [shell integration](commands.md).                                                                    |
| A fix in a new version doesn't reach an old session        | A session runs in the version it was started with. Close it and start a new one.                                                                           |

## Screen readers and magnifiers

| What happens                                                   | What to do                                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TRC doesn't speak new output                                   | Set Screen-reader mode to On in [Settings](settings.md), and check that the session isn't muted: "Mute output" in the status bar.                                   |
| Orca says nothing in TRC                                       | Check that Orca speaks in other apps. If it does in none, log out and in again: Orca and TRC meet on the desktop's accessibility bus, which starts with your login. |
| PowerShell says that PSReadLine is off, or has no line editing | Windows PowerShell 5.1 and PowerShell 7.5 and earlier leave PSReadLine out while a screen reader runs. PowerShell 7.6 and later load it.                            |
| Windows Magnifier stops following the focus                    | Switch to another window with Alt+Tab and back.                                                                                                                     |

[Accessibility](accessibility.md) and the pages for each [screen reader and magnifier](how-to/_index.md) have more.

## Look deeper

- `ssh -G <host>` shows the settings ssh will use for a host, and `ssh -v <host>` shows each connection step. If `ssh`
  fails in a terminal too, the cause is outside TRC.
- Notifications keeps every failed and lost connection until you dismiss it: Shift-Command-N on macOS, Ctrl+Shift+N on
  Windows and Linux.
- The details of a host, in its [actions](hosts.md#host-actions), have the daemon's version and the folder of its logs.
- TRC's own logs are in the folder that [Files and folders](files.md#on-your-computer) names. They never hold terminal
  output, keystrokes, environment values or keys.

Report a problem on the [issues page](https://github.com/renatorroliveira/terminal-remote-control/issues), with the
version that About Terminal Remote Control shows: in the Terminal Remote Control menu on macOS, and in Help on Windows
and Linux.
