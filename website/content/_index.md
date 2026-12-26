---
title: 'Terminal Remote Control'
description: 'Terminal sessions on your own computer and your servers that keep running when you disconnect, in an app built to work with screen readers, magnifiers and voice control.'
tagline: 'an accessible terminal manager'
lead: 'Terminal sessions on your own computer and on your servers, in one window. On most hosts they keep running when you close the app or lose the network, and the app is built to work with screen readers, magnifiers and voice control.'
priority:
    title: 'Accessibility is our number 1 requirement'
    text: 'It comes before any feature. If TRC doesn’t work with your screen reader, your magnifier, voice control or the keyboard alone, that is a bug, and we want to hear about it.'
    guide: 'Find the guide for your setup'
    report: 'Report an accessibility problem'
screenshotAlt: 'The app’s window. On the left, sessions under two hosts, devbox and build-1. On the right, the open session’s terminal, with a list of files and the disk’s free space.'
features:
    - title: 'Sessions that outlive the app'
      text: 'Each session belongs to a small program on its host. Quit the app, close the laptop or lose the network, and what runs in it goes on, except on [some Linux hosts](guide/sessions.md#hosts-that-end-your-programs). When you come back, you see what you missed.'
    - title: 'Back after a restart'
      text: 'When a host restarts, each session that was running comes back in a new shell, in the folder it was in, below its saved scrollback. TRC never runs a command again by itself.'
    - title: 'Text that assistive technology can read'
      text: 'To the system, the terminal is a real text field with a real cursor and selection. So [screen readers](guide/how-to/_index.md) can read it, magnifiers can follow the cursor, and read-aloud tools can speak what you select.'
    - title: 'Review mode'
      text: 'One shortcut turns the whole scrollback into text that you read, search, select and copy with the arrow keys, while new output waits for you.'
    - title: 'Every action from the keyboard'
      text: 'Focus never gets trapped in the terminal. A palette lists every command, and you can change [each command’s shortcut](guide/keyboard.md).'
    - title: 'Spoken and shown'
      text: 'With a screen reader running, new output is spoken as it arrives, and a flood of it is summed up instead. Every sound cue is also shown or announced.'
    - title: 'Your own SSH setup'
      text: 'TRC connects with your system’s OpenSSH, your configuration and your keys. It opens no network port, never asks for a password and needs no root on the host.'
    - title: 'Move between commands'
      text: 'In bash, zsh, fish and PowerShell, jump from command to command, hear or copy the last one’s output, and be told when one fails.'
start:
    - 'Download TRC and install it. The guide has the steps for [macOS](guide/install.md#on-macos), [Windows](guide/install.md#on-windows) and [Linux](guide/install.md#on-linux).'
    - 'Open it. This computer, first in the list, is ready for sessions as soon as TRC has set it up.'
    - '[Add a host](guide/hosts.md) by typing it as you would after `ssh`, then connect it. TRC sets it up over SSH, without root.'
    - 'Start a session with Command-T on a Mac, or Ctrl+Shift+T on Windows and Linux. The first one opens on this computer; the actions of a host, on its button, start one there.'
journeys:
    - { page: 'voiceover' }
    - { page: 'nvda' }
    - { page: 'jaws' }
    - { page: 'narrator' }
    - { page: 'orca' }
    - { page: 'low-vision-macos' }
    - { page: 'low-vision-windows' }
    - { page: 'low-vision-linux' }
    - { page: 'keyboard-only' }
    - { page: 'voice-control' }
---

## What it is

Terminal Remote Control (TRC) is a desktop app for macOS, Windows and Linux. A list on the left holds your terminal
sessions, on this computer and on every host you reach over SSH. The one you choose opens on the right.

The sessions don't belong to the app. A small program on each host owns them, so they go on without it. TRC puts that
program there itself, over SSH and in your home folder.

## Why it exists

Work that takes hours leaves you a poor choice of terminals. In an ordinary terminal app, your shells end when the app quits,
and remote ones when the connection drops. A multiplexer such as tmux keeps them alive, but you set it up on every host, and
it draws its status bar and borders as characters, which a screen reader reads out as noise.

TRC is for people who want sessions that last and a terminal that their assistive technology can use. Accessibility
is its first requirement. Automated checks read the app through each system's
accessibility interface on every change. What people have tried by hand so far, and what nobody has yet, is
[written down in the guide](guide/accessibility.md#what-was-tested-and-how).
