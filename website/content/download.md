---
title: 'Downloads'
description: 'Download Terminal Remote Control for macOS, Windows and Linux: disk images, installers, deb, rpm, AppImage, the Gentoo overlay, checksums and older versions.'
layout: 'download'
systems:
    - id: 'macos'
      title: 'macOS'
      needs: 'For macOS 15 or later. Open the disk image and drag the app to Applications. macOS blocks the first launch, as this version isn’t notarized.'
      guide: 'on-macos'
      files:
          - { for: 'Macs with Apple silicon', kind: 'Disk image (dmg)', name: 'TRC-%s-mac-arm64.dmg' }
          - { for: 'Macs with an Intel processor', kind: 'Disk image (dmg)', name: 'TRC-%s-mac-x64.dmg' }
          - { for: 'Macs with Apple silicon', kind: 'Archive (zip)', name: 'TRC-%s-mac-arm64.zip' }
          - { for: 'Macs with an Intel processor', kind: 'Archive (zip)', name: 'TRC-%s-mac-x64.zip' }
    - id: 'windows'
      title: 'Windows'
      needs: 'For Windows 11. The installer needs no administrator rights. Windows may warn you first, as this version isn’t signed.'
      guide: 'on-windows'
      files:
          - { for: 'Most PCs (x64)', kind: 'Installer (exe)', name: 'TRC-%s-win-x64-setup.exe' }
          - { for: 'PCs with an Arm processor', kind: 'Installer (exe)', name: 'TRC-%s-win-arm64-setup.exe' }
          - { for: 'Most PCs (x64)', kind: 'Without an installer (zip)', name: 'TRC-%s-win-x64.zip' }
          - { for: 'PCs with an Arm processor', kind: 'Without an installer (zip)', name: 'TRC-%s-win-arm64.zip' }
    - id: 'linux'
      title: 'Linux'
      needs: 'For GNOME or KDE Plasma on Wayland, or GNOME on X11 on Ubuntu 24.04. On Ubuntu 24.04 and later choose the deb: Ubuntu keeps the AppImage from using its sandbox, and the app doesn’t run without it.'
      guide: 'on-linux'
      files:
          - { for: 'Ubuntu and Debian, x64', kind: 'Package (deb)', name: 'terminal-remote-control-%s-linux-amd64.deb' }
          - {
                for: 'Ubuntu and Debian, arm64',
                kind: 'Package (deb)',
                name: 'terminal-remote-control-%s-linux-arm64.deb',
            }
          - {
                for: 'Fedora and openSUSE, x64',
                kind: 'Package (rpm)',
                name: 'terminal-remote-control-%s-linux-x86_64.rpm',
            }
          - {
                for: 'Fedora and openSUSE, arm64',
                kind: 'Package (rpm)',
                name: 'terminal-remote-control-%s-linux-aarch64.rpm',
            }
          - {
                for: 'Other distributions, x64',
                kind: 'AppImage',
                name: 'terminal-remote-control-%s-linux-x86_64.AppImage',
            }
          - {
                for: 'Other distributions, arm64',
                kind: 'AppImage',
                name: 'terminal-remote-control-%s-linux-arm64.AppImage',
            }
---

## Gentoo

Add the app's [overlay](https://github.com/renatorroliveira/terminal-remote-control-overlay), which every release updates,
accept the testing keyword and install the package. New versions then come with your usual update of `@world`.

```sh
sudo eselect repository add terminal-remote-control-overlay git https://github.com/renatorroliveira/terminal-remote-control-overlay.git
sudo emaint sync -r terminal-remote-control-overlay
echo 'gui-terms/terminal-remote-control' | sudo tee /etc/portage/package.accept_keywords/terminal-remote-control
sudo emerge --ask gui-terms/terminal-remote-control
```

`eselect repository` comes with `app-eselect/eselect-repository`, and syncing needs `dev-vcs/git`. If you have version 0.9,
[remove it first](guide/install.md#from-version-09-on-linux).

## Check your download

Each release has a file with the SHA-256 checksum of every download, `SHA256SUMS.txt`. Put it in the same folder as your
download. The check shows that the file is complete and intact. It can't show who made it, as the checksums come from the
same place as the files.

On Linux:

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

On macOS:

```sh
shasum -a 256 --ignore-missing -c SHA256SUMS.txt
```

On Windows, compare what this prints with the file's line in `SHA256SUMS.txt`:

```powershell
Get-FileHash .\TRC-*-win-*
```

## Older versions

Every version, with its notes and its files, is on the
[Releases page on GitHub](https://github.com/renatorroliveira/terminal-remote-control/releases).
