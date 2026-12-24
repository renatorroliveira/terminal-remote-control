---
title: 'Install and update'
description: 'What TRC needs on macOS, Windows, Linux and your hosts, and how to install, check, update and remove the app on each system.'
weight: 10
---

Every release is on the [Releases page](https://github.com/renatorroliveira/terminal-remote-control/releases), with a
file for each system. 0.x releases are alpha, experimental builds, not signed with a developer's certificate, so macOS
and Windows warn about them. Signed packages and automatic updates come in later releases.

## What you need

| System  | Versions                                                                      | OpenSSH client                                    |
| ------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| macOS   | macOS 15 or later, on Apple silicon or Intel                                  | 8.5 or later; the one that ships with macOS works |
| Windows | Windows 11, on x64 or arm64                                                   | The one that comes with Windows                   |
| Linux   | GNOME or KDE Plasma on Wayland, or GNOME on X11 on Ubuntu 24.04; x64 or arm64 | Your distribution's, 8.5 or later                 |

Sessions on your own computer need nothing more. To reach hosts, you also need an SSH key that each host accepts, loaded
in your SSH agent (`ssh-add -l` lists it). TRC never asks for passwords or passphrases.

TRC runs the system's OpenSSH client by its full path: `/usr/bin/ssh` on macOS and Linux, and
`C:\Windows\System32\OpenSSH\ssh.exe` on Windows. It uses no other copy of ssh you may have.

### On each host

- Linux on x86_64 or arm64, or macOS 14 or later on Apple silicon or Intel, with Remote Login on. The daemon was tested
  on macOS 26. A Windows PC can't be a host.
- `sshd` that accepts your key, and a POSIX shell.
- A few megabytes free in your home folder, or in another folder you choose, that allows running programs (not mounted
  `noexec`), and `sha256sum`, `shasum` or `openssl`.

The host needs no internet access, no root or sudo, and no packages.

## On macOS

1. Download `TRC-<version>-mac-arm64.dmg` for Apple silicon, or `TRC-<version>-mac-x64.dmg` for Intel.
2. Open the dmg and drag Terminal Remote Control to Applications.
3. Open it once from Applications. 0.x releases are ad-hoc signed, not notarized, so macOS blocks the first launch.
   Signed builds start with 1.0.0. Open System Settings, then Privacy & Security, and choose Open Anyway next to the
   message about Terminal Remote Control. Or, in Terminal:

    ```sh
    xattr -dr com.apple.quarantine "/Applications/Terminal Remote Control.app"
    ```

## On Windows

1. Download `TRC-<version>-win-x64-setup.exe`, or `TRC-<version>-win-arm64-setup.exe` for an arm64 PC.
2. Run it. The builds aren't signed, so Microsoft Defender SmartScreen may say "Windows protected your PC": choose More
   info, then Run anyway. The installer needs no administrator rights. It installs for you alone, into
   `%LOCALAPPDATA%\Programs\TRC`, adds Terminal Remote Control to the Start menu, and opens it.
3. Or unpack `TRC-<version>-win-<arch>.zip` into any folder and run `Terminal Remote Control.exe` from there. Windows
   shows TRC's notifications only for the installed app, whose Start menu shortcut carries its identity.

### The SSH agent on Windows

To reach hosts, your key must be in the OpenSSH Authentication Agent. Windows ships that service turned off, and only an
administrator can turn it on, once: in Services, set OpenSSH Authentication Agent to start automatically and start it,
or run this in PowerShell run as administrator:

```powershell
Get-Service ssh-agent | Set-Service -StartupType Automatic
Start-Service ssh-agent
```

Then, as yourself, run `ssh-add` to add your key. TRC says so when the agent isn't running.

## On Linux

The packages were installed and started on Ubuntu 22.04, 24.04 and 26.04 and Debian 13, and installed on Fedora 44 and
45, openSUSE Tumbleweed and Leap 16, and Gentoo. They add Terminal Remote Control to the app menu and the command
`terminal-remote-control-desktop`.

The app keeps its windows in a sandbox that needs unprivileged user namespaces. They are on in every distribution above.
Ubuntu 24.04 and later allow them only to programs their packages name, so choose the deb there, not the AppImage.

### Ubuntu and Debian

```sh
sudo apt install ./terminal-remote-control-<version>-linux-amd64.deb
```

On arm64, the file ends in `-arm64.deb`.

### Fedora

```sh
sudo dnf install --nogpgcheck ./terminal-remote-control-<version>-linux-x86_64.rpm
```

On arm64, the file ends in `-aarch64.rpm`.

### openSUSE

```sh
sudo zypper install --allow-unsigned-rpm ./terminal-remote-control-<version>-linux-x86_64.rpm
```

On arm64, the file ends in `-aarch64.rpm`.

### Gentoo

Add TRC's [overlay](https://github.com/renatorroliveira/terminal-remote-control-overlay), which each release updates,
accept the testing keyword and install it. `eselect repository` comes with `app-eselect/eselect-repository`, and syncing
needs `dev-vcs/git`. If you have TRC 0.9, [remove it first](#from-version-09-on-linux).

```sh
sudo eselect repository add terminal-remote-control-overlay git https://github.com/renatorroliveira/terminal-remote-control-overlay.git
sudo emaint sync -r terminal-remote-control-overlay
echo 'gui-terms/terminal-remote-control' | sudo tee /etc/portage/package.accept_keywords/terminal-remote-control
sudo emerge --ask gui-terms/terminal-remote-control
```

### AppImage

For any other distribution, or without root, make the AppImage runnable and start it:

```sh
chmod +x terminal-remote-control-<version>-linux-x86_64.AppImage
./terminal-remote-control-<version>-linux-x86_64.AppImage
```

On arm64, the file ends in `-arm64.AppImage`. It needs FUSE 3 (`fusermount3`), which most desktops have, and adds
nothing to your app menu.

## Check a download

`SHA256SUMS.txt`, on the same Releases page, lists every file's checksum. The check shows that your download is complete
and intact. Both files come from the same page, so it cannot show who made them. With `SHA256SUMS.txt` in the same
folder as the download, on macOS:

```sh
shasum -a 256 --ignore-missing -c SHA256SUMS.txt
```

On Linux:

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

On Windows, `Get-FileHash <file>` in PowerShell prints the SHA-256 to compare with the line in `SHA256SUMS.txt`.

## Update the app

TRC doesn't update itself yet. Install the newer file the same way as the first one. On Gentoo, `emerge --sync` and your
usual update of `@world` bring it. Your settings, hosts and sessions stay.

- **Daemons.** TRC upgrades an older daemon by itself when it connects to a host or to This computer. Every session
  keeps running.
- **Sessions you already have.** A session runs in the version it was started with until you close it, so what a new
  version fixes in the sessions themselves counts for new ones. With 0.10.1, that is output that could end a session,
  the permissions of files made in one, and [Clear scrollback](restore.md#clear-scrollback). To get those fixes, close
  the sessions you started before the update and open new ones.
- **Several computers.** When one of your computers updates a host's daemon, an older app on another may no longer
  connect to that host. Update TRC there too.

### From version 0.9 on Linux

Before 0.10 the deb and rpm were called `trc-desktop`, as was the command. The new package replaces the old one, and
your settings, hosts and sessions stay.

On Gentoo, where TRC 0.9 came as an archive with `app-misc/trc-desktop-bin`, remove that first:

```sh
sudo emerge --ask --depclean app-misc/trc-desktop-bin
```

Then delete `/etc/portage/repos.conf/trc.conf`, `/var/db/repos/trc-gentoo` and
`/etc/portage/package.accept_keywords/trc`.

### Going back to a version before 0.9

Before you do, set every host's default shell in [Settings](settings.md), under Hosts, to the first choice again. Older
versions refuse a `hosts.json` that names a default shell, so they start with no hosts and replace the file when you add
one.

## Remove the app

Removing the app leaves the daemons on your hosts and on this computer, with their sessions. To remove them too, choose
Remove daemon from host in the details of each host and of This computer first, as [Hosts](hosts.md#host-actions)
describes.

- **macOS:** quit TRC and delete Terminal Remote Control from Applications.
- **Windows:** in Settings, Apps, Installed apps, choose Uninstall for Terminal Remote Control. If you unpacked the zip,
  delete its folder.
- **Linux:** remove the package `terminal-remote-control` (`gui-terms/terminal-remote-control` on Gentoo), or delete the
  AppImage.

[Files and folders](files.md) lists what stays, such as your settings and logs, and how to remove a daemon without the
app.
