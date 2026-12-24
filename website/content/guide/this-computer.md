---
title: 'This computer'
description: 'How TRC runs sessions on your own Mac, Windows PC or Linux computer: setup, shells, what survives a logout or restart, and macOS permissions.'
weight: 20
---

This computer, first in the sidebar, is the computer TRC runs on. Its sessions run on it directly, with no SSH, and work
like any host's, from [New session](sessions.md#start-a-session) to restore, sharing and command navigation.

## What TRC sets up

At first launch, and whenever its daemon is missing, TRC installs the daemon in the [TRC home](files.md) (`~/.trc`, or
`%USERPROFILE%\.trc` on Windows) and has the system start it when you log in. No step asks for an administrator, sudo or
root. Each step shows and is announced, as for any host.

| System               | What starts the daemon at login                                                                   | After a crash                       |
| -------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------- |
| macOS                | A LaunchAgent, `~/Library/LaunchAgents/dev.trc.trcd-<8 hexadecimal digits>.plist`                 | Starts it again                     |
| Windows              | Your startup apps, where it should appear as TRC daemon                                           | TRC starts it when it next connects |
| Linux with systemd   | A user service, `~/.config/systemd/user/trcd-login-<8 hexadecimal digits>.service`                | Starts it again                     |
| Linux with OpenRC    | A user service, `~/.config/rc/init.d/trcd-login-<8 hexadecimal digits>`, in your default runlevel | Starts it again                     |
| Linux without either | Nothing: the daemon runs on its own once TRC starts it                                            | TRC starts it when it next connects |

### On macOS

macOS may say that a background item was added, and lists `trcd` in System Settings, General, Login Items & Extensions.
Leave it allowed there. When the daemon runs without its LaunchAgent, so it would neither start at login nor restart
after a crash, TRC says so and lists it in Notifications. Choose Restart daemon in This computer's details to register
it again.

### On Windows

TRC installs Microsoft's pseudoconsole beside the daemon, and sessions run in it. TRC daemon should appear in Settings,
Apps, Startup, and in Task Manager's Startup apps. Leave it on. When it is off, TRC says so and lists it in
Notifications: turn it on there, then choose Restart daemon in This computer's details.

### On Linux

On a desktop other than GNOME and KDE Plasma, systemd starts the daemon at login only where the desktop starts
`graphical-session.target`. Without systemd or OpenRC, or where they refuse the daemon, TRC says that nothing starts it
at login and what logging out does. Your sessions then come back when TRC next connects.

## Shells

| System          | What a new session starts                                       | Its environment                                                                          |
| --------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| macOS and Linux | Your login shell                                                | On Linux, your desktop's, so graphical programs, your SSH agent and the session bus work |
| Windows         | PowerShell 7 when it is installed, otherwise Windows PowerShell | Your own Windows environment, as in a new Windows Terminal tab                           |

Choose another default in [Settings](settings.md), under Hosts. The + beside This computer and New session with options
(Shift-Command-T on macOS, Ctrl+Shift+Space on Windows and Linux) offer the other shells: on Windows, Windows
PowerShell, Command Prompt and each of your WSL distributions. Docker Desktop's own distribution is left out.

On Linux, a session that another computer's TRC restored after a restart, before TRC ran here, has the desktop's
environment once you restart that session.

## What survives

| What happens                            | macOS                                      | Windows                                    | Linux                                         |
| --------------------------------------- | ------------------------------------------ | ------------------------------------------ | --------------------------------------------- |
| You quit TRC, or it crashes or is ended | Sessions keep running                      | Sessions keep running                      | Sessions keep running                         |
| The daemon is updated or crashes        | Sessions keep running                      | Sessions keep running                      | Sessions keep running                         |
| You log out or sign out                 | Sessions keep running                      | Their programs end; the sessions come back | It depends on your system, as described below |
| The computer restarts                   | Their programs end; the sessions come back | Their programs end; the sessions come back | Their programs end; the sessions come back    |

A session that comes back does so once you have logged in and TRC has connected, in a new shell below its saved
scrollback, as on any host [after a restart](restore.md#after-a-restart). On macOS, the daemon starts again at your next
login and takes the sessions that kept running back.

### Logging out on Linux

Under systemd, logging out ends the programs in your sessions unless your user has lingering on
(`loginctl enable-linger`). The sessions come back when you log in and TRC connects. Elsewhere they keep running, unless
elogind's `KillUserProcesses` is on. This computer's state says which: "programs end when you log out", or "programs
keep running when you log out". Without a service manager, the notice that nothing starts the daemon says it.

### Ending the daemon on Windows

Sessions survive when Task Manager ends TRC or its whole process tree. Ending the daemon's own process tree in Task
Manager ends its sessions' programs too, which then come back as after a sign-out.

## Folders that macOS protects

The first time a command in a local session reads your Desktop, Documents or Downloads folder, or a removable or network
volume, macOS asks whether "trcd" may. The command waits until you answer. TRC itself opens none of them: macOS names
`trcd` because it started the programs you run in your sessions, as it names Terminal for a command run in Terminal. A
tool that looks through your home folder asks for each. In 0.x releases, which are ad-hoc signed, an update of TRC may
ask again.

To stop the questions, give the running `trcd` Full Disk Access:

1. In Terminal, print its path. This prints it when TRC's LaunchAgent is the only one:

    ```sh
    plutil -extract ProgramArguments.0 raw ~/Library/LaunchAgents/dev.trc.trcd-*.plist
    ```

2. In System Settings, Privacy & Security, Full Disk Access, choose the + button.
3. Press Shift-Command-G and paste the path.

Sessions started before an update keep the older `trcd` until they restart.

## Open its sessions from another computer

Another computer that adds your Mac or Linux computer as a [host](hosts.md), with the default install location, reaches
the same daemon and the same sessions, unless you moved the TRC home. A Windows PC can't be a host, so only the PC
itself reaches its sessions.

## Remove its daemon

This computer can't be forgotten, and its install location can't be moved. Remove daemon from host, in its details, ends
its sessions, removes what starts the daemon at login and deletes what the daemon wrote. Connect installs it again.
[Removing TRC by hand](files.md#removing-trc-by-hand) does the same without the app.
