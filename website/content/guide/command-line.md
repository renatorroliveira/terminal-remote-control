---
title: 'Command line'
description: 'Start TRC from a terminal on macOS, Windows or Linux, force screen-reader mode for one launch, and use another TRC home with TRC_HOME.'
weight: 140
---

You rarely need the command line: TRC starts from Applications, the Start menu or your desktop's app menu. From a
terminal, you can also give it an option for one launch, or another folder for its files.

## Start the app

| System  | Command                                                                        |
| ------- | ------------------------------------------------------------------------------ |
| macOS   | `open -a "Terminal Remote Control"`                                            |
| Windows | `& "$env:LOCALAPPDATA\Programs\TRC\Terminal Remote Control.exe"` in PowerShell |
| Linux   | `terminal-remote-control-desktop`, or the AppImage's own path                  |

The Linux command comes with the deb, the rpm and the Gentoo package. Before 0.10 it was called `trc-desktop`. If you
unpacked the zip on Windows, run `Terminal Remote Control.exe` from its folder.

## Force screen-reader mode

`--screen-reader-mode=on`, `--screen-reader-mode=off` or `--screen-reader-mode=auto` sets [screen-reader
mode](accessibility.md) for one launch, whatever the setting says. `auto` turns it on when a screen reader or other
assistive technology uses the app. TRC doesn't keep the option's choice, and ignores any other value. A choice you make
in Settings or the command palette while the app runs applies at once and is kept.

On macOS, put the option after `--args`:

```sh
open -a "Terminal Remote Control" --args --screen-reader-mode=on
```

On Windows, in PowerShell:

```powershell
& "$env:LOCALAPPDATA\Programs\TRC\Terminal Remote Control.exe" --screen-reader-mode=on
```

On Linux:

```sh
terminal-remote-control-desktop --screen-reader-mode=on
```

## Use another TRC home

The environment variable `TRC_HOME` names the folder for TRC's settings, hosts and [other files](files.md), and for This
computer's daemon and its sessions. A leading `~` means your home folder, also as `~\` on Windows, and a relative path
lies under your home folder. Without `TRC_HOME`, the folder is `.trc` in your home folder.

On macOS:

```sh
TRC_HOME=~/work/trc open -n "/Applications/Terminal Remote Control.app"
```

On Windows, in PowerShell:

```powershell
$env:TRC_HOME = '~\work\trc'
& "$env:LOCALAPPDATA\Programs\TRC\Terminal Remote Control.exe"
```

On Linux:

```sh
TRC_HOME=~/work/trc terminal-remote-control-desktop
```

TRC reads the variable at each launch, so set it every time you want that folder. Logs and Chromium's own data don't
move with it.

On Windows, name a new folder for TRC alone. TRC changes the permissions of that folder and of everything in it, so that
only your account and Windows itself can open it. It leaves a drive's root, your profile folder and any folder that holds
your profile as they are, so what it keeps there isn't limited to your account.

## Start it a second time

TRC runs once for each user. Starting it while it runs brings its window to the front, restored if it was minimized, and
does nothing else: the new launch's option and `TRC_HOME` are ignored. Quit TRC first to use them. Your sessions keep
running meanwhile, except on [some Linux hosts](sessions.md#hosts-that-end-your-programs).

## When it does not start on Linux

TRC doesn't run without its sandbox. Started as an AppImage where the system doesn't allow one, or with `--no-sandbox`,
it says why in the terminal and in a window, and exits with status 1 once you close that window.
[Troubleshooting](troubleshooting.md#the-app-does-not-start) has what to do.

## The daemon's program

`trcd`, the daemon on your hosts and on your computer, is run by the app and by the system's login services. It has no
commands for people.
