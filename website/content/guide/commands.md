---
title: 'Shell integration and commands'
description: 'How TRC marks each command in bash, zsh, fish and PowerShell, so you can move between commands, read their output and hear failures.'
weight: 80
---

In bash, zsh, fish and PowerShell, TRC marks where each prompt, command and output begins and how each command ended.
You can then move between commands, read, select or copy the output of the last one, and hear when one fails.

## Commands and their keys

These work in the terminal and in [review mode](terminal.md#review-mode):

| Action                           | macOS                     | Windows and Linux   |
| -------------------------------- | ------------------------- | ------------------- |
| Go to the previous command       | Option-Command-Up Arrow   | Ctrl+Up Arrow       |
| Go to the next command           | Option-Command-Down Arrow | Ctrl+Down Arrow     |
| Read the last command's output   | Option-Command-R          | Ctrl+Shift+R        |
| Select the last command's output | Option-Command-A          | Ctrl+Shift+Up Arrow |
| Copy the last command's output   | Option-Command-C          | Ctrl+Shift+Y        |

They are in the Terminal menu and the command palette too.

### Moving between commands

In the terminal, the first Previous command goes to the last command you ran, scrolling it to the top. Each one after
goes further back, and typing starts again from the prompt. In review mode, moving starts from the line the caret is on
and selects the command's line, so your screen reader reads it.

TRC says the command's line, and whether it failed or still runs. At either end it says there's no earlier or no later
command. TRC keeps the places of the last 300 commands of each session.

### Reading, selecting and copying output

- **Reading** speaks the last command's output, up to its last 100 lines. Select or copy it to read all of it.
- **While a command still runs,** you get what it printed so far.
- **While a full-screen program runs,** such as `vim`, reading and copying take the last command that finished. Moving
  and selecting can't reach it then, and a screen reader says so.
- **Long output.** A selection of more than 5,000 lines is copied whole, though assistive technology sees its first
  5,000.

## When a command fails

When a command in the open session fails, TRC says "Command failed, exit code 2" after its output, and the status bar
shows how the last command ended. [Settings](settings.md#commands), under Commands, turns the announcement off, and has
a sound for a failed command (on) and for one that succeeds (off). Both play only while sound cues are on, at most once
a second.

For commands in sessions you don't have open, see [Background sessions](background-sessions.md).

## How shell integration works

It works without any change to your shell's files. When a shell starts, TRC has it read a short script of TRC's first,
which then runs your own startup files as the shell would (`.bash_profile` or `.bashrc`, `.zshrc`, `config.fish`), on
Linux and on Macs, including the bash 3.2 that comes with macOS. fish 4 marks its commands itself, so TRC adds nothing
there. A shell that already marks its commands, as iTerm2's integration makes it, works too.

### PowerShell

PowerShell 7 (`pwsh`), on Windows and on hosts, and Windows PowerShell 5.1 run TRC's script after your profile. TRC
passes it on the command line rather than as a file, so it runs under every execution policy, including Restricted,
Windows' default, and changes none.

TRC also marks where each command starts with PSReadLine or without it, as when Windows PowerShell 5.1, or PowerShell
7.5 or earlier, leaves PSReadLine out because a screen reader is running.

Under the AllSigned policy, PowerShell 7 itself asks whether to run Microsoft's signed module files: PSReadLine's as it
starts, and others as it first loads them. That question comes from PowerShell, as in any terminal, and TRC answers
nothing for you.

### Shells without marks

Other shells, such as `sh`, `dash`, busybox `ash`, Command Prompt and the shells of WSL distributions, get no marks. The
rest of TRC works in them as in any shell.

### Turning it off for a host

To start a host's shells without shell integration, turn off that host's switch in [Settings](settings.md#hosts), under
Hosts, Shell integration. The change applies to new sessions, and to each session of a connected host the next time its
shell starts. A session of a host that isn't connected keeps its setting.

## Why it doesn't work

When you ask for a command TRC can't reach, it says why:

- Shell integration is off for the host. Turn it on in Settings, under Hosts; it applies when a shell next starts.
- The shell has none; bash, zsh, fish and PowerShell do.
- The shell was started with arguments of its own. TRC adds its script only to one started without any.
- The session's shell started without it. A session started before TRC 0.6 keeps working as it was, even after Restart,
  as its processes predate shell integration; a new session has it.
- No command has run yet.
- A full-screen program has the screen.
