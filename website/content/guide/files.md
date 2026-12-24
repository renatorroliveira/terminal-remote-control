---
title: 'Files and folders'
description: 'Where TRC keeps its settings, hosts, sessions and logs on macOS, Windows, Linux and your hosts, and how to remove every part by hand.'
weight: 130
---

TRC keeps its files in two folders on your computer, and in one on each host. No other user can read your settings, your
hosts or what the daemon saves of your sessions.

## On your computer

| System  | TRC home             | Logs and Chromium's own data                            |
| ------- | -------------------- | ------------------------------------------------------- |
| macOS   | `~/.trc`             | `~/Library/Application Support/Terminal Remote Control` |
| Windows | `%USERPROFILE%\.trc` | `%APPDATA%\Terminal Remote Control`                     |
| Linux   | `~/.trc`             | `~/.config/Terminal Remote Control`                     |

`TRC_HOME` can name another folder for the TRC home; [Command line](command-line.md#use-another-trc-home) says how. On
Windows, TRC limits both folders to your account and to Windows itself, and keeps Windows Search from indexing them.

The logs are `main.log` and `connection-host.log`, in the folder `logs`. Logs never hold terminal output, keystrokes,
environment values or keys.

### The TRC home

| File               | Holds                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `config.json`      | Your settings, the sidebar's width and whether it is hidden, and whether the first-quit message was shown |
| `hosts.json`       | The hosts you added, the settings of each host, and the addresses the New host field offers               |
| `sessions.json`    | Each host's sessions as TRC last listed them, so they show at once at the next launch                     |
| `accept_urls.json` | The link prefixes you trust                                                                               |

For [This computer](this-computer.md), the TRC home also holds the daemon's own folders, as a host does.

You can edit `config.json`, `hosts.json` and `accept_urls.json`. Do it while the app is closed.

- A value in `config.json` that TRC can't use falls back to its default, and TRC uses the rest.
- A typo that leaves the file no longer valid JSON makes TRC use none of it: the settings are the defaults, or the list of
  hosts is empty.
- Either way, TRC saves a copy, such as `hosts.unusable-1.json`, before it changes the file. It never replaces a file it
  can't open.
- TRC drops a key it doesn't know the next time it changes the file.

### config.json

[Settings](settings.md) lists its keys, with each setting's name, values and default.

### hosts.json

```json
{
    "hosts": [
        {
            "id": "host-0123456789abcdef",
            "address": { "destination": "me@devbox", "port": 2222 },
            "installRoot": "~/.trc",
            "defaultShell": { "id": "detected:fish", "name": "fish" },
            "allowClipboardWrites": true
        }
    ],
    "recent": ["me@devbox:2222"]
}
```

`hosts` lists the hosts in the order you added them. This computer is in it only once you change one of its settings.
`recent` holds the last 20 addresses you added, newest first, also of hosts you forgot. Each host has these keys:

| Key                    | Holds                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `id`                   | The host's own ID: `host-` and 16 hexadecimal digits, or `local` for This computer      |
| `address`              | The address you typed: `destination`, and `port` if you typed one                       |
| `installRoot`          | The install location of the daemon on the host, `~/.trc` unless you moved it            |
| `defaultShell`         | The shell new sessions start in, by `id` and `name`; missing for the host's own default |
| `allowClipboardWrites` | `true` lets the host's programs write your clipboard; missing means off                 |
| `shellIntegrationOff`  | `true` starts the host's shells without shell integration; missing means on             |
| `daemonRemoved`        | `true` after you removed the daemon, so TRC doesn't connect the host by itself          |
| `local`                | `true` for This computer                                                                |

Choose a default shell in [Settings](settings.md) rather than here, as its `id` comes from the host.

### sessions.json

TRC rewrites this file, and the host's own list always wins, so there is no point in editing it. It holds, for each
host's ID, a list of sessions:

| Key           | Holds                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| `id`          | The session's ID, 16 hexadecimal digits                                                                     |
| `name`        | The name you gave it, if any                                                                                |
| `title`       | The title its program set, if any; none is kept for a session that saves nothing to disk                    |
| `shell`       | The name of its shell                                                                                       |
| `order`       | Its place in the host's list                                                                                |
| `state`       | Its state when TRC last listed it                                                                           |
| `restoreSeen` | The restore after which you last opened it, as a time in milliseconds, which takes the "restored" mark away |

### accept_urls.json

A JSON list of the link prefixes you trust, such as `["https://github.com/myteam/"]`. Links that start with one open
without asking. A prefix matches up to a `/`, `?` or `#`, so `https://github.com` never matches
`https://github.com.evil.example`. [The terminal](terminal.md) says when TRC asks about a link.

## On a host

The daemon keeps everything in its install location, `~/.trc` unless you [moved
it](hosts.md#change-the-install-location). For This computer that is the TRC home.

| Name                 | Holds                                                |
| -------------------- | ---------------------------------------------------- |
| `versions/`          | The daemon's programs, one folder for each version   |
| `run/`               | Its sockets and locks                                |
| `logs/`              | Its logs                                             |
| `sessions/`          | Each session's record and saved scrollback           |
| `shell-integration/` | The [shell integration](commands.md) scripts         |
| `install.lock`       | Keeps two computers from installing at the same time |

A host whose install location has a long path keeps the daemon's sockets in `/tmp/trc-<your user ID>` instead of `run/`.
On Windows the daemon has no sockets: the app reaches it through named pipes,
`\\.\pipe\trc-<16 hexadecimal digits>-core` and one per session, that only your account may open. The daemon listens on
no network port on any system.

Outside those folders, TRC adds one thing, which starts the daemon at login:

| Where                               | What                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| A Mac with a desktop login          | `~/Library/LaunchAgents/dev.trc.trcd-<8 hexadecimal digits>.plist`                                                        |
| This computer on Windows            | A value named `TRC daemon <8 hexadecimal digits>` under `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run` |
| This computer on Linux with systemd | `~/.config/systemd/user/trcd-login-<8 hexadecimal digits>.service`                                                        |
| This computer on Linux with OpenRC  | `~/.config/rc/init.d/trcd-login-<8 hexadecimal digits>`                                                                   |

It adds no shell startup line and nothing that starts at boot. On a Linux host, apart from that folder in
`/tmp`, it adds nothing outside the install location.

## Removing TRC by hand

Remove daemon from host, in the details of a host or of This computer, does all of this for you, except for deleting the
app's own files. [Remove the app](install.md#remove-the-app) says how to remove the app. Use the steps below where the
app isn't there. They end the daemon's sessions and delete their saved scrollback.

**Quit TRC first,** on every computer that uses this one. While the app runs, it takes the end of the daemon for a lost
connection, connects again and installs the daemon again. Before you open TRC again elsewhere, know that it connects to every
host in its list, and so installs the daemon there: forget the host in TRC as well.

**Look before you delete.** Remove daemon from host deletes only what TRC made. The commands below delete whole folders,
with anything of yours in them. They are safe in `~/.trc`, unless you put files there. If you moved the install location
or `TRC_HOME` to a folder that holds other things, such as your home folder or a project, don't run them there. Delete
only these, by hand:

| Folder                               | What TRC made in it                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `versions/`                          | Folders named with 64 hexadecimal digits, and those that start `.staging.`    |
| `sessions/` and `shell-integration/` | Folders named with 16 hexadecimal digits                                      |
| `logs/`                              | Files that start with `core.` and end with `log`, and `launchd.log`           |
| `run/`                               | `core.sock`, `core.lock`, `upgrade.lock`, and in `holders/` the `.sock` files |
| The install location itself          | `install.lock`                                                                |

### Remove the daemon on macOS

On This computer or a Mac host, boot the LaunchAgent out and delete its plist. If you use several TRC homes, this does it
for all of them:

```sh
for plist in ~/Library/LaunchAgents/dev.trc.trcd-*.plist; do
    launchctl bootout "gui/$(id -u)/$(basename "$plist" .plist)"
    rm "$plist"
done
```

Then [end what is left and delete its folders](#delete-the-daemon-on-macos-and-linux).

### Remove the daemon on Linux

These commands, too, are for every TRC home of your account. On This computer with systemd:

```sh
for unit in ~/.config/systemd/user/trcd-login-*.service; do
    systemctl --user disable --now "$(basename "$unit")"
    rm "$unit"
done
```

On This computer with OpenRC:

```sh
for service in ~/.config/rc/init.d/trcd-login-*; do
    name=$(basename "$service")
    rc-service --user "$name" stop
    rc-update --user delete "$name" default
    rm "$service"
done
```

On another Linux host, if the daemon ran as a systemd user service, stop it:

```sh
systemctl --user stop 'trcd-*.service'
```

Then end what is left and delete its folders.

### Delete the daemon on macOS and Linux

This is for bash, zsh and sh; in fish, run `bash` first. If you moved the install location, or `TRC_HOME` names another
folder, read [Look before you delete](#removing-trc-by-hand),
then put its full path between the quotes of the first line.

```sh
trc="$HOME/.trc"
(cd -P "${trc:?}" && pkill -f "$PWD/versions/")
sleep 2
for item in versions sessions shell-integration logs run install.lock; do
    rm -rf "${trc:?}/$item"
done
rmdir "$trc"
```

The second line ends the daemon and its sessions, and the loop deletes what TRC wrote. The last line deletes the folder
itself only when nothing else is left there. On your own computer, your settings are, so it says that the folder isn't
empty.

If there is a folder `/tmp/trc-<your user ID>`, delete it too.

### Remove the daemon on Windows

In PowerShell, this removes the daemon, its startup entry and its sessions' files. If `TRC_HOME` names another folder,
read [Look before you delete](#removing-trc-by-hand), then change the first line to that folder's full path. The commands
remove the startup entry of every TRC home of your account; the app adds one again when it next starts that home's
daemon. A program a session started may keep running; end it in Task Manager.

```powershell
$trc = "$env:USERPROFILE\.trc"
$run = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
(Get-Item $run).Property | Where-Object { $_ -like 'TRC daemon *' } | ForEach-Object { Remove-ItemProperty $run -Name $_ }
$daemon = Get-Process trcd, OpenConsole -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$trc\versions\*" }
$daemon | Stop-Process -Force
$daemon | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue
'versions', 'sessions', 'run', 'logs', 'shell-integration', 'install.lock' | ForEach-Object { Join-Path $trc $_ } |
    Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Remove-Item -LiteralPath $_ -Recurse -Force }
```

### Delete the app's own files

Quit TRC, then remove the daemon as above, since it keeps running without the app. Then delete the TRC home and the folder
with its logs and Chromium's data, both in the [table above](#on-your-computer).

If `TRC_HOME` names a folder that holds other things, don't delete that folder. Delete only `config.json`, `hosts.json`,
`sessions.json` and `accept_urls.json` in it, and copies of them such as `hosts.unusable-1.json`.

On Linux, for example:

```sh
rm -r ~/.trc ~/.config/"Terminal Remote Control"
```

The host keys you trusted stay in your [known hosts file](hosts.md), as any ssh client's do.

## Licenses

The licenses of the software TRC includes are in the app, in `THIRD_PARTY_NOTICES.txt`. Electron's and Chromium's are in
`LICENSE.electron.txt` and `LICENSES.chromium.html`.

| System          | The app's own notices                            | Electron's and Chromium's licenses |
| --------------- | ------------------------------------------------ | ---------------------------------- |
| macOS           | `Contents/Resources/notices` in the app          | `Contents/Resources` in the app    |
| Windows         | `resources\notices` in the app's folder          | The app's folder                   |
| Linux, deb, rpm | `/opt/Terminal Remote Control/resources/notices` | `/opt/Terminal Remote Control`     |
| Linux, Gentoo   | `/opt/terminal-remote-control/resources/notices` | `/opt/terminal-remote-control`     |
