# Epic 6 implementation plan: Windows desktop

| Field  | Value                                                                                                                                                                                                 |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status | Approved by the owner on 2026-11-21                                                                                                                                                                   |
| Owner  | Renato Oliveira                                                                                                                                                                                       |
| Scope  | PRD §9.6 (US-6.1 to US-6.3) plus every global requirement for what E6 delivers, in two releases (P-85)                                                                                                |
| Inputs | [PRD.md](../PRD.md) v0.20 (v0.21 for 0.8.1), [TECH_STACK.md](../TECH_STACK.md) v1.11 (v1.13 after part 2), the E1 to E5 plans, v0.6.1, [E6-windows-bringup.md](../verification/E6-windows-bringup.md) |

## 1. Context

E5 shipped as v0.6.0 and its host-key fix as v0.6.1. Before this plan, the owner had every default build and test flow
run on Windows (D-59 to D-64, `E6-windows-bringup.md`): `pnpm install`, `pnpm check`, the builds, `pnpm dist` and the
Linux daemons pass on Windows 11 x64, and libghostty-vt builds and passes for MSVC. The owner's own Windows workflow,
NVDA and JAWS plus Magnifier's read aloud, is what E6 is for.

E6 ships in two alpha releases (P-85):

- **0.7.0, the Windows app against Linux and macOS hosts (US-6.1).** Windows OpenSSH, Windows conventions, the
  Accessible Text Surface through UI Automation, installers, and the test tooling on Windows.
- **0.8.0, local Windows sessions (US-6.2) and command-aware PowerShell (US-6.3).** `trcd` on Windows: named pipes,
  ConPTY holders outside every job object, per-user auto-start, then PowerShell's shell integration.

What exists:

- the app builds, packages and opens on Windows, with no This computer;
- the protocol, the connection host's reducers, the ATS and the announcer, all OS-independent;
- `windows-sys` and the ConPTY plan in TECH_STACK §5.4 and §5.6, and the Windows profiles in §8.

What is missing (bring-up §"For the E6 plan"):

- **SSH.** The connection host spawns `/usr/bin/ssh`, and its `askpass` and `known-hosts` helpers are sh scripts,
  which Windows OpenSSH can't run. Git's OpenSSH 8.8 comes first on PATH on the owner's machine. The OpenSSH agent
  service is disabled, as Windows ships it.
- **Windows conventions.** The menu bar is macOS's (an app menu named after the product). The keymap is macOS's
  only. Copy last command output joins lines with LF while xterm.js copies with CRLF.
- **Assistive technology on Windows.** Nothing has checked the ATS through UI Automation or IAccessible2. Magnifier's
  read aloud isn't in the PRD's AT matrix (§7.3).
- **Privacy at rest.** The TRC home relies on the profile's ACL.
- **Packaging.** An unsigned x64 zip only (D-63).
- **Tests.** `tools/test-hosts` is sh and colima, `pnpm test:ax:mac` is a Swift probe of macOS's AX API, and nothing
  live has run on Windows.
- **The daemon.** `trcd` does not compile for Windows: 114 errors, from Unix sockets, rustix PTYs, processes and
  files, and Unix signals.

E1's working agreement (E1 plan §3) and its autonomy rule (P-20) apply unchanged. This PC is the owner's: tests kill
processes only by patterns under their scratch roots, and nothing logs the owner out, reboots or starts a screen
reader without warning them first.

