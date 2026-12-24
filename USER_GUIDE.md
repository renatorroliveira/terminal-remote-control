# Terminal Remote Control user guide

Terminal Remote Control (TRC) runs terminal sessions on your own Mac, Windows or Linux computer and on your Linux and
macOS hosts, and shows them in one accessible window, on macOS, Windows or Linux. The sessions belong to a small daemon, `trcd`, that the app installs for your user
on each computer, so a session keeps running when you quit the app or lose the network.

This guide covers version 0.10. It gives the macOS keys; [On Windows](#on-windows) and
[On Linux](#on-linux) have the requirements, install, keys and This computer of those apps. [What's not there yet](#whats-not-there-yet) lists what later
releases add.

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [Quick start with VoiceOver](#quick-start-with-voiceover)
- [This computer](#this-computer)
- [Add a host](#add-a-host)
- [Connect](#connect)
- [Sessions](#sessions)
- [The terminal](#the-terminal)
- [Moving around and commands](#moving-around-and-commands)
- [Settings](#settings)
- [Appearance](#appearance)
- [Accessibility](#accessibility)
- [Files and folders](#files-and-folders)
- [Troubleshooting](#troubleshooting)
- [On Windows](#on-windows)
- [On Linux](#on-linux)
- [What's not there yet](#whats-not-there-yet)

## Requirements

For the other apps, see [Requirements and install on Windows](#requirements-and-install-on-windows) and
[Requirements and install on Linux](#requirements-and-install-on-linux). On your Mac:

- macOS 15 or later, on Apple silicon or Intel.
- OpenSSH 8.5 or later. The one that ships with macOS works.
- An SSH key that reaches each host, loaded in your SSH agent (`ssh-add -l` lists it). TRC never asks for
  passwords or passphrases.

On each host:

- Linux on x86_64 or arm64, or macOS 14 or later on Apple silicon or Intel, with Remote Login on. Version 0.5 was
  tested on macOS 26.
- `sshd` that accepts your key, and a POSIX shell.
- A few megabytes free in your home folder, or in another folder you choose, that allows running programs (not
  mounted `noexec`), and `sha256sum` or `shasum`. The host needs no internet access, no root or sudo, and no packages.

TRC uses your own SSH setup: `~/.ssh/config` (aliases, `ProxyCommand`, `ProxyJump`, ports, users), your agent and
your `known_hosts`. It never changes your SSH configuration or your keys. The one file it writes is your known hosts
file, the first `UserKnownHostsFile` your SSH config names (`~/.ssh/known_hosts` unless you set another), and only
when you trust a new host key. If your config sends known hosts to `/dev/null`, as some generated configs do, TRC's own
connections use `~/.ssh/known_hosts` instead, so a key you trust is kept and checked; `ssh` in Terminal still follows
your config.

## Install

For the other apps, see [Requirements and install on Windows](#requirements-and-install-on-windows) and
[Requirements and install on Linux](#requirements-and-install-on-linux).

1. Download the release for your Mac from the
   [Releases page](https://github.com/renatorroliveira/terminal-remote-control/releases): `TRC-<version>-mac-arm64.dmg`
   for Apple silicon, or `TRC-<version>-mac-x64.dmg` for Intel. `SHA256SUMS.txt` lists every file's checksum;
   with it in the same folder, `shasum -a 256 --ignore-missing -c SHA256SUMS.txt` checks that your download is
   complete and intact. It comes from the same Releases page, so it cannot show who made the files.
2. Open the dmg and drag Terminal Remote Control to Applications.
3. Open it once from Applications. 0.x releases are alpha, experimental builds: they are ad-hoc signed, not
   notarized, so macOS blocks the first launch. Signed builds start with 1.0.0.
   Open System Settings, then Privacy & Security, and choose Open Anyway next to the message about Terminal Remote
   Control. Or, in Terminal:

    ```sh
    xattr -dr com.apple.quarantine "/Applications/Terminal Remote Control.app"
    ```

## Quick start with VoiceOver

VO below means the VoiceOver keys: Control-Option, or Caps Lock if you set VoiceOver to use it.

1. Turn on VoiceOver with Command-F5, then open Terminal Remote Control. TRC notices VoiceOver, turns on
   screen-reader mode and says so.
2. Press Command-F6 until VoiceOver says "Sessions and hosts", then press Tab until it says "New host". Type a host
   as you would after `ssh`, and press Return. TRC says each step of connecting.
3. Press Command-T for a new session. Focus moves to its terminal, and VoiceOver says the session's name and host.
4. Type commands as in any terminal. TRC speaks new output as it arrives and leaves out what you type, which
   VoiceOver already echoes. Press Control to stop VoiceOver speaking; Shift-Command-A mutes the session's output.
5. To read what is on the screen, press VO-L for the line at the cursor. For everything, press Option-F2: review
   mode holds the whole scrollback as text that you read with the arrow keys and VoiceOver's usual commands.
   Escape returns to the terminal.
6. Select text in review mode with Shift and the arrow keys; VO-F6 reads the selection and Command-C copies it.
7. Command-F6 moves between the sidebar, the terminal and the status bar. In the session list, Up and Down Arrow
   move between sessions and Return opens one.
8. Option-F1 lists the shortcuts for where you are. Help, then Terminal Remote Control Help, opens this guide
   in its own window.

## This computer

On a Mac, This computer, first in the sidebar, is the Mac itself: its sessions run on the Mac, with no SSH, and work
like any host's, from New session (your login shell) to restore and sharing. See also
[This computer on Windows](#this-computer-on-windows) and [This computer on Linux](#this-computer-on-linux).

- **Setup.** At first launch, and whenever its daemon is missing, TRC installs the daemon in the TRC home, `~/.trc`,
  and registers it as a LaunchAgent, `~/Library/LaunchAgents/dev.trc.trcd-<8 hexadecimal digits>.plist`, which
  starts it at login and again if it crashes. No step asks for an administrator password. Each step shows and is
  announced, as for any host. macOS may then say that a background item was added, and lists `trcd` in System
  Settings, General, Login Items & Extensions; leave it allowed there. When the daemon runs without its LaunchAgent,
  so it would neither start at login nor restart after a crash, TRC says so and lists it in Notifications; choose
  Restart daemon in This computer's details to register it again.
- **What survives.** Local sessions keep running when you quit the app, when it crashes or is forced to quit, and
  when the daemon is killed or updated. Logging out of macOS ends no session either: the daemon starts again at
  your next login and takes them back. After the Mac restarts, your sessions come back when you log in, below their
  saved scrollback, as on any host [after a restart](#after-a-restart).
- **Files and folders macOS protects.** The first time a command in a local session reads your Desktop, Documents
  or Downloads folder, or a removable or network volume, macOS asks whether "trcd" may; the command waits until you
  answer. TRC itself opens none of them: macOS names `trcd` because it started the programs you run in your
  sessions, as it names Terminal for a command run in Terminal, so a tool that looks through your home folder asks
  for each. In 0.x releases, which are ad-hoc signed, an update of TRC may ask again. To stop the questions, give the
  running `trcd` Full Disk Access: in Terminal, run
  `plutil -extract ProgramArguments.0 raw ~/Library/LaunchAgents/dev.trc.trcd-*.plist`, which prints its path when
  TRC's LaunchAgent is the only one; then in System Settings, Privacy & Security, Full Disk Access, choose the +
  button, press Shift+Command+G and paste that path. Sessions started before an update keep the older `trcd`
  until they restart.
- **Another Mac.** A computer that adds this Mac as a host, with the default install location, reaches the same
  daemon and the same sessions.

This computer can't be forgotten, and its install location can't be moved. Remove daemon, in its details, removes
its daemon and LaunchAgent; Connect installs them again.

## Add a host

The sidebar's Hosts section has the New host field, with Add host to its right.

1. Type the host as you would after `ssh`: an alias from your SSH config (`devbox`), or `user@host`,
   `host:port` or `user@host:port`. As you type, TRC offers hosts you added before and the `Host` entries of your
   `~/.ssh/config` and the files it includes; press Down Arrow to pick one.
2. To log in as another user than your SSH config names, put it in the host, as `user@host`. TRC runs its own command on
   the host, so it ignores `RemoteCommand`, `SessionType`, `StdinNull` and `ForkAfterAuthentication` in your SSH config.
3. Press Return or choose Add host.

TRC connects to the new host at once. The first time, it installs the daemon under `~/.trc` on the host, which
takes a few seconds; each step shows in the host's state and is announced.

On a Mac host, the daemon is a LaunchAgent while you're logged in to that Mac's desktop, so it starts at login
there; otherwise it runs on its own, and after that Mac restarts, its sessions come back when you connect again.

### Trust a host key

When your `known_hosts` doesn't know the host yet, a dialog shows the host, its key type and the SHA-256
fingerprint in a field you can select and copy. Compare it with one you got from the host's owner, then choose
Trust, which adds the key to `~/.ssh/known_hosts`, or Reject (or press Escape). Take as long as you need: the
question never times out. Trust can be chosen a second after the question appears, so that a double click can't trust a
key unread. The dialog names the machine the key belongs to: behind a jump host, that can be the jump host, which has a
key of its own.

TRC refuses a host whose key changed. If you expected the change, remove the old key yourself
(`ssh-keygen -R <host>`) and connect again.

### Host actions

Open a host's actions with Shift-F10, the Menu key or Control-click on it in the Hosts list or the Sessions list, or
find them in the command palette:

- **New session**, **Connect**, **Disconnect** or **Cancel connecting**.
- **Test connection**: connects, says whether it works, and disconnects again.
- **Details**: the connection, the daemon's version, how long it has run, how it runs (as a systemd user service or
  on its own), whether it fails to save some sessions' scrollback, and its install and log locations, which you can
  select and copy. From there:
    - **Upgrade daemon** shows when the host runs an older daemon than this app brings. TRC also upgrades an older
      daemon by itself when it connects; either way every session keeps running. A session runs in the version it was
      started with until you close it, so what a new version fixes in the sessions themselves counts for new ones: with
      0.10.1, output that could end a session, the permissions of files made in one, and Clear scrollback. To get those
      fixes, close the sessions you started before the update and open new ones.
    - **Restart daemon** restarts the daemon's core. Sessions keep running, and TRC reconnects at once.
    - **Remove daemon from host…** lists the sessions that will stop and what it deletes, and asks first. If the host
      isn't connected, TRC can't tell which sessions run there, and says that all of them stop. It stops every session,
      then deletes the daemon's programs, the sessions' saved scrollback and its logs from the install location; files you put there stay. The host stays in TRC as "Daemon removed" and isn't connected again, even
      at launch, until you connect it, which installs the daemon again.
- **Change install location**: for a host whose home folder can't run programs (mounted `noexec`), pick another
  folder, such as one on another disk. The next connection uses it. Only you, or root, may be able to change that
  folder and each folder above it; a shared folder is fine only with the sticky bit, as `/var/tmp` has. TRC refuses
  a location other users could change, since they could swap the daemon it runs.
- **Forget**: removes the host from TRC, after asking what happens to its sessions: **Forget and leave sessions
  running** keeps them on the host, and adding the host again shows them; **Stop sessions, remove the daemon and
  forget** removes the daemon first, as above, and keeps the host if that fails.

## Connect

When the app opens, it connects to every known host at once. The sessions each host had when you last quit show
right away, marked Reconnecting, and you can work in any host that is back while the others reconnect. A host
that fails shows no dialog; if the network might fix the failure, TRC keeps trying, as after a lost connection.

Each host in the Hosts section shows its state as an icon and as text: Not connected, Connecting, Connected,
Reconnecting, Connection failed or Disconnected. Its button connects, cancels or disconnects it; while the host
reconnects, it tries again now, and after a failure it retries.

If your key is a security key, TRC shows and says "Touch your security key for <host>" while ssh waits for the
touch.

When a working connection drops, TRC says "Connection to <host> lost", lists it in the notifications, and
reconnects by itself: at once, then after 1, 2 and 4 seconds, then every 5 seconds for 5 minutes, then every 30
seconds. When your Mac wakes or its network changes, a host waiting to reconnect tries at once, and a connected
host is checked within 5 seconds. Your sessions keep running on the host the whole time. While TRC reconnects, the
host's sessions show Reconnecting and their terminals take no input: a key press is not sent and not kept for
later, and TRC shows and says "Reconnecting — input not sent". Once the host is back, TRC says "Reconnected to
<host>" and each open terminal picks up where it left off, with the output it missed added below what it already
showed. When a host has more missed output than it keeps, the terminal shows the session's whole buffer again
instead.

To stop TRC trying, choose Stop reconnecting to <host> in the host's context menu or the command palette; the
host's sessions then show Disconnected until you connect it. When reconnecting needs you, for example because
the agent has no key the host accepts, TRC stops trying, says why and lists it, and the host's button retries.

When a connection you started fails, a dialog names the host, explains the reason (for example, the agent has no
key the host accepts, the host is unreachable, or the connection timed out) and offers the details ssh reported.
Choose OK to close it.

## Sessions

The Sessions list is a tree: each connected host, then its sessions. It is one stop for Tab.

| Action                                   | Keys or gesture                                           |
| ---------------------------------------- | --------------------------------------------------------- |
| Move through hosts and sessions          | Up and Down Arrow, Home, End, or type the start of a name |
| Expand or collapse a host                | Right or Left Arrow, Return, or click its name            |
| Go from a session to its host            | Left Arrow                                                |
| Open a session                           | Return, Space or click                                    |
| New session on this or the last host     | Command-T                                                 |
| New session on a host, in a shell of it  | The + to the right of its name, or its actions            |
| New session with a shell, folder or name | Shift-Command-T                                           |
| Next and previous session                | Shift-Command-] and Shift-Command-[                       |
| A session's or host's actions            | Shift-F10, the Menu key, Control-click or right-click     |

- **Opening.** Moving through the list doesn't switch sessions. Opening one moves focus to its terminal, and TRC
  says its name, host and state, and whether it has output you haven't seen.
- **Where a session is.** Each session's name starts with the last two folders it's working in, such as `src/trc`,
  with your home folder shown as `~`, as in `~/src`. TRC shows it once the host has connected.
- **States.** A shape at the end of each session says its state: filled while it runs, half filled while it starts
  or its host reconnects, hollow while its host is disconnected, and a circle with a dash once it has exited,
  stopped or failed to start. Pointing at it shows the state, and VoiceOver reads it with the name: Starting,
  Running, Exited (with the exit code or signal), Stopped, Failed to start, Ended by restart, Processes ended,
  Disconnected or Reconnecting. "New output" shows while it has output you haven't seen, "restored" until you open
  a session the host [restored](#after-a-restart), and "scrollback not saved" while the host can't save its
  scrollback (VoiceOver reads why with the host's name). VoiceOver also reads its position, such as "2 of 3".
- **New session.** The + beside a connected host's name, and the host's actions, offer a new session in its default
  shell, and one in each shell it has when there are several. The default is your login shell on the host until you choose another in
  Settings, under Hosts.
- **New session with options.** Choose the host, the shell, the working folder, a name, and environment variables
  (one `NAME=value` per line; `NAME=` removes a variable). On a host whose daemon is 0.4.0 or later, two switches
  also choose whether the session is restored after a restart and whether its scrollback is saved to disk.
- **Session actions.** Rename (F2 on the session's row, too, a shortcut you can change in Settings; an empty name shows the title the program sets),
  Session settings… (the two
  switches above), Stop, Restart (same shell, folder and environment; the scrollback stays), Duplicate (same shell
  and folder), Move up, Move down, and Close, which asks first because it deletes the session and its scrollback,
  on the host's disk too. Command+W, or Ctrl+Shift+W on Windows (Session > Close session… on a Mac, File > Close session… on Windows),
  closes the open session
  the same way, whether it runs or has ended. You can also drag a session up or down its host's list. The command palette lists the open
  session's actions too.
- **Ending a session.** Type `exit`, or end its program. A session that exits cleanly (code 0) leaves the list,
  unless you turn off "Close sessions that exit cleanly" in [Settings](#settings); one that failed stays, so you
  can read its last output. While an ended session is open, a banner above its terminal says why it ended, and
  VoiceOver reads it when it ends; its Restart Session button starts the shell again below the scrollback, and
  Remove Session… asks, then takes it out of the list.
- **Stopping.** Stop asks the program to end, then forces it after the seconds Settings sets (5 by default).

Sessions keep running on the host when you quit the app, when it crashes or is forced to quit, and when the
connection drops. When the app connects again, it lists them, and opening one shows its screen as the host has
it now, with the output they wrote while you were away. They also come back after the host restarts; see
[After a restart](#after-a-restart).

On a Linux host where your user has lingering on (`loginctl enable-linger`), the host's systemd keeps the TRC
daemon running and restarts it if it fails; elsewhere the daemon runs on its own. Either way your sessions outlive
the connection. The exception is a host that ends your processes when your last connection closes
(`KillUserProcesses=yes`) while lingering is off: its status says "Connected; programs end when its last connection
closes", and TRC warns you before the first session you create there. The sessions themselves come back the next
time TRC connects, each in a new shell below its saved scrollback (see [After a restart](#after-a-restart)), but
whatever ran in them has ended. TRC never turns lingering on for you; the host's administrator can.

The first time you quit while sessions run, TRC says that they keep running and offers Quit, Quit and Stop All
Sessions, and Cancel; it doesn't ask again. To end every session, choose Quit and Stop All Sessions… in the TRC
menu or the command palette: TRC says how many sessions on how many hosts it will stop, and names any host that
isn't connected, where sessions keep running. Once you confirm, it stops them and quits; if a host refuses, TRC
stays open and says which.

### After a restart

The daemon saves each session's scrollback to disk on the host as it arrives, in a folder no other user can read under
the install location (`~/.trc/sessions`), within 5 seconds of the screen (NFR-08). When a restart of the host, a
logout that ends your processes, or a crash of the daemon's own process for a session ends a session's processes
while it was running, the daemon brings the session back the next time TRC connects: the same shell, name, size,
place in the list and environment, in the folder it was last in, below its saved scrollback and a line such as
"Session restored after restart on 2026-11-16 09:30:00 UTC. Previous processes ended." Only the shell starts;
nothing that ran in it runs again, and variables you exported in the shell are gone. If its folder no longer exists,
or on Windows leads off your drive letters, such as a folder on a network share or a link to one, it starts in your
home folder and says so: a restore never looks at a folder outside your drive letters. Restarting or duplicating a
session, or opening a new one in the open session's folder, does the same, as the folder comes from what the session
reported. A session started before TRC 0.8.1 would not check its folder, so TRC restarts it only once it has
stopped, and only in a folder on your drive letters; otherwise it says so, and you can duplicate the session instead. The saved scrollback is history you can read, select and copy, in review mode too; new output continues below
the line.

TRC says how many sessions each host restored, such as "devbox-1 restarted: 3 sessions restored", lists it in
Notifications, and marks each session "restored" until you open it on this Mac. Sessions you stopped or that had
exited stay in the list as they were, with their saved scrollback; one whose restore is off shows "Ended by restart"
or "Processes ended". A shell that exits, or that something ends on its own, leaves its session "Exited" as
always. Close or restart them when you're done. A session whose daemon process ends 3 times within 10 minutes is
left "Failed to start" instead of starting again and again; Restart starts it again below its saved scrollback.

Two switches in Session settings… choose what each session keeps; both are on for new sessions:

- **Restore after restart.** Off, the session stays ended after a restart, with its saved scrollback.
- **Save scrollback to disk.** Off, none of its output is written to disk, not even the title its programs set, so
  it comes back without scrollback. Turning it off deletes what was saved. Use it for sessions that print secrets.

Either way, the daemon keeps what bringing a session back needs beside its scrollback: its name, shell, folder,
size, place in the list and the environment variables you gave it in New Session…. Don't put secrets in those
variables.

**Clear scrollback** (Command-K, the Edit menu, the terminal's context menu or the command palette) clears the
open session's scrollback in every app that has it open and deletes the copy on disk; TRC says "Scrollback
cleared". While a full-screen program such as vim runs, the scrollback goes when the program ends (in
sessions started with 0.10.1 or later; in older ones it comes back). When a
command erases the scrollback itself, as `reset` does, and `clear` on Linux, the copy on disk goes too. Closing a session deletes everything saved for it. If the host can't save a session's scrollback, for
example because its disk is full, TRC says so once, the session shows "scrollback not saved", and it keeps running;
saving resumes by itself once it can.

On a Linux host, or a Mac without a GUI login, nothing starts the daemon when the host boots: TRC registers nothing
outside the install location there. The sessions come back when TRC next connects and starts the daemon. On This
computer, and on a Mac host you are logged in to, the LaunchAgent starts it when you log in.

### Sharing a session with another computer

The app on another computer can open the same session at the same time: both see its output as it comes and both
can type. The session's size follows the computer you used last. When the other computer sets it, your terminal
shows the session at that size, and the status bar and the terminal's description say "Size set by another
client"; focus the terminal or type to take the size back. When the other computer types into the session you
have open, TRC says "Input from another client" once, until it stops typing for a few seconds.

A session started before you updated the host's daemon from 0.2.0 serves one computer at a time until you close
it. When another computer opens it, your terminal says "Opened on another client — input not sent"; open the
session again to take it back.

## The terminal

The terminal takes every key you type, including Escape, Tab and the arrow keys, and sends it to the session. The
Command key belongs to the app.

| Action                              | Keys or gesture                                                     |
| ----------------------------------- | ------------------------------------------------------------------- |
| Copy the selection                  | Command-C. Wrapped lines come out as the program printed them       |
| Paste                               | Command-V. More than one line asks first and says how many          |
| Copy, Paste, List Links and Look Up | Shift-F10, the Menu key, Control-click or right-click               |
| Clear the scrollback                | Command-K, also on disk on the host                                 |
| Select text                         | Drag. Drag past the top or bottom edge to scroll; farther is faster |
| Scroll back and forward a page      | Shift-Page Up and Shift-Page Down                                   |
| Look up the selected word           | Control-Command-D, or Edit, then Look Up                            |
| Speak the selection                 | Edit, then Speech, then Start Speaking                              |

Programs that ask for the kitty keyboard protocol (Claude Code, Neovim, Helix and others) receive modified keys
such as Shift-Return and Control-Tab as distinct keys. Others receive the classic xterm codes.

The terminal sets `TERM=xterm-256color`, `COLORTERM=truecolor` and `TERM_PROGRAM=trc`, and resizes the session's
PTY to fit the window.

Programs can't read your clipboard, and by default they can't write it either. To let a host's programs write it
(for example tmux or Neovim copying over OSC 52), turn on that host's switch in Settings, under Hosts; TRC then says
each time a program puts text on the clipboard.

A selection of more than 5,000 lines still copies whole; VoiceOver sees its first 5,000 lines, and TRC says so.
Pasting more than one line shows the text and asks first, because the shell may run each line. Programs that ask
for bracketed paste, such as bash and zsh, then wait for Return before they run anything; Escape characters in the text
reach them as a visible ␛.

When you scroll back, the terminal stays where you are while output arrives, and a "New output below" button appears
(TRC says so once). Click it, press Shift-Page Down to the end, or type to return to the bottom.

The bell never flashes: the status bar shows "Bell" for a few seconds and TRC says it, with a short tone when sound
cues are on. A session in the background
gets a "bell" badge in the session list instead, until you open it.

### Review mode and Find

Option-F2 opens review mode: the whole scrollback and screen as a read-only text field over the terminal, with the
caret on the cursor's line. VoiceOver reads it by character, word, line and paragraph, a braille display follows
the caret, and Shift with the arrow keys selects text for Command-C. Command-Up and Command-Down go to the start
and the end; output that arrives meanwhile doesn't move you, TRC says "New output" once, and Command-Down brings it
in. TRC doesn't speak other output while review mode is open. A selection can span the whole scrollback, and Command-C
takes all of it; assistive technology sees the part on the 500 lines around the caret, and TRC says so when you copy more.
Option-F2 or Escape returns to the terminal; review mode never sends keys to the program.

Command-F opens Find above the terminal. Type to search, from the most recent output back; Return finds the
previous match and Shift-Return the next. Match case and Regular expression narrow it. TRC selects each match, says
"Match 3 of 17", and in review mode moves the caret to it. Escape closes Find and returns where you were.

### Links

Command-click a web address in the terminal, or a link a program prints (such as `ls --hyperlink`), to open it
with the app macOS assigns to it, such as your browser. Shift-Command-O lists the links on the screen, so you can
open one from the keyboard.

In This computer's sessions, TRC also finds file paths that start from the root, such as `/opt/notes/todo.md`, or
from a drive on Windows, such as `D:\Projects\notes.txt`, and opens them with the app your system assigns to the file.
Paths in a host's sessions name files on that host, so TRC leaves them alone. A file link opens only a folder or a
document, such as text, a PDF, an image, a video or source code; anything else, such as a program, a script, a web
page, an SVG or XML file, a shortcut or a type TRC doesn't list, could run if opened, so TRC shows it in its folder
instead. So it does with a folder on a Mac whose name has an extension, such as an app, and with a Windows folder
named for a system object, such as `x.{645FF040-5081-101B-9F08-00AA002F954E}`. On Windows, a link whose path leads
to another computer, through a link or a drive mapped to a share, does nothing, and so does one through links TRC
can't read or too many of them.

Programs decide what links say, so TRC first shows the full address and asks. When the link's text differs from
its address, the dialog says so. Choose "Always open links that start with https://example.com" to trust that
site: from then on its links open without asking. TRC keeps the trusted prefixes in `accept_urls.json` (see
[Files and folders](#files-and-folders)). Links without a site, such as `mailto:` or `file:` links, always ask.
TRC never opens `javascript:` or `data:` links.

### Shell integration

In bash, zsh, fish and PowerShell, TRC marks where each prompt, command and output begins and how each command
ended, so you can move between commands and hear when one fails. It works without any change to your
shell's files: when a shell starts, TRC has it read a short script of TRC's first, which then runs your own startup
files as the shell would (`.bash_profile` or `.bashrc`, `.zshrc`, `config.fish`), on Linux and on Macs, including
the bash 3.2 that comes with macOS. fish 4 marks its commands itself, so TRC adds nothing there. A shell that
already marks its commands, as iTerm2's integration makes it, works too.

PowerShell 7 (`pwsh`), on Windows and on hosts, and Windows PowerShell 5.1 run TRC's script after your profile. TRC
passes it on the command line rather than as a file, so it runs under every execution policy, Windows' default,
Restricted, included, and changes none. TRC also marks where each command starts, with PSReadLine or without it, as
when Windows PowerShell 5.1 or PowerShell 7.5 or earlier leaves PSReadLine out because a screen reader is running. Under the AllSigned policy,
PowerShell 7 itself asks whether to run Microsoft's signed module files, PSReadLine's as it starts and others as it
first loads them; that question comes from PowerShell, as in any terminal, and TRC answers nothing for you.

Other shells, such as `sh`, `dash`, busybox `ash`, cmd and the shells of WSL distributions, get no marks; commands then can't be moved between, and TRC
says why when you try. To start a host's shells without shell integration, turn off that host's switch in
Settings, under Hosts, Shell integration; the change applies to new sessions, and to each session of a connected
host the next time its shell starts; a session of a host that isn't connected keeps its setting.
A session started before TRC 0.6 keeps working as it was, without shell integration, even after Restart, as its
processes predate it; a new session has it.

### Commands

With shell integration, these work in the terminal and in review mode:

| Action                           | Keys                    |
| -------------------------------- | ----------------------- |
| Previous command, next command   | Option-Command-Up, Down |
| Read the last command's output   | Option-Command-R        |
| Select the last command's output | Option-Command-A        |
| Copy the last command's output   | Option-Command-C        |

- **Moving.** In the terminal, the first Option-Command-Up goes to the last command you ran, scrolling it to the
  top; each one after goes further back, and typing starts again from the prompt. In review mode, moving starts
  from the line the caret is on and selects the command's line, so VoiceOver reads it. TRC says the command's line,
  and whether it failed or still runs; at either end it says there's no earlier or no later command.
- **Reading.** Option-Command-R speaks the last command's output, up to its last 100 lines; select or copy it to
  read all of it. While a command still runs, it reads what it printed so far; while a full-screen program such as
  `vim` runs, it reads the last command that finished, which moving and selecting can't reach then. A selection of
  more than 5,000 lines is copied whole, though VoiceOver sees its first 5,000.
- **Failed commands.** When a command in the open session fails, TRC says "Command failed, exit code 2" after its
  output, and the status bar shows how the last command ended. Settings, under Commands, turns the announcement
  off, and has a sound for a failed command (on) and for one that succeeds (off); both play only while sound cues
  are on, at most once a second.
- **Why it doesn't work.** Without marks, TRC says why: shell integration is off for the host, the shell has
  none, the session's shell started without it, no command has run yet, or a full-screen program has the screen.

### Background sessions

TRC tells you when something happens in a session that isn't open: its program rings the bell, its process ends,
or a command that ran longer than 10 seconds finishes (this needs shell integration). It says so politely, such as
"Session build on devbox-1: command finished, exit code 1.", once per session for a burst of events, and the
session's row shows "bell", "ended" or "command finished", with an icon, until you open it.

In Settings, under Background sessions, each event can be announced (on by default), posted as a macOS
notification (off by default), or both, and the 10 seconds can change (1 to 3,600). A notification names the
session and its host, never its output; choosing it opens the session. A session posts at most one notification
of each kind every 10 seconds, and each one TRC posts is also kept in the Notifications list, in case macOS doesn't show it.

## Moving around and commands

The window has three regions: the sidebar (sessions and hosts), the terminal, and the status bar at the bottom.

| Action                                       | Keys                                                  |
| -------------------------------------------- | ----------------------------------------------------- |
| Next region, previous region                 | Command-F6, Shift-Command-F6                          |
| Command palette                              | Shift-Command-P                                       |
| Go to any session by name, host or title     | Command-P                                             |
| Show or hide the sidebar                     | Control-Command-S, or Enter on the sidebar's edge     |
| Tab moves focus out of the terminal (toggle) | Shift-Command-M                                       |
| Send the next key to the terminal            | Shift-Command-K                                       |
| Mute output announcements for this session   | Shift-Command-A                                       |
| Notifications                                | Shift-Command-N                                       |
| List the links on the screen                 | Shift-Command-O                                       |
| Review mode, the whole buffer as text        | Option-F2                                             |
| Find in the terminal                         | Command-F                                             |
| Clear the scrollback, on the host's disk too | Command-K                                             |
| Actions for the focused session or host      | Shift-F10, the Menu key, Control-click or right-click |

- **Regions.** Moving to a region puts you back where you were in it. A hidden sidebar is skipped.
- **Tab focus mode.** The terminal normally sends Tab to the shell. With Tab focus mode on, Tab and Shift-Tab
  leave the terminal like in any other field. The status bar shows the mode, and TRC says which way Tab goes.
- **Send next key.** After Shift-Command-K, the next key goes to the program even if it is an app shortcut.
- **Command palette.** Type part of a name, then press Return. The palette lists every command with its shortcut,
  every host action (connect, disconnect, new session) and every session to open. Escape closes it.
- **Go to session.** Command-P lists every session on every host. Type part of its name, its host or what runs in
  it; TRC says how many sessions match. Down Arrow and Return open the one you want; Escape goes back.
- **Status bar.** It shows the open session's host and its connection, the daemon version on that host, the "Tab
  moves focus" and "Mute output" switches, and the Notifications button, a bell with the number of notifications
  waiting.
- **Notifications.** Connection failures and lost connections stay in the list until you dismiss them, including
  failures while connecting at launch. TRC also says when a host connects, reconnects or loses its connection.
- **Menus.** View and Terminal hold the same commands, with their Command shortcuts.

## Settings

Settings, at the bottom of the sidebar, shows the settings in the terminal's place; Command-, (or Terminal Remote
Control, then Settings…) and the command palette do the same. On the left are the sections, with Search settings
above them: choose a section to see its settings, or type in Search settings to show the settings of every section
whose name or description holds what you type; the line under the field says how many are shown. Every change
applies at once and is kept; Escape or Close returns to where you were, and opening a session shows its terminal
again.

| Section                  | Settings                                                                                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Appearance               | Theme; minimum text contrast (4.5 to 1, or 7 to 1; text a program prints as dim can stay below it); text size; line height; letter spacing; cursor shape, bar width and blinking; sidebar width                                                    |
| Speech and announcements | Screen-reader mode (automatic, on or off); Announcements (Detailed, or Brief, which leaves out the steps of connecting); the shortcut hint VoiceOver reads after the terminal's name; the flood threshold (5 to 100 lines a second, 20 by default) |
| Sound                    | Sound cues, off by default: short tones for the bell, a host connecting, a lost or failed connection, and typing that was not sent, each also announced or shown; their volume                                                                     |
| Keyboard                 | Tab moves focus out of the terminal, from launch on; plain F6 and Shift-F6 move between regions; every command's shortcut (Change, then press the new shortcut; Reset gives the default back)                                                      |
| Sessions                 | Where new sessions start (the home folder, or the open session's folder); scrollback lines for new sessions (1,000 to 100,000); the seconds Stop waits; closing sessions that exit cleanly; asking before a paste of more than one line            |
| Commands                 | Announcing failed commands; a sound for a failed command and for one that succeeds (see [Commands](#commands))                                                                                                                                     |
| Background sessions      | For a bell, a session that ends and a long command that finishes, announcing it and posting a macOS notification; the seconds before a command counts as long (see [Background sessions](#background-sessions))                                    |
| Hosts                    | For each host, its default shell, whether its programs may write the clipboard (OSC 52), and whether its shells start with shell integration                                                                                                       |

## Appearance

- **Theme.** Settings, under Appearance, or View, then Theme: Midnight (the default, black with green, high contrast), System (follows macOS
  light or dark), Light, Dark, High contrast light and High contrast dark. TRC also follows the macOS Increase
  contrast and Reduce motion settings.
- **Terminal text size.** Command-= makes the terminal text bigger, Command-- smaller and Command-0 returns it to
  the default, in steps of 10% from 50% to 200% (also in the Terminal menu). Every session follows, resizes to fit,
  and TRC says the new size and remembers it.
- **Cursor and spacing.** The cursor is a block that doesn't blink. Settings, under Appearance, changes its
  shape (block, bar or underline), the bar's width (1 to 6 pixels), blinking, the line height (1 to 2) and the
  letter spacing (0 to 4 pixels). Programs can change the shape and stop the blinking, but not start it. A blinking cursor stops after 5 seconds without typing, and never blinks while
  macOS Reduce motion is on.
- **Window size.** View, then Zoom In (Control-Command-=), Zoom Out (Control-Command--) and Actual Size
  (Control-Command-0) scale the whole window, sidebar included. Option-Command-= and - stay macOS Zoom's.
- **Sidebar width.** Drag the sidebar's right edge, between 300 and 800 pixels. Or focus the edge with Tab and use
  Left and Right (10 pixels per press), Home (narrowest) and End (widest); Enter hides the sidebar and shows it
  again. You can also type the width in Settings, under Appearance. TRC remembers the width and whether the sidebar is
  hidden.

## Accessibility

- **VoiceOver** reads the terminal as a text field holding the screen's text, by character, word or line. The
  text field's cursor is the terminal's cursor, so VoiceOver and Zoom follow it as you type.
- **Selection** in the terminal is real text selection, so Speak Selection, Look Up and Services work on it.
- **The window's title** names the open session and its host.
- **Keyboard.** Every control works with the keyboard, with a visible focus ring, and the terminal never traps
  focus: Command-F6 always leaves it, and Tab focus mode lets Tab leave it too.
- **Accessibility help.** Option-F1, or Help, then Accessibility Help, lists the shortcuts for where you are (the
  terminal, review mode or the session list), then those that work everywhere, with the shortcut each command has
  now. Its User guide button opens this guide.
- **User guide.** Help, then Terminal Remote Control Help, opens this guide in a window of its own, as headings,
  lists and tables that VoiceOver reads like any web page.
- **Announcements.** Status changes, such as Tab focus mode or a host connecting, are spoken without moving focus.
- **Spoken output.** In screen-reader mode, TRC speaks the open session's new output as it arrives, line after
  line, without moving focus:
    - It doesn't repeat what you type, which VoiceOver already echoes.
    - Sessions in the background stay silent. Shift-Command-A mutes and unmutes the open session.
    - When more than 20 lines arrive in a second, TRC stops reading line by line and, once the output pauses, says
      how many lines arrived, such as "312 lines of output".
    - In full-screen programs such as vim, less and htop, it reads the line at the cursor when the cursor moves to
      another line or that line changes.
    - Pressing any key drops the output still waiting to be spoken.
- **Screen-reader mode** turns on by itself when VoiceOver or other assistive technology starts using the app, and
  TRC says so. To force it, pick On or Off for Screen-reader mode in Settings, or choose "Screen reader mode: on",
  "Screen reader mode: off" or "Screen reader mode: automatic" in the command palette (Shift-Command-P); TRC
  remembers the choice. For one launch, start the app
  with the flag:

    ```sh
    open -a "Terminal Remote Control" --args --screen-reader-mode=on
    ```

- **Voice Control** can choose every button by its name, for example "Click New session on devbox".
- **Fonts.** TRC embeds Atkinson Hyperlegible Next for the interface and Intel One Mono for the terminal.

## Files and folders

On your Mac, TRC keeps its settings in the TRC home, `~/.trc`:

| File               | Holds                                                                                                                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `config.json`      | Your [settings](#settings), the screen-reader mode, the sidebar's width (`sidebarWidth`, 300 to 800) and whether it is hidden (`sidebarCollapsed`), and whether the first-quit message was shown (`quitNoticeShown`)                                                                 |
| `hosts.json`       | The known hosts, and per host its default shell (`defaultShell`), `allowClipboardWrites` (off unless `true`) and `daemonRemoved` (set after Remove daemon, so TRC doesn't connect the host by itself)                                                                                |
| `sessions.json`    | Each host's sessions as TRC last listed them (name, title, shell, order and state, and the restore each was last opened after), so they show at once at the next launch. No title is kept for a session that saves nothing to disk. TRC rewrites it; the host's own list always wins |
| `accept_urls.json` | The link prefixes you trust, as a JSON list such as `["https://github.com/myteam/"]`. A prefix matches up to a `/`, `?` or `#`, so `https://github.com` never matches `https://github.com.evil.example`                                                                              |

No other user can read these files. Edit `config.json` while the app is closed; a value TRC can't use falls back
to its default. If TRC can't use part of `config.json`, `hosts.json` or `accept_urls.json`, for example after a typo, it
uses the rest and saves a copy, such as `hosts.unusable-1.json`, before it changes the file. It never replaces a file it
can't open.

Before you go back to a version older than 0.9, set every host's default shell in Settings, under Hosts, to the first
choice again. Older versions refuse a `hosts.json` that names a default shell, so they start with no hosts and replace
the file when you add one.

To use another folder, set `TRC_HOME` when you start the app. A leading `~` means your home folder, and a relative
path lies under it:

```sh
TRC_HOME=~/work/trc open -n "/Applications/Terminal Remote Control.app"
```

Logs and Chromium's own data stay in `~/Library/Application Support/Terminal Remote Control`. Logs never hold
terminal output, keystrokes, environment values or keys.

On each host, and for This computer in the TRC home, the daemon lives in `~/.trc`: its binaries under `versions/`,
its socket under `run/`, its logs, each session's record and saved scrollback under `sessions/`, and the shell
integration scripts under `shell-integration/`, which no other user can read. On a Mac where it runs as a LaunchAgent, its plist is `~/Library/LaunchAgents/dev.trc.trcd-<hash>.plist`.

### Removing TRC by hand

Remove daemon from host, in a host's details, does all of this for you. Without the app, on a Linux host:

1. End the daemon and its sessions: `pkill -f "$HOME/.trc/versions/"` (use the host's install location if you moved
   it). If the daemon ran as a systemd user service, `systemctl --user stop 'trcd-*.service'` stops it first.
2. Delete what TRC wrote: `rm -rf ~/.trc/versions ~/.trc/sessions ~/.trc/shell-integration ~/.trc/logs ~/.trc/run ~/.trc/install.lock`, then
   `rmdir ~/.trc` if nothing else is left there. A host whose install location has a long path keeps the daemon's
   sockets in `/tmp/trc-<your user ID>` instead of `run/`; delete that folder too.

On a Mac, This computer or a Mac host, first boot the LaunchAgent out and delete its plist:

```sh
for plist in ~/Library/LaunchAgents/dev.trc.trcd-*.plist; do
    launchctl bootout "gui/$(id -u)/$(basename "$plist" .plist)"
    rm "$plist"
done
```

Then end the daemon and delete its folders as on Linux. Apart from that plist, TRC registers nothing outside the
install location: no service file, no shell startup line and nothing that starts at boot.

On the Mac, quit TRC, then delete the app from Applications, the TRC home (`~/.trc`, or the folder `TRC_HOME` names)
and `~/Library/Application Support/Terminal Remote Control`. The keys TRC accepted at a first connection stay in
your `~/.ssh/known_hosts`, as any ssh client's do.

The licenses of the software TRC includes are in the app, in
`Terminal Remote Control.app/Contents/Resources/notices/THIRD_PARTY_NOTICES.txt`; Electron's and Chromium's are in
`LICENSE.electron.txt` and `LICENSES.chromium.html` beside it.

## Troubleshooting

| The dialog says                                      | What to do                                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No SSH agent is running, or your agent holds no keys | Start `ssh-agent` and add your key with `ssh-add`, then connect again.                                                                                        |
| Your key needs its passphrase, or its PIN            | Add the key with `ssh-add`, which asks for it, then connect again.                                                                                            |
| The host refused every key ssh offered               | Check that `ssh <host>` works in Terminal without a password.                                                                                                 |
| The host couldn't be found, or didn't answer         | Check the name, your network or VPN, and any `ProxyCommand` or `ProxyJump` your config needs.                                                                 |
| The host key has changed                             | Ask the administrator of the host the message names, which can be a jump host. Only if the new fingerprint matches, run the `ssh-keygen -R` command it shows. |
| The known hosts file didn't keep the key you trusted | Check that you can write the file the dialog names, and that your SSH config's `UserKnownHostsFile` includes it.                                              |
| The host runs a newer daemon than this app           | Another Mac installed a newer TRC on this host. Update the app.                                                                                               |
| The install location doesn't allow running programs  | Choose another install location from the host's actions, then connect again.                                                                                  |
| Other users can change the install location          | If the folder named in the details is yours, run `chmod go-w` on it on the host; otherwise choose a location only you can change. Then connect again.         |
| The daemon couldn't be installed                     | Check free space and permissions in the install location on the host.                                                                                         |

If the app doesn't open after you download it, see [Install](#install), step 3.

`ssh -G <host>` shows the settings ssh will use for a host, and `ssh -v <host>` shows each connection step.

## On Windows

Version 0.7 brought the app to Windows 11, on x64 and arm64. It reaches the same Linux and macOS hosts through
Windows' own OpenSSH, and everything above works the same, with Windows keys. Version 0.8 adds sessions on the
Windows PC itself: [This computer on Windows](#this-computer-on-windows).

### Requirements and install on Windows

- Windows 11, on x64 or arm64.
- The OpenSSH client that comes with Windows. TRC runs `C:\Windows\System32\OpenSSH\ssh.exe` by its full path and
  reads your `%USERPROFILE%\.ssh\config` and `known_hosts`, as it does on a Mac.
- Your key in the OpenSSH Authentication Agent. Windows ships that service turned off, and only an administrator can
  turn it on, once: in Services, set OpenSSH Authentication Agent to start automatically and start it, or run
  `Get-Service ssh-agent | Set-Service -StartupType Automatic; Start-Service ssh-agent` in PowerShell run as
  administrator. Then, as yourself, `ssh-add` your key. TRC says so when the agent isn't running.

1. Download `TRC-<version>-win-x64-setup.exe` from the
   [Releases page](https://github.com/renatorroliveira/terminal-remote-control/releases), or
   `TRC-<version>-win-arm64-setup.exe` for an arm64 PC. In PowerShell, `Get-FileHash <file>` prints the SHA-256 to
   compare with `SHA256SUMS.txt`.
2. Run it. 0.x releases are alpha builds and aren't signed, so Microsoft Defender SmartScreen may say "Windows
   protected your PC": choose More info, then Run anyway. The installer needs no administrator rights. It installs
   for you alone, into `%LOCALAPPDATA%\Programs\TRC`, adds Terminal Remote Control to the Start menu, and opens it.
3. Or unpack `TRC-<version>-win-<arch>.zip` into any folder and run `Terminal Remote Control.exe` from there. Windows
   shows TRC's notifications only for the installed app, whose Start menu shortcut carries its identity.

To remove the installed app, choose Uninstall for Terminal Remote Control in Settings, Apps, Installed apps. The
daemons on your hosts and This computer's stay, with their sessions; Remove daemon, in each host's details and in This
computer's, removes them first.

### This computer on Windows

This computer, first in the sidebar, is the PC itself: its sessions run in Windows' pseudoconsole, with no SSH, and
work like any host's, from restore to sharing and command navigation.

- **Setup.** At first launch, and whenever its daemon is missing, TRC installs it in the TRC home,
  `%USERPROFILE%\.trc`, with Microsoft's pseudoconsole beside it, and adds it to your startup apps, so it starts when
  you sign in. Nothing asks for an administrator. It should appear as TRC daemon in Settings, Apps, Startup, and in Task
  Manager's Startup apps; leave it on. When it is off, TRC says so and lists it in Notifications: turn it on there, then choose
  Restart daemon in This computer's details.
- **Shells.** New session starts PowerShell 7 when it is installed, otherwise Windows PowerShell, unless you choose
  another default in Settings, under Hosts. The + beside This computer and New session with options (Ctrl+Shift+Space)
  also offer Windows PowerShell, Command Prompt and each of your WSL distributions;
  Docker Desktop's own distribution is left out. Each shell starts with your own Windows environment, as a new
  Windows Terminal tab does.
- **What survives.** Sessions keep running when you quit the app, when it crashes, when Task Manager ends it or its
  whole process tree, and when the daemon is updated or ends, as when it crashes. Ending the daemon's own process
  tree in Task Manager ends its sessions' programs too, which then come back as after a sign-out. Signing out of
  Windows or restarting the PC ends their programs; the daemon starts again when you sign in, and your sessions come back when TRC next connects,
  below their saved scrollback, each in a new shell, as on any host [after a restart](#after-a-restart).
- **Stop.** Stop session asks the shell to close, as closing its window does, and ends it after the grace period.

This computer can't be forgotten, and its install location can't be moved. Remove daemon, in its details, ends its
sessions, removes it from your startup apps and deletes what it wrote; Connect installs it again.

### Quick start with NVDA, JAWS or Narrator

1. Open Terminal Remote Control from the Start menu. TRC notices your screen reader, turns on screen-reader mode
   and says so.
2. Press Ctrl+F6 until you hear "Sessions and hosts", then Tab to "New host". Type a host as you would after `ssh`,
   and press Enter. TRC says each step of connecting.
3. Press Ctrl+Shift+T for a new session. Focus moves to its terminal, an editable text field, so your screen reader
   reads it by character, word and line as you move.
4. Type commands. TRC speaks new output as it arrives, and leaves out what you type; Ctrl+Shift+A mutes the
   session's output.
5. Alt+F2 opens review mode: the whole scrollback as text, read with the arrow keys and your screen reader's reading
   commands. Escape returns to the terminal.
6. Alt+F1 lists the shortcuts for where you are. Pressing Alt alone moves to the menu bar: File, Edit, View,
   Terminal and Help. In the terminal, F10 goes to the program, as htop and mc use it to quit.

### Windows keys

The shortcuts that use Command on a Mac use Ctrl+Shift on Windows, as Windows Terminal's do. The terminal keeps Ctrl
and Alt with a letter for the program: Alt with a letter is the shell's Meta key, such as Alt+B and Alt+F in bash,
so in the terminal it never opens a menu. Ctrl+W stays the shell's delete-word and vim's window key, which is why
closing a session takes Ctrl+Shift+W, as closing a tab does in Windows Terminal. Alt+F4 closes the window and Alt+Space opens its
window menu, from the terminal too; Send next key sends either to the program instead. TRC binds no Ctrl+Alt chord, which types characters with AltGr on many keyboards and is Magnifier's,
nor the Windows key.

| Action                                       | Keys                                      |
| -------------------------------------------- | ----------------------------------------- |
| Next region, previous region                 | Ctrl+F6, Ctrl+Shift+F6                    |
| Command palette                              | Ctrl+Shift+P                              |
| Go to any session                            | Ctrl+Shift+G                              |
| New session, new session with options        | Ctrl+Shift+T, Ctrl+Shift+Space            |
| Next session, previous session               | Ctrl+Tab, Ctrl+Shift+Tab                  |
| Close session                                | Ctrl+Shift+W                              |
| Show or hide the sidebar                     | Ctrl+Shift+S                              |
| Tab moves focus out of the terminal (toggle) | Ctrl+Shift+M                              |
| Send the next key to the terminal            | Ctrl+Shift+K                              |
| Mute output announcements for this session   | Ctrl+Shift+A                              |
| Notifications                                | Ctrl+Shift+N                              |
| List the links on the screen                 | Ctrl+Shift+O                              |
| Open the link under the pointer              | Ctrl+click                                |
| Review mode; its start and end               | Alt+F2; Ctrl+Home and Ctrl+End            |
| Find in the terminal                         | Ctrl+Shift+F                              |
| Clear the scrollback                         | Ctrl+Shift+L                              |
| Previous command, next command               | Ctrl+Up, Ctrl+Down                        |
| Read, select, copy the last command's output | Ctrl+Shift+R, Ctrl+Shift+Up, Ctrl+Shift+Y |
| Bigger, smaller, default terminal text       | Ctrl+=, Ctrl+-, Ctrl+Shift+0              |
| Accessibility help                           | Alt+F1                                    |
| Settings                                     | Ctrl+,                                    |
| Actions for what has focus                   | Shift+F10, the Menu key or right-click    |

Settings, under Keyboard, changes any shortcut, and turns on plain F6 and Shift+F6 for the regions. TRC refuses a
shortcut the shell, Windows or a screen reader needs, and says why.

### Copy and paste on Windows

Copy and paste leave the shell its keys: Ctrl+Shift+C or Ctrl+Insert copies the selection, and Ctrl+Shift+V or
Shift+Insert pastes. Ctrl+C always reaches the program as an interrupt, even while text is selected, since a
selection you can't see would otherwise turn an interrupt into a copy; Ctrl+V reaches it too. To have Ctrl+C copy
while text is selected, as in Windows Terminal, turn on "Ctrl+C copies when text is selected" in Settings, under
Keyboard. Copied text has Windows line breaks. A double-click selects a word without the space after it. Characters
you type with AltGr reach the program as text.

### Magnifier and read aloud

TRC gives Windows the terminal's cursor, your selection and the text under the pointer, in the terminal and in
review mode, so Magnifier can follow the cursor as you type. Magnifier's read aloud uses Ctrl+Alt unless you change
its modifier in Magnifier's settings: Ctrl+Alt+Enter starts reading where the cursor or your selection is, and
Ctrl+Alt+click reads from the pointer.

### Contrast themes and animation effects

A Windows contrast theme gives the sidebar and the dialogs the theme's own colors; with Theme set to System, the
terminal takes them too. With Windows' Animation effects off, TRC plays no animation and the cursor never blinks.

### Files and folders on Windows

The TRC home is `%USERPROFILE%\.trc`, with the same files as on a Mac; `TRC_HOME` can name another folder, where a
leading `~\` means your profile folder. TRC's logs and Chromium's data are in `%APPDATA%\Terminal Remote Control`.
TRC limits both folders to your account alone and keeps Windows Search from indexing them.

This computer's daemon keeps its binaries, logs, sessions and shell integration scripts in the TRC home as on a host.
It listens on no network port: the app reaches it through named pipes, `\\.\pipe\trc-<16 hexadecimal digits>-core` and one
per session, that only your account may open. Its startup entry is a value named `TRC daemon <8 hexadecimal digits>`
under `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run`. Without the app, in PowerShell, this removes
the daemon, its startup entry and its sessions' files; set `$trc` to your TRC home first if `TRC_HOME` names another folder. A
program a session started may keep running; end it in Task Manager.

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

### Troubleshooting on Windows

| What happens                                           | What to do                                                                                                                                    |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows' OpenSSH Authentication Agent isn't running    | Have an administrator turn it on, as in [Requirements and install on Windows](#requirements-and-install-on-windows), then `ssh-add` your key. |
| "Windows protected your PC" when you run the installer | Choose More info, then Run anyway; 0.x builds aren't signed.                                                                                  |
| ssh says your key file is unprotected                  | Windows OpenSSH refuses a key other accounts can read. Give your account alone access to it, from its Properties, Security, Advanced.         |
| TRC says This computer's daemon won't start at sign-in | Turn TRC daemon on in Settings, Apps, Startup, then choose Restart daemon in This computer's details.                                         |
| A session's programs ended when you signed out         | Windows ends them at sign-out. The sessions come back, each in a new shell, when TRC next connects to This computer.                          |

## On Linux

Version 0.9 brought the app to Linux, on x64 and arm64, with sessions on the computer itself. It works as on Windows,
shortcuts included. This part covers what differs.

### Requirements and install on Linux

- GNOME or KDE Plasma on Wayland, or GNOME on X11 on Ubuntu 24.04. The packages were installed and started on Ubuntu
  22.04, 24.04 and 26.04 and Debian 13, and installed on Fedora 44 and 45, openSUSE Tumbleweed and Leap 16, and Gentoo.
- Your distribution's OpenSSH client, 8.5 or later, and an SSH agent with your key in it, as GNOME and KDE start one.
- Unprivileged user namespaces, which keep the app's windows in a sandbox. They are on in every distribution above;
  Ubuntu 24.04 and later allow them only to programs their packages name, so choose the deb there.

Download the file for your computer from the
[Releases page](https://github.com/renatorroliveira/terminal-remote-control/releases). `SHA256SUMS.txt` lists every
file's checksum: with it in the same folder, `sha256sum --ignore-missing -c SHA256SUMS.txt` checks your download. 0.x
releases are alpha builds and aren't signed.

- **Ubuntu and Debian:** `sudo apt install ./terminal-remote-control-<version>-linux-amd64.deb`, or `-arm64.deb` on arm64.
- **Fedora:** `sudo dnf install --nogpgcheck ./terminal-remote-control-<version>-linux-x86_64.rpm`, or `-aarch64.rpm` on arm64.
- **openSUSE:** `sudo zypper install --allow-unsigned-rpm ./terminal-remote-control-<version>-linux-x86_64.rpm`.
- **Gentoo:** add TRC's [overlay](https://github.com/renatorroliveira/terminal-remote-control-overlay), which each
  release updates, accept the testing keyword and install it. `eselect repository` comes with
  `app-eselect/eselect-repository`, and syncing needs `dev-vcs/git`. If you have TRC 0.9, remove it first, as described
  below:

    ```sh
    sudo eselect repository add terminal-remote-control-overlay git https://github.com/renatorroliveira/terminal-remote-control-overlay.git
    sudo emaint sync -r terminal-remote-control-overlay
    echo 'gui-terms/terminal-remote-control' | sudo tee /etc/portage/package.accept_keywords/terminal-remote-control
    sudo emerge --ask gui-terms/terminal-remote-control
    ```

- **Any other, or without root:** make the AppImage runnable and start it:
  `chmod +x terminal-remote-control-<version>-linux-x86_64.AppImage`, then `./terminal-remote-control-<version>-linux-x86_64.AppImage`. It needs FUSE 3
  (`fusermount3`), which most desktops have, and adds nothing to your app menu.

The packages add Terminal Remote Control to the app menu and the command `terminal-remote-control-desktop`. To update,
install the newer file the same way; on Gentoo, `emerge --sync` and your usual update of `@world` bring it. To remove
the app, remove the package `terminal-remote-control` (`gui-terms/terminal-remote-control` on Gentoo) or delete the
AppImage. The daemons on your hosts and This computer's stay, with their sessions; Remove daemon, in each
host's details and in This computer's, removes them first.

Before 0.10 the deb and rpm were called `trc-desktop`, as was the command. The new package replaces the old one, and your
settings, hosts and sessions stay. On Gentoo, where TRC came as an archive with `app-misc/trc-desktop-bin`, remove
that first with `sudo emerge --ask --depclean app-misc/trc-desktop-bin`, and delete `/etc/portage/repos.conf/trc.conf`,
`/var/db/repos/trc-gentoo` and `/etc/portage/package.accept_keywords/trc`.

### This computer on Linux

This computer, first in the sidebar, is the computer itself: its sessions run on it with no SSH, in your login shell
unless you choose another, and work like any host's, from restore to sharing and command navigation. They have your
desktop's environment, so graphical programs, your SSH agent and the session bus work in them; a session that another
computer's TRC restored after a restart, before TRC ran here, has it once you restart that session.

- **Setup.** At first launch, and whenever its daemon is missing, TRC installs it in the TRC home, `~/.trc`, and
  registers it with your user's service manager, so it starts when you log in to the desktop and again if it crashes:
  with systemd as
  `~/.config/systemd/user/trcd-login-<8 hexadecimal digits>.service`, with OpenRC as
  `~/.config/rc/init.d/trcd-login-<8 hexadecimal digits>` in your default runlevel. Nothing asks for root. Without either,
  or where they refuse it, the daemon runs on its own, and TRC says that nothing starts it at login and what logging out
  does. On a desktop other than GNOME and KDE Plasma, systemd starts it at login only where the desktop starts
  `graphical-session.target`.
- **What survives.** Sessions keep running when you quit the app, when it crashes, and when the daemon is updated or
  crashes. Under systemd, logging out ends their programs unless your user has lingering on
  (`loginctl enable-linger`); your sessions come back when you log in and TRC connects, below their saved scrollback,
  each in a new shell, as on any host [after a restart](#after-a-restart). Elsewhere they keep running, unless
  elogind's `KillUserProcesses` is on. This computer's state says which: "programs end when you log out", or "programs
  keep running when you log out"; without a service manager, the notice does.

This computer can't be forgotten, and its install location can't be moved. Remove daemon, in its details, ends its
sessions, removes its service and deletes what it wrote; Connect installs it again.

### The window on Linux

The menus are behind one Menu button, at the top left of the window. Click it, or press F10 when focus is outside the
terminal. In the terminal, F10 goes to the program: press Ctrl+F6 first. Drag the window by the strip beside the
button.

### Quick start with Orca

1. Turn Orca on with Super+Alt+S, before or after TRC: TRC notices it within a second, turns on screen-reader mode and
   says so.
2. Press Ctrl+F6 until you hear "Sessions and hosts", then Tab to "New host". Type a host as you would after `ssh`,
   and press Enter. TRC says each step of connecting.
3. Press Ctrl+Shift+T for a new session. Focus moves to its terminal, a text entry, so Orca reads it by character,
   word and line as you move.
4. Type commands. TRC speaks new output as it arrives, and leaves out what you type; Ctrl+Shift+A mutes the
   session's output.
5. Ctrl+Shift+F2 opens review mode: the whole scrollback as text, read with the arrow keys and Orca's reading
   commands. Escape returns to the terminal.
6. Ctrl+Shift+F1 lists the shortcuts for where you are. The menus are File, Edit, View, Terminal and Help: from the
   terminal press Ctrl+F6, then F10.

### GNOME Magnifier

Turn on the magnifier with Super+Alt+8. It follows the terminal's cursor as you type and focus as you move through the
window; Settings › Accessibility › Zoom sets how.

### Selecting and middle click

What you select in the terminal or in review mode goes to the desktop's PRIMARY selection as well: a middle click in any
app pastes it, and a middle click in the terminal pastes what you selected elsewhere. Several lines are confirmed first,
as in any paste. When a program such as htop or vim uses the mouse, clicks go to it: hold Shift to select with a drag,
or to paste with a middle click. Copied lines end as Linux programs expect, not as on Windows.

### Linux keys

The shortcuts are those of [Windows](#windows-keys), but for two that GNOME and KDE take: accessibility help is
Ctrl+Shift+F1 and review mode Ctrl+Shift+F2. TRC refuses a shortcut the desktop needs, and says why.

### Contrast, text size and animation on Linux

With the System theme, TRC follows the desktop's light or dark style and its High Contrast setting as you change them;
the other themes keep their own colors, and Midnight, the default, is a high-contrast theme already. Every theme follows
the desktop's Reduced Animation setting. GNOME's Large Text makes the whole window larger.

### Files and folders on Linux

The TRC home is `~/.trc`, with the same files as on a Mac, or the folder `TRC_HOME` names. TRC's logs and Chromium's
data are in `~/.config/Terminal Remote Control`. This computer's daemon keeps its binaries, sockets, logs, sessions and
shell integration scripts in the TRC home, as on a host, and its service file in the folder named above.

Without the app, this removes the daemon and its sessions. With systemd:

```sh
for unit in ~/.config/systemd/user/trcd-login-*.service; do
    systemctl --user disable --now "$(basename "$unit")"
    rm "$unit"
done
```

With OpenRC:

```sh
for service in ~/.config/rc/init.d/trcd-login-*; do
    name=$(basename "$service")
    rc-service --user "$name" stop
    rc-update --user delete "$name" default
    rm "$service"
done
```

Then end what is left and delete its folders, as in [Removing TRC by hand](#removing-trc-by-hand). Once the app is
removed too, `rm -r ~/.config/"Terminal Remote Control"` deletes its logs and Chromium's data.

### Troubleshooting on Linux

| What happens                                                                                                                             | What to do                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Terminal Remote Control cannot run safely here"                                                                                         | The system keeps the AppImage from using its sandbox, as Ubuntu 24.04 and later do. Install the deb or the rpm instead.                                                                         |
| The installed app does not start, and `terminal-remote-control-desktop` in a terminal says "No usable sandbox" or names `chrome-sandbox` | Unprivileged user namespaces are turned off for every program. An administrator can turn them on: `user.max_user_namespaces` above 0, and `kernel.unprivileged_userns_clone` 1 where it exists. |
| The AppImage says "No suitable fusermount binary found"                                                                                  | Install FUSE 3 (`fuse3`), or the package for your distribution instead.                                                                                                                         |
| TRC says nothing starts This computer's daemon at login                                                                                  | Your user has no systemd or OpenRC session, or it refused the daemon: OpenRC takes none from a folder whose path has spaces or special characters. Sessions come back when TRC next connects.   |
| After an app older than 0.9 removed this computer's daemon from another computer, its service stays                                      | Older apps do not know the service. Remove it as in [Files and folders on Linux](#files-and-folders-on-linux), or connect TRC here and choose Remove daemon.                                    |
| Orca says nothing in TRC                                                                                                                 | Check that Orca speaks in other apps. If it does in none, log out and in again: Orca and TRC meet on the desktop's accessibility bus, which starts with your login.                             |
| A session's programs ended when you logged out                                                                                           | systemd ends them unless your user has lingering on: `loginctl enable-linger`.                                                                                                                  |

## What's not there yet

Later releases add signed packages and automatic updates, and shell integration for the shells of WSL distributions on
This computer on Windows. [The PRD](docs/PRD.md) has the full plan.