## 2. Decisions

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P-84  | Story and decision numbers continue from the E5 plan (ST-74 onward, P-84 onward). S9 is 0.7.0's spike, re-scoped: libghostty-vt on MSVC was done in the bring-up, and the ConPTY holder moves to S15, 0.8.0's spike.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-85  | **Owner, 2026-11-21.** E6 ships as two alpha releases: 0.7.0 is US-6.1, the Windows conventions and Windows packages; 0.8.0 is US-6.2 and US-6.3. E7 becomes 0.9.0, and 1.0.0 stays E8's (D-43). Until 0.8.0 the Windows app shows no This computer, and says local sessions arrive in a later release.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P-86  | **Owner, 2026-11-21.** Copy and paste on Windows are strict: Ctrl+Shift+C and Ctrl+Insert copy, Ctrl+Shift+V and Shift+Insert paste, and Ctrl+C and Ctrl+V always reach the shell. Ctrl+C copying while a selection exists becomes a setting, off by default, since a selection a screen reader or magnifier user can't see would turn an interrupt into a copy. This amends A11Y-04.6, which had Ctrl+C copy by default on Windows and Linux; Linux follows in E7, as GNOME Terminal is strict too. Ctrl+Shift+C and Ctrl+Shift+V stay the app's even while a program has the kitty keyboard protocol on (review round 1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P-87  | **Owner, 2026-11-21.** Windows packages for x64 and arm64, each a per-user NSIS installer and a zip, unsigned until E8's Authenticode (SEC-04.1). The installer needs no administrator rights, installs into `%LOCALAPPDATA%\Programs\TRC` and adds a Start menu shortcut with the app's AppUserModelID, which Windows notifications need (US-5.3). They are built and verified in GitHub Actions only, x64 on `windows-2025` and arm64 on `windows-11-arm`; arm64 is tested on that runner alone. Supersedes D-63.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P-88  | **Owner, 2026-11-21.** The automated checks (PRD §11.2) gate 0.7.0 and 0.8.0, as P-83 had it for 0.6.0. `E6-manual-at.md` scripts every Windows cell: JAWS and NVDA, current and previous, Narrator, Magnifier with read aloud, Voice Access and Voice Typing. Those passes run at a later gate, before 1.0.0. Magnifier's read aloud joins PRD §7.3's Windows read-aloud cell beside Narrator: Ctrl+Alt+Enter reads the selection, and Ctrl+Alt+click reads from the pointer. A11Y-04.2 and A11Y-06 name it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P-89  | Windows OpenSSH (US-6.1.2): `%SystemRoot%\System32\OpenSSH\ssh.exe` by absolute path, never an ssh found on PATH, with `ssh-keygen` and `ssh-add` from the same folder for US-1.3's checks. `ssh -V` must report 8.5 or newer, as on macOS (this PC has 9.5p2). The agent is Windows' own (the `openssh-ssh-agent` pipe), or whatever `SSH_AUTH_SOCK` names. When the agent service is disabled, as Windows ships it, the failure says so and how to turn it on. That takes an administrator, so the app never does it (SEC-07).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P-90  | The helpers on Windows are `trcd.exe askpass` and `trcd.exe known-hosts`, as TECH_STACK §4.5 planned: the sh scripts' behavior, notices behind the nonce on stderr and every secret refused. 0.7.0 builds `trcd.exe` for Windows with only these subcommands and `--version`; the daemon modules compile for Unix only until ST-86. S9 checks how Windows ssh starts each helper, paths with spaces and non-ASCII names, and that no console window flashes for ssh or a helper. The answer may make `trcd.exe` a Windows-subsystem binary, which 0.8.0's core, started at login, needs anyway.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P-91  | D-58's discarding known_hosts check also counts `NUL`, in any case, and whatever S9 finds `ssh -G` reports on Windows for `/dev/null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-92  | Windows conventions (US-6.1.3, A11Y-05, A11Y-11). **Window:** a native title bar and menu bar, so UI Automation, Narrator and Voice Access see native menus. **Menus:** File (the Session menu's items, Settings, Exit), Edit, View, Terminal and Help (the user guide, Accessibility help, About). **Menu bar keys:** a lone Alt press reaches it, and F10 does outside the terminal, where the program gets F10 as it always has (htop and mc quit with it; corrected in review round 2); mnemonics work outside the terminal, and in the terminal Alt+letter stays the shell's Meta. **Copy:** every copy puts CRLF line breaks on the clipboard; paste still sends CR. **AltGr:** Ctrl+Alt is AltGr on many layouts, so the characters it types reach the shell as text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P-93  | The Windows keymap follows keymap.md's rules, with Windows' reserved keys. **Never used:** Control+letter (rule 3), Alt+letter (menus and Meta), any Control+Alt chord (AltGr, and Magnifier's modifier), the Windows key, and NVDA's and JAWS' Insert and Caps Lock chords. **Command becomes Control+Shift**, as Windows Terminal binds its commands. Alt+F1 is Accessibility help and Alt+F2 review mode, the PRD's proposals, and Ctrl+Shift+W closes a session (P-65). The Option+Command commands get their own chords in ST-78. keymap.md gains the Windows table, and a test checks it against `keymap.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P-94  | Privacy at rest on Windows (SEC-02, SEC-05: user-only access control lists). The TRC home and the app's log folder get a protected DACL that grants only the user's SID, with inheritance from above turned off. **Amended for 0.8.1 (D-68):** it grants the system's SID too. It is set at creation and checked at launch. They are also marked not content indexed, so Windows Search never indexes state or scrollback. The bundled `trcd.exe` applies it through `windows-sys`, the same code 0.8.0's daemon root uses. **Owner, 2026-11-28: confirmed.** From review round 1: a folder already private is left alone, and existing files are marked once; links are resolved first, so a junction's target is what becomes private; a `TRC_HOME` that names the profile, a folder holding it or a drive or share root keeps its own ACL, and the refusal is logged in `main.log` by the folder's role.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P-95  | Windows state files: `JsonStore` retries a rename that fails on a sharing violation (an antivirus or the indexer holding the file) for up to 1 s, then reports the failure and removes its temporary file (bring-up item 10); other platforms do not retry. `TRC_HOME` accepts `~\` (item 9).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P-96  | Test hosts on Windows. `tools/test-hosts`' sh scripts become TypeScript (D-60), driving colima on macOS and Docker Desktop's WSL 2 engine on Windows from the same `compose.yaml`, SSH on `127.0.0.1` only. The Windows app's integration, e2e, NFR and app soak suites run on this PC against them. **Owner, 2026-11-28: confirmed.** macOS hosts are not tested from Windows. The tart VM listens on the Mac's loopback only (P-57), and every Windows-specific part (ssh, helpers, app) is shared with Linux hosts, so the Mac's suites keep US-4.5. GitHub's Windows runners can't run Linux containers, so CI on Windows runs the unit gate, the builds and the packages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P-97  | Accessibility tree checks on Windows (PRD §11.2). `tools/uia-probe`, a Rust command-line tool on the `windows` crate's UI Automation bindings, reads the focused element's control type, name, TextPattern selection, caret range and bounding rectangles. Swift's `ax-probe` is macOS-only, and Python is ruled out. `pnpm test:ax:win` runs the ax suite with it. It takes focus, so the owner is warned first. NFR-04 on Windows is measured with Narrator on, since Narrator ships with Windows and can be started by a script; JAWS and NVDA wait for P-88's passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-98  | Test launches on Windows open unseen, as D-27 has it on macOS: shown inactive, fully transparent, click-through, kept off the taskbar and in the bottom-right corner, never focused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-99  | The Windows daemon (0.8.0, US-6.2.5, SEC-01, SEC-02). One `trcd` source, with the platform parts behind `cfg`. **Pipes:** the core's `\\.\pipe\trc-<hash of user SID and root>-core` and one per holder. Each pipe is the first instance, rejects remote clients, has a DACL that grants only the user, and its peers are checked by process token SID both ways (TECH_STACK §5.6). **Amended after the 0.8.0 review:** every client checks the server as it connects (`win::pipe::connect`), the core too when it reaches its holders, which it did not: another account could have served a holder's name and had the core adopt and relaunch a session of its making. A name another account takes first remains a denial of service only, as a secret in the names would break SEC-02.3. **One core:** `LockFileEx` on `run/core.lock` replaces `flock`. **Holders:** each owns its pseudoconsole through Microsoft's redistributable `conpty.dll` and `OpenConsole.exe` (MIT, pinned and verified). They start with `CREATE_BREAKAWAY_FROM_JOB` and `DETACHED_PROCESS`, and keep their shell's processes in a job object of their own, so Stop ends the whole tree. **Files:** syncs use `FlushFileBuffers`, and replacements use `MoveFileEx` with P-95's retry.                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-100 | Start and auto-start (US-6.2.1, R4, R5). **At login:** per user, without administrator rights. S15 picks the `HKCU\…\Run` value, visible and switchable in Settings' startup apps, unless S15 finds a per-user Task Scheduler logon task (no time limit) does better. **Breakaway refused:** when the app runs inside a job that forbids breakaway, the bridge starts the core through that registration, which runs outside the app's job. **After a crash:** the next bridge starts a core, as with the detached Linux core, while holders keep the sessions (US-2.5). **Logout and reboot** end holders; the core started at the next login restores them (US-6.2.3, as US-4.4). **Amended (S15, 2026-12-14):** no fallback: a Run value runs only at sign-in, so a core whose breakaway is refused starts inside the job, and the log says its sessions end with it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P-101 | This computer on Windows (US-6.2.2, US-6.2.4). **Install and reach:** first in the sidebar, its daemon in `%USERPROFILE%\.trc` (D-51), reached by starting `trcd.exe bootstrap`, which runs the bridge in its own process (P-110), and installed and upgraded as a host's is (D-46). Stopping an older core is a request over its pipe, then `TerminateProcess` only while that process still holds the lock. **Profiles:** TECH_STACK §8's pwsh, Windows PowerShell 5.1, cmd and WSL distributions; the default is pwsh when installed, else Windows PowerShell. **Environment:** each shell's comes from the user's token (`CreateEnvironmentBlock`), never the daemon's, plus §8's variables. **Stop:** closing the pseudoconsole sends the close request, and after the grace period the session's job is terminated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-102 | Shell integration on Windows (US-6.3). **PowerShell:** pwsh and Windows PowerShell 5.1, locally and on remote hosts with pwsh, get TRC's own `trc.ps1`. It emits OSC 133 A to D with the exit status, and OSC 7, by wrapping the user's `prompt` and PSReadLine's Enter handler. It loads with `-NoExit -Command`, dot-sourced from the script folder. Windows PowerShell's default execution policy, Restricted, refuses script files, so S15 checks passing the script inline instead, which execution policy does not cover (**Owner, 2026-11-28: confirmed**). **cmd** gets nothing, as its prompt can't report an exit status, and command navigation says why. **WSL** gets the bash, zsh and fish injection through `wsl.exe` with the script folder passed by `WSLENV` path translation, if S15 confirms it; otherwise it gets nothing and says why. **S15, 2026-12-14:** the script loads inline with `-NoExit -EncodedCommand` and marks the same under Restricted, AllSigned, RemoteSigned and Unrestricted; WSL gets nothing in 0.8.0, as no distribution was there to verify on, and command navigation says why. **Amended 2026-12-15:** pwsh 7.5 and earlier leave PSReadLine out while a screen reader runs, and pwsh 7 ran without it under Restricted on CI's runners, so the script also marks a command's start as PowerShell looks up the line's commands, and at the next prompt should something replace that hook. Under AllSigned, pwsh 7 itself asks before loading each Microsoft-signed module file, PSReadLine's first, as in any terminal; the marks are the same once it is answered (S15).                                                     |
| P-103 | **Owner, 2026-11-28: confirmed.** Uninstalling the app leaves `~\.trc` and a running local daemon, as removing the app on macOS leaves its LaunchAgent; Remove daemon (US-3.3) deletes them. Logout, reboot and the NFR-11 cycles that would end the owner's own Windows session run in a Windows 11 test VM in Hyper-V, set up in S15; turning Hyper-V on takes the owner's administrator approval once. Without the VM, they are manual checks on this PC. **Owner, 2026-12-14: no VM for 0.8.0.** Sign-out, restart and the NFR-11 cycles that would end the owner's session stay manual checks on this PC, open in `E6-nfr.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P-104 | Contrast themes with Match System (A11Y-07.3, ST-79): the terminal takes its palette from the CSS system colors the theme sets, background, text, selection, links and dim text, and nothing else; ANSI black is the background, bright black the dim text, blue and cyan the link color, every other ANSI color the text color, and the minimum contrast ratio still applies. The text surface opts out of forced colors (`forced-color-adjust: none`), or Chromium paints its transparent text over the canvas.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P-105 | **Owner, 2026-11-28: declined; P-35 stands.** Proposed in review: on Windows, the connection-host and scale echo checks (NFR-02, NFR-05) would compare their p99 with the round trip's own p99, sampled over the same connection just before, instead of its median; macOS would keep P-35's median. The owner kept the median on every platform, so the two Windows misses stay open for 0.7.0 (E6-nfr.md). Windows OpenSSH's round trip has a long tail of its own: plain `ssh.exe` to a test host echoed at 1.5 ms p50 and 15 to 22 ms p99, so the median counts that tail as the app's (E6-nfr.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P-106 | **Owner, 2026-11-28: confirmed.** On Windows, a link whose target is a `file:` URL naming a host other than localhost is refused, as Windows opens it as a UNC path over SMB and offers that host the user's credentials (SEC-06.2); local `file:` links and every other scheme keep the confirmation. macOS keeps opening `file:` links with a host, which `ls --hyperlink` names the computer itself with.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P-107 | **Owner, 2026-12-14.** For 0.8.0, §6's stop before the release is waived: once the gate and the reviews have no critical or high finding, this session runs `pnpm release minor` itself. The redistributable ConPTY stands (P-99). Docker Desktop, `pnpm test:ax:win` and test launches that register auto-start entries are announced in the chat and then run; nothing signs the owner out, restarts the computer or starts a screen reader.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P-108 | The bridge starts the core through `trcd.exe core --detach`, which starts the core and exits, so the core's parent is a process that has ended: Task Manager's End process tree and `taskkill /T` follow parent IDs, whatever the job, and would otherwise end the core, every holder and every shell with the app (S15).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-109 | `trcd.exe` is a Windows-subsystem program, so no console window opens when the Run value starts the core at sign-in or when the core starts a holder; the app's bootstrap and ssh's helpers still get the pipes they are started with. Its `--version` and usage text go to inherited handles only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P-110 | This computer's bootstrap on Windows is `trcd.exe bootstrap`, the bundled binary itself, as Windows has no `/bin/sh`: the app sends `TRC_NONCE` and `TRC_ROOT` as for `bootstrap.sh` and then speaks the same lines. UPLOAD stages and verifies the binary, copies `conpty.dll` and `OpenConsole.exe` from beside the bundled one, each checked against its pinned SHA-256, and holds `install.lock`; RUN runs the bridge in the same process; REMOVE removes the Run value, ends the install's processes and deletes what it wrote (US-3.3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P-111 | A Windows core reports `windowsRun` (a new `ServiceManager`; older apps show it as unknown) while the Run value is on, else `detached`, and `sessionsEndAtLogout: false`: closing the app's connection ends no session; sign-out does, and the core started at the next sign-in restores them (US-6.2.3). The app warns, once per connection, when the Run value is off, naming Settings, Apps, Startup.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P-112 | Windows profiles: the default is PowerShell 7 when installed, else Windows PowerShell 5.1, then Windows PowerShell, Command Prompt (`%ComSpec%`) and each WSL distribution from `HKCU\…\Lxss`, the default first, as `wsl.exe -d <name> --cd ~`; the distributions tools run for themselves (`docker-desktop*`, `rancher-desktop*`) are left out, as Windows Terminal does. Each shell starts in the environment `CreateEnvironmentBlock` gives the user, plus TECH_STACK §8's variables. **Amended after the 0.8.0 review:** the shells are looked for in that environment too (`ProgramFiles`, `PATH`), not the core's own, which the bridge trims, so a pwsh installed outside Program Files is the default however the core started.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P-113 | File paths as links (US-1.12.3, deferred to E4 and not done then): This computer's terminals detect absolute paths, from a drive on Windows and from `/` on macOS, as `file:` links through the same confirmation, which offers no origin to trust for them; a remote host's terminal detects none, as its paths name nothing this computer could open. **Amended after the 0.8.0 review:** opening a `file:` link hands the file to the OS, which runs a program, a script, a shortcut or an installer (ShellExecute on Windows, `open` on macOS), so a file link opens only what its path resolves to, trailing separators, dots and spaces dropped and links followed, when that is a plain folder or a file of a listed document type; anything else is shown in its folder, and a link Windows cannot name or an alternate data stream does nothing (`file-links.ts`, `LinkService`). A blocklist of runnable types, the first fix, missed both interpreters such as `.py` and a trailing `/`, which the second review round ran. The third round found a link on the way to a share (`\\server\share`), which following would reach over SMB: on Windows the links are read one by one, only a target from a drive or relative to the link is followed, and any other (a share, a device or NT path) makes the link do nothing before anything follows it. A drive the user mapped to a share is reached as the path is read, and links on it do nothing too. HTML, SVG and XML, which a browser opens with their scripts, are shown in their folder, as are a folder with an extension on macOS (a bundle) and a Windows folder named for a shell object (`x.{CLSID}`). |
| P-114 | Windows tests. `pnpm rust:check` fetches the pinned ConPTY and stages it in `TRC_TEST_CONPTY`, so `tests/windows.rs` drives the daemon on the pseudoconsole the app ships (without it, Windows' own). ST-86's "D-62 dropped" is reversed: the musl clippy run stays, as `trcd`'s Unix tests need Docker. The ConPTY corpus samples are recorded by hand (`capture_conpty_samples`). `pnpm test:daemon`'s Ubuntu image adds pwsh 7.6.10, pinned by SHA-256, and its shell-integration test requires it there (US-6.3.1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P-115 | **To confirm (changes what NFR-09 measures).** NFR-09's overhead per session on Windows counts private memory (the largest holder's and its `OpenConsole.exe`'s, plus the core's growth per session), and records the working set beside it: a working set, like RSS, counts the system DLL pages every Windows process maps and shares, 8.2 to 8.8 MiB per process from the raw bytes of the probe in `E6-nfr.md`, so it would charge each session for pages it shares with every other. The idle core is held to 30 MB by its working set, as RSS elsewhere. By working set, a session costs 22.6 MiB, over the PRD's 10 MB; by private memory, 5.4 MiB (`E6-nfr.md`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P-116 | `trcd.exe` carries a Windows version resource, with "TRC daemon" as its description, which `crates/trcd/build.rs` writes in the linker's `.res` format, so no resource compiler or new dependency is needed. Settings' and Task Manager's startup apps name a program by its description, and the warning about a turned-off entry names it so (US-6.2.1). The resource is checked on the built binary; how Settings shows the entry was not seen, as no test looks at the screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P-117 | `trc.ps1` reports a failed command's status as `$LASTEXITCODE` when the command changed it, as a program it ran did, or when no new error record other than a program's own came with it; otherwise 1. A cmdlet that fails after a program did reports 1, not the program's code again, and a program that fails after a cmdlet's recorded error reports its own code. What PowerShell keeps does not show a program that exits with the code the last one did after a cmdlet's error in the same command, nor a cmdlet whose error was set to Ignore, nor which came last in a command that also ran a failing program; those report 1, the stale code and the program's code (US-6.3, US-5.2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 3. Design

### 3.1 Windows OpenSSH (US-6.1.2, US-1.1 to US-1.5, P-89 to P-91)

- `runtime.ts` takes ssh, ssh-keygen and ssh-add from `%SystemRoot%\System32\OpenSSH` on Windows, with
  `windowsHide`, and keeps `/usr/bin` elsewhere. The helpers are `[trcd.exe, 'askpass']` and
  `[trcd.exe, 'known-hosts']`, quoted for ssh's own argument splitting as S9 finds it.
- US-1.3's refused-key checks read Windows' agent errors (no agent, service disabled, empty agent). The host picker
  walks `%USERPROFILE%\.ssh\config` and its `Include`s, with Windows paths and `~` forms.
- The bootstrap is unchanged: it runs on the host. Uploads stay binary-safe through ssh's stdin.
- The unit tests that fake ssh with an sh script (D-64) get a Windows double. The live paths run against the test
  hosts (P-96).

### 3.2 Windows conventions (US-6.1.3, A11Y-04.6, A11Y-05, A11Y-11, P-86, P-92, P-93)

- `menu.ts` builds the macOS menus or P-92's Windows menus from the same commands. On Windows the menus show the
  Control+Shift chords and register no accelerator a terminal key needs (keymap rule 7).
- `keymap.ts` gains per-OS defaults. The rule checker gains Windows' reserved keys, and rebinding refuses them with
  the reason (rule 5).
- The key encoder sends AltGr characters as text, and Alt+letter as Meta in the terminal. Copy paths (selection,
  review mode, last command output) use one `platformLineBreak`.
- Settings' Keyboard section gains "Ctrl+C copies when text is selected" (P-86), off by default.

### 3.3 The Accessible Text Surface on Windows (US-6.1.1, A11Y-01 to A11Y-04, A11Y-06, A11Y-07, A11Y-09, R1, R2)

- **S9 maps the ATS through UI Automation**, as S2 did through NSAccessibility: the terminal's control type and
  name; TextPattern selection in the live terminal and review mode, up to A11Y-04.7's cap; the caret range and its
  bounding rectangle, which Magnifier follows; `RangeFromPoint` under the pointer, which read aloud's Ctrl+Alt+click
  uses; and text-changed events for Narrator.
- What S9 finds missing is fixed in ST-79, with `uia-probe` assertions so it stays fixed.
- **Display preferences** (A11Y-07, A11Y-08): contrast themes through forced colors (TECH_STACK §4.4), dark mode,
  animation effects mapped to reduced motion, and Windows' text size; S9 checks what Chromium passes through.
- **Input** (A11Y-09): IME candidates appear at the terminal cursor, and Voice Typing and Voice Access dictation
  insert into the focused terminal.

### 3.4 Packages, CI and the release (SEC-04, P-87)

- `electron-builder.yml`'s `win` section builds `nsis` (per user, `allowElevation: false`) and `zip` for x64 and
  arm64. The daemon resources are the Linux and macOS daemons from `macos-15`'s job (D-54, D-61) plus that
  architecture's `trcd.exe`; 0.8.0 adds `conpty.dll` and `OpenConsole.exe` beside it.
- `pnpm verify:artifact` runs on each Windows runner. It checks the fuses, the asar integrity, the daemon manifest's
  SHA-256 values, that no listener opens (including after `--remote-debugging-port`), and that the installer
  installs and uninstalls without elevation.
- `release.yml` gains Windows package and smoke jobs. `publish` attaches `TRC-<version>-win-<arch>-setup.exe` and
  `TRC-<version>-win-<arch>.zip`. `ci.yml`'s Windows job stops skipping the release commit and runs on
  `windows-11-arm` too. Both runners install Zig 0.17 and minisign, verified as on macOS, for libghostty-vt.

### 3.5 `trcd` on Windows (0.8.0, US-6.2, P-99 to P-101)

- **Platform modules** behind `cfg(unix)` and `cfg(windows)`:
    - `socket` and `peer` become pipes and token SIDs;
    - `private_dir` and the integrity check (SEC-04.4) become owner and DACL checks, refusing a root or binary any
      other non-administrator account can write;
    - `holder::pty` becomes ConPTY;
    - process start, stop and liveness use handles and job objects instead of signals and PIDs;
    - `launchd` gets a Windows sibling for P-100's auto-start;
    - `run_dir` uses the pipe namespace.
- **Everything above the platform layer is shared and keeps its tests:** the protocol, the registry, persistence,
  restore, history and shell integration.
- **ConPTY output** goes through the same libghostty-vt emulator. R8's repaints (`cls`, progress bars, PSReadLine
  redraws) are measured against the announcer's logical-line diffing in S15, and fixed in the holder or the
  announcer.

## 4. Stories

### Part 1: 0.7.0, the Windows app reaches every remote host

**ST-74 Plan and decisions**

- **This plan.** The doc-ID check reads it.
- **PRD v0.20:** §7.1 names x64 and arm64 for Windows; §7.3's Windows read aloud adds Magnifier's read aloud;
  A11Y-04.2 and A11Y-06 name it; A11Y-04.6 gets P-86's strict default.
- **TECH_STACK v1.11:**
    - §4.5's installer and architectures, replacing D-63;
    - `uia-probe` and the `windows` crate (§9.1.1, §13);
    - the TypeScript test-host tools;
    - the Windows CI rows of §9.8;
    - S9 re-scoped and S15 in §11;
    - the decisions as D-65 onward.
- **Done when** the doc-ID check passes and `docs(plan): ...` is committed.

**ST-75 Spike S9: Windows OpenSSH, the ATS through UI Automation, Windows display settings** (R1, R2, US-6.1)

- **Windows ssh:**
    - how it starts `KnownHostsCommand` and `SSH_ASKPASS` with `SSH_ASKPASS_REQUIRE=force` and no console;
    - quoting with spaces and non-ASCII names in the helper's path;
    - console windows;
    - `ssh -G` for `NUL` and `/dev/null`;
    - the agent's errors with the service disabled, stopped and empty;
    - ProxyCommand and ProxyJump.
- **The ATS through UI Automation** (§3.3), with Accessibility Insights and a first `uia-probe`, plus Narrator on
  the live terminal.
- **Display settings and input:** contrast themes, text size and animation effects; the native menu bar with
  Alt+letter in the terminal; AltGr on a German and a Brazilian layout; the IME's position.
- **Test hosts:** the compose file on Docker Desktop, the systemd containers included.
- **Output:** findings in `docs/spikes/S9.md`; §3 revised if they ask for it.

**ST-76 Test tooling on Windows** (P-96, P-97, P-98)

- `tools/test-hosts/*.ts` replace `up.sh`, `down.sh`, `rust-tests.sh` and `fetch-old-daemon.sh` on both OSes.
- D-27's unseen launches on Windows.
- `tools/uia-probe` and `pnpm test:ax:win`.
- The integration, e2e, NFR and soak projects pass on Windows, or skip by name where a scenario is POSIX-only.

**ST-77 Windows OpenSSH** (US-6.1.2, US-1.1 to US-1.5, US-1.14, P-89 to P-91)

- §3.1: the absolute paths, the version check, `trcd.exe`'s helper subcommands and its Windows build, `NUL`, the
  agent's messages and hidden console windows.
- The connection suites against the test hosts from Windows, ProxyJump included.

**ST-78 Windows conventions** (US-6.1.3, US-1.12, A11Y-04.6, A11Y-05, A11Y-11, P-86, P-92, P-93)

- §3.2: the menus, the Windows keymap and its table in keymap.md, strict copy and paste with the opt-in setting,
  CRLF copies, AltGr, and Alt+letter in the terminal.
- Windows' own context-menu keys (Shift+F10, the Menu key).

**ST-79 The ATS on Windows** (US-6.1.1, A11Y-01 to A11Y-04, A11Y-06 to A11Y-09, R1, R2)

- S9's fixes, test-first with `uia-probe`.
- Magnifier's caret tracking and read aloud from the pointer and of the selection.
- Contrast themes, text size and animation effects.
- The IME and dictation.

**ST-80 Windows platform fixes** (SEC-02, SEC-05, SEC-08, US-5.3, P-85, P-94, P-95)

- P-94's DACL and indexing flag, P-95's rename retry and `~\`.
- OS notifications through the AppUserModelID.
- `openExternal` and the links' confirmation on Windows.
- Where This computer would be, the sidebar says local sessions arrive in a later release.

**ST-81 Windows packages and release** (SEC-04, P-87)

- §3.4: the NSIS installer and zip for x64 and arm64.
- `trcd.exe` per architecture.
- `verify:artifact` on both Windows runners.
- The CI and release jobs.
- A release dry run (`pnpm release minor --dry-run`).

**ST-82 Docs for 0.7.0**

- USER_GUIDE:
    - installing on Windows, and SmartScreen's warning for an unsigned build;
    - Windows OpenSSH and its agent;
    - the Windows keymap, copy and paste;
    - Magnifier's read aloud.
- keymap.md, README and CLAUDE.md.
- `E6-windows-bringup.md`'s items marked done or moved to Part 2.

**ST-83 0.7.0 verification** (NFR-02, NFR-03, NFR-04, NFR-06, NFR-07, NFR-11)

- From Windows against `trc-ubuntu`:
    - NFR-02's latency;
    - NFR-03's interrupt under a flood;
    - NFR-04 with Narrator on;
    - NFR-06's startup;
    - NFR-07's detection and reconnect;
    - the app quit and crash soaks.
- `E6-manual-at.md` and `E6-security.md` written for both releases.
- Results in `docs/verification/E6-nfr.md`.

**ST-84 Release gate, reviews and v0.7.0** (PRD §9 for US-6.1)

- The full suites on macOS and Windows, then `code-reviewer` and `technical-auditor` over every commit after v0.6.1,
  in rounds until no critical or high finding remains (P-64).
- The owner's confirmation (§6), then `pnpm release minor` to 0.7.0.

Review round 1 (2026-11-26), over `v0.6.1..6231541`, with what became of each finding:

| Review            | Found (C/H/M/L) | Fixed                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Not changed, and why                                                                                                                                                                                                                                                                                                   |
| ----------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| code-reviewer     | 0/1/6/7         | H1 Ctrl+Shift+C and V under the kitty protocol, M4 the Ctrl+C setting's letter, M5 the AltGr check (`3384789`); M1 the launch-time ACL rewrite, M2 shared folders, M3 the silent failure (now logged), M6 existing files not indexed, L2, L3, L5 (`2507fa3`); L4 `windowsHide` and System32 paths, L7 the `windows-sys` pin (`f5c2e28`), L1 F10 (`f5c2e28` and the docs commit); L6 the display scale (`874141e`)                                                   | M3's one-time notice: the log line covers the default folders, which inherit the profile's own ACL anyway                                                                                                                                                                                                              |
| technical-auditor | 0/2/8/6         | H1 never-run checks as Met: `test:ax:win`, the local installer check and the release dry run then ran, and the docs say what ran where; H2 Magnifier: a review-mode case and the caret through UI Automation (`874141e`), and the guide says what was checked; M3 UNC links (`fb87f7f`, P-106), M4 Windows wording (`b381bb7`), M5 F10, M6 Alt+access keys in pass 6, M7 Magnifier's modifier, M8 (with the reviewer's M2), M9 the README, L11 to L16 (docs commit) | M10 copy and paste keys end to end: no clipboard seam, so a test would write the owner's clipboard; the encoder's tests and pass 4 cover them. L13 the agent states: turning the agent service off needs an administrator; the classifier's unit tests cover the messages. M9's macOS hosts from Windows wait for P-96 |

Review round 2 (2026-11-26), over `6231541..527ccbb`, with what became of each finding:

| Review            | Found (C/H/M/L) | Fixed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Not changed, and why |
| ----------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| code-reviewer     | 0/1/2/6         | H1 the network-share spellings without a host (`e77ef61`); M2 an interrupted privacy pass, L4 links and `\?\` paths, L5 the log write, L6 the ACE's flags and mask, L9 the cleanup error (`776aed2`); M3 German AltGr punctuation, L8 the VoiceOver-only strings (`20feeb3`); L7 the remaining `windowsHide` gaps and a doc comment (`b514a48`)                                                                                                                                                                                                                                                                     | —                    |
| technical-auditor | 0/2/3/5         | H1 the arm64 CI and installer failures: the libghostty-vt target (`379c78c`), the uninstaller's wait (`3d0c8a6`), and the docs record the runs on the final tree; H2 as the reviewer's H1; M3 P-92's F10 corrected, P-86, P-94 and P-95 amended, an F10 step in pass 6; M4 E6-security names the commit each suite ran on, and e2e and integration ran again on the final tree; M5 P-105 worded as a proposal and the `ssh.exe` baseline's method recorded; L6 as the reviewer's L7; L7 the Docker Desktop and engine versions; L8 the Magnifier mechanism and pass 9; L9 E6-nfr's provenance; L10 the status table | —                    |

### Part 2: 0.8.0, local Windows sessions and command-aware PowerShell

**ST-85 Spike S15: ConPTY holders, job objects, auto-start and PowerShell** (R4, R5, R8 on Windows)

- **Holders and job objects:**
    - a ConPTY holder outliving its core and the app, started from a job that allows breakaway and from one that
      forbids it;
    - the Run value against a Task Scheduler logon task;
    - pipe peer checks against another account.
- **Output and shells:**
    - R8's repaints with the announcer;
    - `trc.ps1` in pwsh 7 and Windows PowerShell 5.1 under each execution policy;
    - WSL with `WSLENV`.
- **The test VM:** Hyper-V, for logout and reboot (P-103).
- **Output:** findings in `docs/spikes/S15.md`; §3.5 and P-99 to P-102 revised if they ask for it.

**ST-86 `trcd` on Windows** (US-6.2.5, SEC-01, SEC-02, SEC-04.4, NFR-08, NFR-09, NFR-10)

- §3.5's platform modules and P-99.
- `trcd` tests on `windows-2025` and `windows-11-arm`.
- D-62's clippy-for-musl run kept, as the Unix tests need Docker (P-114).

**ST-87 Windows service mode** (US-6.2.1, US-6.2.3, US-2.5, R4, R5, P-100)

- Auto-start, breakaway and the fallback.
- Upgrade without session loss.
- Restore at login.
- Remove daemon on Windows (US-3.3).

**ST-88 This computer on Windows** (US-6.2.2, US-6.2.4, US-4.2, P-101)

- Install, the bridge, the profiles and their detection, the environment, Stop and its grace period.
- File-path links for Windows paths (US-1.12.3).

**ST-89 ConPTY output and announcements** (R8, A11Y-02, A11Y-12)

- S15's findings fixed, with captured ConPTY streams in the golden corpus.

**ST-90 Command-aware PowerShell and WSL** (US-6.3, US-6.2.6, US-5.1 to US-5.3, P-102)

- `trc.ps1`, locally and on remote hosts with pwsh.
- WSL's injection.
- PowerShell with PSReadLine among the verified programs.
- pwsh added to the Ubuntu test image.

**ST-91 Docs for 0.8.0**

- USER_GUIDE: local Windows sessions, profiles, auto-start and its switch, PowerShell integration and its execution
  policy.
- README and CLAUDE.md.

**ST-92 0.8.0 verification** (NFR-01, NFR-05, NFR-06, NFR-08, NFR-09, NFR-10, NFR-11)

- On This computer on Windows:
    - NFR-01's local latency;
    - NFR-05's scale;
    - NFR-06's local listing;
    - NFR-08's durability;
    - NFR-09's footprint per ConPTY holder (with OpenConsole's share).
- The NFR-11 soaks of daemon kill and upgrade, and app quit and crash, on Windows; logout and reboot in the VM.
- Results in `E6-nfr.md`.

**ST-93 Release gate, reviews and v0.8.0** (PRD §9 done for E6, apart from P-88's manual passes)

- The full suites on both OSes, then the reviews over every commit after v0.7.0, as in ST-84.
- The owner's confirmation (§6), then `pnpm release minor` to 0.8.0.

Review rounds for 0.8.0 (2026-12-14 and 15), over the commits after v0.7.0 and then each round's fixes, with what
became of each critical and high finding; the release waited until a round had none (P-107):

| Round | Review            | Found (C/H/M/L) | Critical and high findings, and what became of them                                                                                                                                                    |
| ----- | ----------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | code-reviewer     | 1/0/3/5         | C1 the core adopted a holder's pipe without checking the account serving it (`37ba1e1`)                                                                                                                |
| 1     | technical-auditor | 0/0/5/9         | —                                                                                                                                                                                                      |
| 2     | code-reviewer     | 0/1/1/4         | H1 a runnable file link with a trailing `/` still opened (`40e7638`, documents and folders only)                                                                                                       |
| 2     | technical-auditor | 0/2/4/5         | H1 the install test on CI's elevated runners (`4336040`); H2 macOS links that name a host, now read as this computer's path (P-106)                                                                    |
| 3     | code-reviewer     | 0/1/1/4         | H1 a link or junction leading to a share (`db02dcf`)                                                                                                                                                   |
| 3     | technical-auditor | 0/1/3/6         | H1 a test path CI's 8.3 temporary folder broke (`db02dcf`)                                                                                                                                             |
| 4     | code-reviewer     | 0/0/1/3         | — (M1 NT paths, `3c047a7`, which a recheck passed)                                                                                                                                                     |
| 4     | technical-auditor | 0/1/0/4         | H1 CI's Windows Rust step never seen green: it was red on elevated runners (`52be0b7`), CI's 8.3 temporary folder (`a219163`) and pwsh 7 (`32dc99e`, `80229c2`), then green in run 49503553743         |
| 5     | code-reviewer     | 0/1/0/3         | H1, unverified: two early failures of the PowerShell test, traced to another reviewer rewriting `trc.ps1` while it built; 30 stress rounds passed, and an empty script now fails the build (`6951f94`) |
| 5     | technical-auditor | 0/1/2/1         | H1 the policy test hung at pwsh 7's own question under AllSigned (`80229c2`, `b6ab264`)                                                                                                                |
| 6     | code-reviewer     | 0/0/0/3         | — (L1 and L2 `6951f94`)                                                                                                                                                                                |
| 6     | technical-auditor | 0/0/1/2         | — (M1 the macOS arm64 job, which GitHub had no runner for, passed when run again; L2 `50bd82f`)                                                                                                        |

## 5. Traceability

| PRD item                  | Stories               | PRD item               | Stories                    |
| ------------------------- | --------------------- | ---------------------- | -------------------------- |
| US-6.1                    | ST-75, ST-77 to ST-80 | A11Y-01 to A11Y-04     | ST-75, ST-78, ST-79        |
| US-6.2                    | ST-85 to ST-89        | A11Y-05, A11Y-11       | ST-78                      |
| US-6.3                    | ST-85, ST-90          | A11Y-06 to A11Y-09     | ST-75, ST-79               |
| US-1.1 to US-1.5, US-1.14 | ST-77                 | A11Y-02, A11Y-12 (R8)  | ST-85, ST-89               |
| US-1.12, US-5.3           | ST-78, ST-80          | SEC-01, SEC-02         | ST-80, ST-86               |
| US-2.5, US-3.3, US-4.2    | ST-87, ST-88          | SEC-04, SEC-05, SEC-07 | ST-80, ST-81, ST-86, ST-87 |
| R1, R2 (Windows)          | ST-75, ST-79          | NFR-01 to NFR-11       | ST-83, ST-92               |
| R4, R5, R8 (Windows)      | ST-85, ST-87, ST-89   | SEC-06, SEC-08         | ST-80, ST-84, ST-93        |

## 6. How it runs

This session implements every story; sub-agents are used only for research, exploration and the reviewers at the
end of each part. Every decision is made here and recorded as a P-xx, marked **to confirm** when it changes the PRD or
an earlier decision.

There are two stops, after ST-84's and ST-93's gates and reviews, right before each release. At each, every decision
since the last stop is listed for the owner, those that change the PRD or a previous decision first.

The owner is warned before anything that takes focus (`pnpm test:ax:win`, `test:ax:mac`), speaks (Narrator for
NFR-04), needs Docker Desktop running, or would touch their Windows session (logout, reboot), which runs in the VM
instead (P-103).

## 7. Status

| Story | Status                                                                                  | Commit                                               |
| ----- | --------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| ST-74 | Done                                                                                    | 5d4dfd1                                              |
| ST-75 | Done, manual passes pending (P-88)                                                      | 47ba320, 874141e, 6231541                            |
| ST-76 | Done                                                                                    | e1f262a, e763804, 0625166, 874141e                   |
| ST-77 | Done                                                                                    | 47ba320                                              |
| ST-78 | Done, manual passes pending (P-88)                                                      | 14765f5                                              |
| ST-79 | Done, manual passes pending (P-88)                                                      | 8bf0e69, 874141e, 3384789                            |
| ST-80 | Done                                                                                    | 19d565e, 14765f5                                     |
| ST-81 | Done                                                                                    | f18a947, 3d0c8a6, 379c78c                            |
| ST-82 | Done                                                                                    | 6231541, 527ccbb                                     |
| ST-83 | Done, manual passes pending (P-88)                                                      | a8e0098, 527ccbb, d2bc34b                            |
| ST-84 | Done                                                                                    | 0c6ac80 (v0.7.0)                                     |
| ST-85 | Done; S15's unrun checks are manual (E6-nfr.md)                                         | 96d8477                                              |
| ST-86 | Done; a second account's pipe check is manual                                           | 7c7dd4d, ffd7cb3, 37ba1e1, fbf4379, b0168c1          |
| ST-87 | Done, sign-out and restart checks manual (P-103)                                        | 7c7dd4d, a889cf9, a219163                            |
| ST-88 | Done; WSL and pwsh 7 on Windows not run (manual)                                        | 9488567, 37ba1e1, cedc075, 40e7638, db02dcf, 3c047a7 |
| ST-89 | Done                                                                                    | cd4c064                                              |
| ST-90 | Done; no WSL integration (P-102); pwsh 7 on Windows runs on CI only                     | 7c7dd4d, ffd7cb3, a889cf9, 4336040, 32dc99e          |
| ST-91 | Done                                                                                    | 15f6397                                              |
| ST-92 | Done; NFR-09 per session to confirm (P-115); NFR-10, sign-out and restart soaks not run | c4ef43f, 30e3ca9                                     |
| ST-93 | Done; released as v0.8.0                                                                | 0e52547                                              |

Part 1's Done rows cover what the automated checks verify; by the owner's decisions, these parts were not done for
0.7.0:

- The manual accessibility passes 1 to 12 in `E6-manual-at.md` were not run: P-88 lets the automated checks gate the
  alpha, and the passes run before 1.0.0. They check what ST-75 (Narrator, AltGr layouts and the IME in S9), ST-78
  (the keys, menus and copy rules by ear) and ST-79 (Magnifier, text size, the IME and dictation) left to people, and
  ST-83 wrote them; those rows say so.
- NFR-04 with Narrator on (P-97) was not measured; the owner moved it to the same passes (2026-11-28).
- NFR-05's two echo checks at scale miss P-35's budget on Windows and stay open, as the owner kept the median
  baseline (P-105 declined, 2026-11-28; `E6-nfr.md`).

The owner found these defects in 0.8.0 on 2026-12-18, and the install, Alt+F4 and Ctrl+W ones in the 0.8.1 release
candidate on 2026-12-21; 0.8.1 fixes each one that does not say it stays open or was kept:

- PowerShell sessions on This computer showed no folder before their name (P-48): the session list read only
  `/`-rooted folders, and Windows reports `C:\…`. The list now reads drive and share folders, with or without a
  `\\?\` prefix, keeps their backslashes and compares their names one character at a time without regard to case,
  as Windows does; `trcd` reports a share's folder as `\\server\share\…`.
- NVDA's mouse tracking read nothing over the app's own content, the session list and the terminal included
  (A11Y-06.5); the owner sees the same in VS Code, and electron/electron#56093 names JAWS' mouse echo too, which no
  one has checked here. Since Electron 30 a BrowserWindow's default content view, an empty view, lies over the page,
  and MSAA hit tests, which start at the top-level window, stop on it as a nameless pane (electron/electron#42945).
  UI Automation's hit tests reach the page past it, as Narrator, Magnifier and `uia-probe at` showed, so no check
  saw the defect. The app now hides that view on Windows (`pointer-hit-test.ts`), until Electron fixes it:
  `uia-probe msaa-at` makes NVDA's calls, and from the top-level window they then reach the page's controls, where
  they stopped at the empty pane before. `test:ax:win` gains checks of a terminal line and a session through them,
  which passed on the owner's computer, and an e2e test checks that the view is hidden. The owner checks NVDA itself
  on the release candidate; no one has checked JAWS. `uia-probe` now takes physical pixels at any display scale,
  checked only at 100%. On Linux, electron/electron#53460's author found AT-SPI2 hit tests
  stopping on the same view, so E7 needs the fix there too; whether macOS accessibility hit tests (Speak items under
  the pointer, Hover Text) stop on it is unchecked, as `ax-probe` makes no hit test yet.
- Failed PowerShell commands ended with status 0, and no failure was announced (US-5.3), whenever a lookup handler
  other than TRC's ran as the prompt was looked up, as its statements set `$?` before the prompt read it. Under a
  screen reader PowerShell starts without PSReadLine (Windows PowerShell 5.1 printed so on the owner's computer, and
  pwsh 7.5 and earlier do too), and TRC hooks the lookups at the first prompt, so a handler set after that replaced
  TRC's hook; with PSReadLine TRC hooked no lookups at all, so any handler did. Each prompt now hooks the lookups
  again around whatever replaced or cleared the hook, with PSReadLine or without, and a handler that hands lookups
  back to TRC's finds it doing nothing then. A line that replaces the hook and fails still ends with 0, as the hook
  comes back at the next prompt. The tests missed the defect: CI loads PSReadLine at startup, so their handler was set
  before TRC hooked the lookups. Two tests now set it after, with PSReadLine and without. A local e2e failure that
  looked like the same defect came from a bundled `trcd.exe` built before `32dc99e`; the local e2e tests now refuse
  a daemon older than any file it is built from, which `pnpm build:daemon` stamps with its build's time. One of the
  two tests then failed on the owner's computer with NVDA running, as it removed PSReadLine where it never loaded;
  both now remove it only where it loaded.
- Review round 1 found that after a host restart the core looked at a session's last folder before restoring it
  there, and on Windows looking at a folder on a share connects to its server. The folder comes from the shell's
  OSC 7, which terminal output can also send, so output alone could make the daemon connect to any server (SEC-06),
  as in 0.8.0 already. Round 2 found that Windows reaches a share through spellings no list can close, such as
  `\\.\GLOBALROOT\Device\Mup\…`, so on Windows a restore now looks only at a folder on a drive letter; any
  other starts the shell in the home folder, unseen, with a line that says why (US-3.1.7). Round 3 found two more
  ways: a symbolic link on a drive letter that leads to a share, which Windows follows, and a restart, which started
  the shell in the reported folder unchecked. Both now go through `reported_folder.rs`: a folder counts only when it
  is on a drive letter and every link on its path, followed one at a time and never past 63, leads to one too
  (US-1.10.3). A drive letter mapped to a share still reaches the server the user mapped it to. Round 4 found three
  more: in a `\\?\` path Windows follows a link before the `..` after it, Duplicate and a new session in the open
  session's folder sent the reported folder unchecked, and a refused restart went on reporting the share. A `\\?\`
  path with a `.` or `..` part is now refused unseen, the app marks a folder a session reported (`cwdReported`) so
  it is checked as a restart's is, and a refused restart reports the home folder; a line says when a folder could
  not be checked, and Windows tests restart and create sessions in a share an OSC 7 named (US-1.10.5). Round 5 found
  that the core checked those folders on its event loop, where a slow drive would hold up every session, and that a
  session started before 0.8.1 still restarted in its folder unchecked, as its holder, which outlives the upgrade, is
  0.8.0's. Each session's holder now checks the folder, in its own process, before a create, a restore or a restart
  starts the shell there; holder protocol 5 marks such holders, and the core checks an older holder's folder on a
  thread of its own and refuses that restart when the folder leads off the drive letters, which the app explains. A
  folder mounted from a volume, which its path cannot place, gives the line that it could not be checked. Round 6
  found that a session kept as it ended, with no shell started to check its folder, then restarted in it unchecked,
  and that a running older holder could be told a forged folder while it stopped for a restart the core had checked.
  A restart now checks a folder no shell started in yet, the core restarts an older holder only once its processes
  ended, and its check, on a thread of its own, gives up after 5 seconds as unchecked. Round 7 found that the
  shell's last output reaches the core up to 2 seconds after it ended, which could still name another folder: the
  core now answers such a restart no sooner than 3 seconds after it, and refuses it when the folder changed meanwhile.
  A saved record's folder, or a holderless restart's, is checked by the new holder too, as a 0.8.0 holder may have
  started there unchecked.
- Review round 2 found that the user guide's Windows uninstall commands, added for 0.8.0, scrolled sideways in a code
  block the keyboard could not reach, which failed axe in `shell.spec.ts` (A11Y-10.4). Code blocks now wrap, and,
  as round 3 found the page still scrolled sideways at 320 CSS px, so do long paths in the text; `shell.spec.ts`
  checks the guide at that width (A11Y-07, WCAG 1.4.10).
- The owner asked for every platform accessibility interface to become must-have scope: PRD v0.21 adds A11Y-13, which
  binds from E7, names each OS's interfaces in §7.3, and adds A11Y-09.6 and R11. Its audit found these gaps, all open:
  no probe reads the MSAA or IAccessible2 caret, the selection through IAccessible2, or anything in review mode
  through MSAA; the terminal surface takes no pointer events while a program has mouse reporting on, so pointer
  reading likely fails there (A11Y-06.5, unchecked); and `ats-input.ts` appends an input method's or dictation's
  replacement text and sends one DEL for a delete of any length (A11Y-09.6). F2 already renamed a session on every
  platform (US-1.10.10); US-7.3.1 makes it rebindable.
- Magnifier sometimes stops following keyboard focus until the owner switches windows with Alt+Tab and back. One
  trigger is Magnifier's read aloud in the terminal, after which Magnifier follows the reading position instead, but
  not every time. Open and not investigated, by the owner's decision; it may be Magnifier's own behavior. Pass 9 of
  `E6-manual-at.md` checks it.
- The owner's install of the 0.8.1 release candidate could not reach This computer: "Access is denied (os error
  5)" on `versions\<sha256>`. The bootstrap's last step renames its staging folder to that name, and since an update
  the owner's Windows 11 (build 26300) refuses to rename any folder whose protected DACL grants the user alone, as
  D-68 made the TRC home, while it renames files, and folders that also let SYSTEM in; CI's Windows runners still
  allow it. Private folders now grant the user and SYSTEM, which is Windows itself, and a folder 0.8.0 made private
  is made private again at the next install or launch, so an existing TRC home mends itself (D-68, SEC-05.1).
  CI's runners rename such a folder under either ACL, so there the test of the DACL's accounts guards the fix, and
  the rename test only on an affected build. 0.8.0's `trcd` refuses a folder that lets SYSTEM in, so going back to
  0.8.0 on Windows cannot reach This computer, where on build 26300 0.8.0 could not install anyway.
- Alt+F4 did not close the window while the terminal had focus: the terminal sent it to the program as
  `ESC[1;3S` and cancelled the key, so Windows never saw it. Off macOS the terminal now leaves Alt+F4 to the
  window, as keymap rule 4 reserves it; Send next key still sends it to the program. Review round 4 found the
  terminal held Alt+Space, the window menu, the same way; it leaves to the window too.
- The owner found that Ctrl+W does not close a session on Windows, as Command+W does on macOS. That is P-65: Ctrl+W
  is the shell's delete-word and vim's window key, so Close session is Ctrl+Shift+W, as closing a tab is in Windows
  Terminal. The owner kept it, for Linux too, and the user guide now says so beside Command+W.

Review rounds for 0.8.1 (2026-12-18), over the commits after v0.8.0 and then each round's fixes. By the owner's rule,
a reviewer's rounds end once a round of theirs has no critical or high finding, and every finding of every round is
fixed:

| Round | Review            | Found (C/H/M/L) | Critical and high findings, and what became of them                                                                                                                                             |
| ----- | ----------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | code-reviewer     | 0/0/3/5         | — (all eight fixed; its rounds end)                                                                                                                                                             |
| 1     | technical-auditor | 0/1/3/6         | H1 the pointer fix had only the probe's evidence: `test:ax:win` then passed with both MSAA checks, and the owner checks NVDA on the release candidate                                           |
| 2     | technical-auditor | 0/2/1/6         | H1 output could still reach a share at restore through spellings such as `\\.\GLOBALROOT\…` (`ebe9eb9`, drive letters only); H2 the user guide's code block failed axe, since 0.8.0 (`5e2ece6`) |
| 3     | technical-auditor | 0/0/3/3         | — (all six fixed; its rounds end: a link to a share and a restart reached a share, and the guide scrolled sideways at 320 px)                                                                   |
| 4     | code-reviewer     | 0/0/4/4         | — (all eight fixed; its rounds end: a `\\?\` path with `..` after a link, Duplicate, Restart's untested wiring, Alt+Space)                                                                      |
| 4     | technical-auditor | 0/0/1/6         | — (all seven fixed; its rounds end: Duplicate, and wording)                                                                                                                                     |
| 5     | code-reviewer     | 0/1/1/2         | H1 a session started before 0.8.1 restarted in a share its output named, unchecked: holder protocol 5, and the core refuses such a restart                                                      |
| 6     | code-reviewer     | 0/1/1/3         | H1 a session kept as it ended restarted in a share another session's output named, unchecked: the restart checks it                                                                             |
| 7     | code-reviewer     | 0/0/1/4         | — (all five fixed; its rounds end: the folder an older holder reported as its shell ended)                                                                                                      |

0.8.1 shipped as v0.8.1 (`a680505`) on 2026-12-22, from `7f472d2` after CI passed on it. The release run's first
attempt failed one Windows arm64 check: a Windows test's setup could not copy the freshly built `trcd.exe` (os error
32, the file in use), which no run had shown before, and re-running the failed jobs passed and published. `pnpm
release` lost track of its run, as the owner's clock ran an hour fast and the tool matches its run by creation time
within 10 s of the local clock; the run released all the same, followed with `gh run watch`.
