# Epic 7 implementation plan: Linux desktop

| Field  | Value                                                                                                                                           |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Status | Design decisions confirmed by the owner on 2026-12-21; sequencing left to the session                                                           |
| Owner  | Renato Oliveira                                                                                                                                 |
| Scope  | PRD §9.7 (US-7.1 to US-7.3) plus every global requirement for what E7 delivers, A11Y-13 on every desktop included, in one release, 0.9.0 (P-85) |
| Inputs | [PRD.md](../PRD.md) v0.22, [TECH_STACK.md](../TECH_STACK.md) v1.14, the E1 to E6 plans, v0.8.1                                                  |

## 1. Context

E6 shipped as v0.7.0, v0.8.0 and v0.8.1. E7 makes the Linux app a supported desktop app, with This computer, and adds
US-7.3 and A11Y-13 on every desktop.

What exists:

- `trcd` runs on Linux hosts from E1, with systemd and detached modes (D-44), and both musl daemons ship in every
  package;
- the app builds on Linux, and its unit tests run on Ubuntu in CI;
- the ssh path, the bootstrap script, the peer check and the install plan already work on Linux;
- a committed Linux PNG icon set.

What is missing:

- **This computer.** The app offers it on macOS and Windows only. The local transport drops the variables that lead to
  the user's systemd instance, nothing registers the daemon, and local shells would get no `DISPLAY`,
  `WAYLAND_DISPLAY`, D-Bus address or `SSH_AUTH_SOCK`.
- **Linux conventions.** The keymap has macOS's and Windows' rules only, so Linux gets Alt+F1 and Alt+F2, which GNOME
  and KDE both take. Nothing writes the PRIMARY selection or handles a middle click.
- **Assistive technology on Linux.** Chromium decides once, at startup, whether to join the accessibility bus, and
  Electron raises no event when a screen reader starts. AT-SPI2 hit tests are reported to stop on Electron's empty
  content view. GNOME's High Contrast does not reach `prefers-contrast` in Electron 45.
- **Packaging.** No Linux target. electron-builder's defaults would build a snap, and an AppImage that turns the
  Chromium sandbox off.
- **Tests.** No AT-SPI2 probe, no local-session suite on Linux, no Linux package check, no Linux arm64 runner.
- **Gaps E6 left on macOS and Windows**, which A11Y-13 now binds (E6 plan §7).

E1's working agreement (E1 plan §3) and its autonomy rule (P-20) apply. This computer is the owner's desktop: tests
run in scratch roots, kill processes only under them, never log the owner out, and never change desktop settings
without restoring them.

## 2. Decisions

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P-118 | **Owner, 2026-12-21.** Linux packages for x64 and arm64: an AppImage, a deb and an rpm, plus a Gentoo ebuild. Unsigned until E8 (SEC-04.1). Installing a deb, an rpm or the ebuild needs root, so SEC-07.1 gets an exception for the desktop app's own packages; the app, the daemon and everything they install still never need it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P-119 | **Owner, 2026-12-21.** The Linux app registers its local daemon with the service manager it detects, systemd or OpenRC, to start at login. Without either, the daemon runs detached and the app says that nothing starts it at login. Amends D-44, P-23 and P-39 for This computer only, as P-61 did for macOS; remote Linux hosts keep them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P-120 | **Owner, 2026-12-21.** Supported desktops: GNOME on Wayland (Ubuntu LTS current and previous, Fedora current), GNOME on X11 on Ubuntu 24.04 only, since later GNOME releases dropped that session, KDE Plasma on Wayland, and systems without systemd. Amends PRD §7.1 and §7.3.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P-121 | **Owner, 2026-12-21.** For 0.9.0 only, the session may push to `origin/main` and run the release workflow. No force pushes. The rule that the session never pushes applies again after the release.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P-122 | **Owner, 2026-12-21.** The session continues through every story to the published release, with no stop before it. `technical-auditor` and `code-reviewer` run on the final code until neither has a critical or high finding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P-123 | As P-88 ruled for 0.7.0 and 0.8.0, automated checks gate 0.9.0 and the scripted manual passes run before 1.0.0. The verification files say which cells no one has checked by hand.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P-124 | The packaged Linux app never runs without Chromium's sandbox. AppImage launchers add `--no-sandbox` where the system blocks user namespaces, so the app checks for that switch at startup, says so on the terminal and in a small window with a link to the deb and rpm, and exits. The window is a static page of its own, scripts off, because Orca cannot read the native dialogs Chromium opens.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P-125 | What an AppImage's launcher adds to the environment (`PATH`, `LD_LIBRARY_PATH`, `XDG_DATA_DIRS`, `GSETTINGS_SCHEMA_DIR`, `APPDIR`, `APPIMAGE` and the like) is removed before the app starts ssh, the bootstrap or any other program.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P-126 | Linux gets its own keymap platform. It follows Windows' keymap (D-67), P-65 and P-86, except that accessibility help is Ctrl+Shift+F1 and review mode Ctrl+Shift+F2. GNOME and KDE both take Alt+F1 and Alt+F2, and KDE takes Ctrl+F1 to Ctrl+F4. The keymap refuses the keys GNOME and KDE reserve.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P-127 | The app joins the accessibility bus at every start by setting `ACCESSIBILITY_ENABLED=1` for itself before Chromium starts, and removes it from every child process. Chromium still builds its tree only once an assistive technology asks. As Electron raises no event for that on Linux, the app polls `app.accessibilitySupportEnabled`. S10 confirms it with Orca.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P-128 | Registration writes one file per install root and nothing else: `~/.config/systemd/user/trcd-login-<hash8>.service`, enabled for `graphical-session.target` (P-147), or `~/.config/rc/init.d/trcd-login-<hash8>`, added to the user's `default` runlevel. A bridge that comes over ssh to a root with a registered service starts that service where P-147 allows. Its name differs from D-44's transient `trcd-<hash8>.service`, as systemd takes no two units of one name. A new file says that it is not turned on until the manager turned it on, so a bridge stopped in between tries again, while a service the user turned off stays off. Remove daemon unregisters and deletes the file.                                                                                                                                                                                                                                                                                                                                                                     |
| P-129 | A local session gets the desktop's variables from the app, not from the daemon's environment: a fixed list (display, session bus, runtime and data folders, XDG session, input methods, ssh agent, locale) that the app sends when it connects to This computer. The core keeps them in memory only, never logs or stores them, and applies them to sessions it starts afterwards. A core that started at login restores sessions when the first client connects, so restored shells have them too. Known limit (**owner, 2026-12-22: accepted**): where another computer connects over ssh before the app here does, the shells it brings back have none until they are started again, as waiting for the app would keep that computer from its sessions.                                                                                                                                                                                                                                                                                                           |
| P-130 | Selecting text in the terminal or in review mode writes the PRIMARY selection with the text a copy would give. A middle click pastes PRIMARY through the same path as a paste, its multi-line confirmation included. While a program has mouse reporting on, the middle click goes to the program, and Shift+middle click pastes. Shift+Insert pastes the clipboard, as on Windows (P-86).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-131 | GNOME and KDE display preferences Chromium does not report (High Contrast, Large Text) are read from the desktop, live, by the means S10 finds. The app's own settings always override them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-132 | Test environments: this computer for KDE on Wayland, OpenRC and x64; a container with systemd, a headless GNOME session and Orca for GNOME; GitHub's `ubuntu-24.04` and `ubuntu-24.04-arm` runners for the packages, Ubuntu's sandbox restriction and arm64.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-133 | The app's Linux identity is `dev.trc.desktop`: desktop entry, Wayland app ID and notifications; its icon is `trc-desktop`. The command and package are `trc-desktop`, the ebuild `app-misc/trc-desktop-bin`. The packages name the maintainer by the owner's GitHub noreply address, not a personal one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P-134 | The ebuild lives in `packaging/gentoo`. The release fills in the version, writes the Manifest and attaches the whole as a small Portage repository, `TRC-<version>-gentoo.tar.gz`. It installs the released deb's files for amd64 and arm64.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-135 | A11Y-13 on macOS and Windows is developed here and checked in GitHub Actions as far as a runner allows. What needs a real desktop there stays listed as unchecked until the owner runs it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-136 | **Owner, 2026-12-22: confirmed.** On Linux the app draws its own title strip: a Menu button that holds every menu, the app's name, and the desktop's window buttons laid over its end. There is no menu bar. Chromium counts text bounds from the page's corner where AT-SPI2 clients expect the window's, so below a menu bar or a client-side title bar the magnifier and Orca's pointer reading are off by its height (S10). F10 opens the menu outside the terminal; a lone Alt does nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P-137 | **Owner, 2026-12-22: confirmed.** On Linux, while the terminal has focus, the cursor's row is the text surface's own text and the other rows stay blocks. GNOME Magnifier follows the caret only in the focused element. With every row inline Orca itself reads all output after Return, beside the announcer and whatever the user muted (S10).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P-138 | The connection host, not the main process, runs the programs that report the Linux desktop's settings. A child of the main process inherits Chromium's open files and sockets, the debugging port of a test build among them (SEC-01.3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| P-139 | Read-only text fields, review mode first, are editable to Chromium and read-only to assistive technology, and refuse every edit. Electron 45's Chromium 156 ignores the arrow keys in a field with `readonly`, on every platform: without a mouse or a screen reader's own commands, review mode could not be read in any release up to 0.8.1. Chromium 157 fixes it (`ReadOnlyTextControlSelection`, crbug.com/40801366); drop this once Electron has it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-140 | What an input method, dictation or an on-screen keyboard does to terminal text that touches the cursor reaches the process as Backspaces and Deletes, then the new text; a change elsewhere is refused aloud, as no key makes it in every program. A composition that changes existing text after the cursor is refused too. Text the user selected elsewhere is left alone when they type, as in every terminal.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P-141 | F2 joins the key map as `session.rename`, a command the Sessions list alone reads, whatever key it has: a program in the terminal keeps its F2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-142 | The + button opens a menu, New session in the default shell first, then each shell the host offers when it has more than one; the host's actions and the command palette list the same. The app asks each host for its shells when it connects.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P-143 | A default shell is kept per host by its profile ID, with its name to show while the host is not connected. If the host no longer has it, the session starts in the host's own default shell and the app says so.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| P-144 | The accessibility suites of each desktop use `trc-ubuntu` while the test hosts are up, and This computer's own shell otherwise. `.github/workflows/accessibility.yml` runs them so on Linux x64 and arm64, macOS and Windows for every push. There a missing prerequisite fails the job instead of skipping the suite, and since D-85 the release publishes only after it passed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P-145 | The app packages install to `/opt/Terminal Remote Control` with the command `trc-desktop`, and depend on OpenSSH. Their install and removal scripts are TRC's own. electron-builder's install script makes Chromium's helper set-user-ID root where user namespaces are off (SEC-07.1). Its removal script would also run when an rpm is upgraded, after the new version's install, and take away its command and AppArmor profile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P-146 | On Windows, NVDA's and JAWS' mouse tracking read nothing in review mode, as Chromium's IAccessible2 finds no text under the pointer inside a text field. The app lays the row under the pointer over the field as text of the page's own while no button is down (A11Y-13.4). To be removed once Chromium answers for text fields.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P-147 | **Owner, 2026-12-22: confirmed.** The systemd unit starts with `graphical-session.target`, which GNOME and KDE Plasma reach, not with every login. Any ssh login reaches `default.target`, and without lingering systemd ends the core and its sessions about 10 s after that login ends, which US-2.4.3 forbids. A bridge that comes over ssh therefore uses the registered unit only where it runs the core already or D-44 picks systemd, and otherwise starts the core detached. OpenRC's service leaves sessions running, so there it always uses it. A new registration that fails leaves no file, so the next connection tries again. What logging out ends follows from where the core runs: inside the user's systemd instance, as a unit or below the desktop, it ends with that instance unless lingering is on. Known limits: a detached core that adopted sessions of a stopped unit reports its own place, not theirs; and an app older than 0.9 that removes the daemon from another computer leaves the service, which the guide says how to remove. |
| P-148 | A macOS host in the Linux app (US-4.5, US-7.1.1) is checked on GitHub, as macOS runs only on Macs: `.github/workflows/mac-host.yml`, run by hand, takes an Intel runner with a GUI login as the host, and runs the single-host end-to-end specs in the Linux app from an Ubuntu VM on it. All 24 passed on 2026-12-22 on macOS 15.8.3 (run 51136952220). The packages carry the macOS daemon from the release alone, which `verify:artifact` checks there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| P-149 | **Owner, 2026-12-23.** From 0.10.0 Gentoo users add an overlay once, `renatorroliveira/terminal-remote-control-overlay` (`eselect repository add`), and get new versions with their system's updates. The ebuild's source stays in `packaging/gentoo`; after a release is public, `release.yml`'s `overlay` job writes the overlay from it with `tools/release/gentoo.ts`, keeping the newest two versions, and pushes with a deploy key only that job can read. The release no longer attaches `TRC-<version>-gentoo.tar.gz`. Amends P-134.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P-150 | **Owner, 2026-12-23.** From 0.10.0 the Linux packages are called `terminal-remote-control` (deb, rpm, AppImage file, and the ebuild `gui-terms/terminal-remote-control`), and their command, program, icon and AppArmor profile `terminal-remote-control-desktop`. The deb and rpm replace `trc-desktop`, and the ebuild blocks `app-misc/trc-desktop-bin`, which its users remove first, as Portage removes no package that was asked for by name. The desktop entry stays `dev.trc.desktop`, so pinned launchers keep working, and the deb's and rpm's folder `/opt/Terminal Remote Control`, `trcd` and `~/.trc` stay too; the ebuild's folder becomes `/opt/terminal-remote-control`. Amends P-133 and P-145.                                                                                                                                                                                                                                                                                                                                                    |

**Workarounds and their upstream issues (A11Y-13.4).** The code of each says when to drop it, and [known-issues](../known-issues/README.md)
has a file on each, with the upstream state and an example. No report was found for those marked "none"; the owner decides
whether to file one.

| Workaround                                                                                                                              | Upstream                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Hit tests stop on Electron's empty content view](../known-issues/electron/empty-content-view-stops-hit-tests.md)                       | electron/electron#42945; electron/electron#56093 fixes it, unmerged                                      |
| [Read-only fields ignore the arrow keys](../known-issues/chromium/read-only-fields-ignore-arrow-keys.md) (P-139)                        | crbug.com/40801366, fixed; waits for an Electron with Chromium 157 or later                              |
| [Text bounds counted from the page's corner](../known-issues/chromium/linux-text-bounds-from-page-corner.md) (P-136)                    | None                                                                                                     |
| [The caret outside the focused element](../known-issues/gnome-magnifier/ignores-caret-outside-focused-element.md) (P-137)               | None                                                                                                     |
| [The magnifier's events need an accessibility tree](../known-issues/chromium/linux-tree-not-built-for-listeners.md) (P-127, S10)        | None                                                                                                     |
| [IAccessible2 finds no text inside text fields](../known-issues/chromium/windows-no-text-under-pointer-in-fields.md) (P-146)            | crbug.com/352528961, open                                                                                |
| [An app started before the screen reader never joins the bus](../known-issues/chromium/linux-accessibility-bus-checked-once.md) (P-127) | None                                                                                                     |
| [No event says that a screen reader started](../known-issues/electron/linux-no-accessibility-change-event.md) (P-127)                   | None                                                                                                     |
| [Native dialogs are missing from the bus](../known-issues/chromium/linux-native-dialogs-not-accessible.md) (P-124)                      | None                                                                                                     |
| [Reduced Motion and contrast don't reach the page](../known-issues/chromium/linux-display-settings-not-followed.md) (P-131)             | Chromium 161 reads the portal (tracked in crbug.com/537480522); electron/electron#55917, fixed in 45.5.0 |

## 3. Design

### 3.1 Service registration (P-119, P-128)

`crates/trcd` gains a Linux service module beside `launchd.rs` and `autostart.rs`. The local bootstrap passes a flag
that only This computer sends. The order of detection is:

1. **systemd**, when `systemctl --user` answers. The unit is the transient unit's equal: `Restart=on-failure`,
   `RestartSec=1`, `RestartPreventExitStatus=75 78`, `KillMode=process`. Holders keep their own scopes.
2. **OpenRC**, when the user's OpenRC session runs, which its state file `$XDG_RUNTIME_DIR/openrc/softlevel` shows;
   `rc-status --user` answers without one. The script runs the core under `supervise-daemon`. Tried with OpenRC 0.63.1:
   it restarts a killed core within 2.5 s, and stopping the service leaves the holders running, as they call `setsid`.
   It also restarts a core that refused to start, whatever its exit status, so the script allows 10 restarts in two
   minutes; the next connection starts the service again.
3. **Detached** otherwise.

The files are written atomically and rewritten only when their text changes, and an upgrade repoints them at the new
binary. A registration that fails falls back to detached and is reported.

`ServiceManager` in the protocol gains `openrc`. What This computer says about logout comes from the mode: under
systemd without lingering, logging out ends sessions (US-7.2.3), and they come back at the next login. Under OpenRC the
answer depends on elogind's `KillUserProcesses`.

### 3.2 Desktop variables (P-129)

The hello of a This computer connection carries the variables. The core validates the names against its own list, so a
client cannot set anything else, and places them below the profile's and the session's overrides.

### 3.3 Accessibility on Linux (P-127, P-130, P-131)

S10 found two defects in how Chromium's AT-SPI2 bridge serves the Accessible Text Surface. Text bounds count from the
page's corner, so the page starts at the window's corner (P-136). Caret events come from the row that holds the caret, so
the cursor's row is the surface's own text (P-137). GNOME Magnifier listens for events without asking for the tree, so
the app turns the tree on while the magnifier is on; after 0.10.1 always, as other tools only listen too (D-82). The empty content view is hidden on Linux as on Windows. `tools/atspi-probe`, a Rust CLI like `uia-probe`, makes the calls Orca and GNOME Magnifier make: focus, text,
caret offset and character extents, selection and hit tests, on the terminal, review mode and the session list.

### 3.4 Packages, CI and release (P-118, P-124, P-134)

- electron-builder builds the AppImage with its static runtime, which needs no libfuse2, and the deb and rpm, whose
  install script adds the AppArmor profile on Ubuntu 24.04 and later.
- `pnpm verify:artifact` gains a Linux path: fuses, no test seam, the daemon manifest, notices, a launch with no
  listening sockets, and for the AppImage the refusal of P-124.
- CI builds and checks the packages on both architectures. The release does the same and publishes them with the ebuild
  and the checksums.

## 4. Stories

**ST-94 Plan and requirements** (every E7 requirement)

- This plan; PRD v0.22 and TECH_STACK v1.14 with the owner's decisions; the ID check covers this plan.

**Done when** the doc-ID check passes and the commit is made.

**ST-95 Spike S10: Linux assistive technology and desktop behavior** (R1, R2, R3, R11, P-127, P-131)

- With a real Orca: an app started before and after it, on Wayland and X11; what Orca reads in the terminal.
- AT-SPI2 focus, text, caret extents, selection and hit tests on the terminal.
- PRIMARY and middle click; High Contrast, Large Text and Reduce Animation; unseen test windows on Wayland.

**Done when** `docs/spikes/S10.md` has the results and §3 is revised where they ask for it.

**ST-96 Development and tests on Linux** (D-27, D-59, D-61)

- `pnpm install` fetches Electron; the test-host tools work with a plain Docker engine, GNU tar and no arm64 emulation.
- Unseen test windows; the README's Linux prerequisites; cargo-nextest pinned in CI.

**ST-97 Linux keymap and conventions** (US-7.1.3, US-7.1.4, A11Y-03.1, A11Y-05, A11Y-10.1, P-126)

- The third keymap platform, its reserved keys, `docs/design/keymap.md`, the menus, help and settings texts.

**ST-98 Assistive technology on Linux** (US-7.1.1, A11Y-01, A11Y-06, A11Y-10.2, A11Y-13, P-127)

- Joining the bus, noticing a screen reader, pointer reading, and the Orca quick start.

**ST-99 PRIMARY selection** (US-7.1.2, A11Y-04.2, P-130)

**ST-100 Display preferences** (A11Y-07.3, A11Y-08, P-131)

**ST-101 Service registration** (US-7.2.1, US-7.2.2, US-2.5, R4, R5, P-119, P-128)

- systemd, OpenRC and detached; upgrade, crash and removal without losing a session.

**ST-102 Desktop variables in local sessions** (US-7.2.2, SEC-08, P-125, P-129)

**ST-103 This computer on Linux** (US-7.2, US-4.2 to US-4.4)

- The app's side: offering it, its service states, the reduced guarantee, and logout told truthfully.

**ST-104 Quicker renaming, shell choice and Settings** (US-7.3, on every desktop)

**ST-105 Accessibility interfaces on every desktop** (A11Y-06.5, A11Y-09.6, A11Y-13, P-135)

- Pointer reading while a program has mouse reporting on.
- An input method's replacements and deletes reach the process as the matching edit, or are refused aloud.
- Probes: hit tests in `ax-probe`; the MSAA and IAccessible2 caret, selection and review mode in `uia-probe`.

**ST-106 Packages** (US-7.1.1, SEC-04, SEC-07.1, P-118, P-124, P-133, P-134)

**ST-107 CI and release** (P-118, P-132)

**ST-108 Linux suites** (PRD §11.1, §11.2, NFR-11, P-132)

- `pnpm test:ax:linux`, the local-session e2e and integration suites on Linux, the GNOME and systemd container.

**ST-109 User guide and README** (A11Y-10.4)

- Installing, updating and removing the app on each distribution; This computer on Linux; the Orca quick start.

**ST-110 Verification** (every global requirement for what E7 delivers)

- `E7-manual-at.md`, `E7-nfr.md` and `E7-security.md`.

**ST-111 Release gate, reviews and v0.9.0** (P-121, P-122)

- `pnpm check`, integration, e2e and accessibility suites; review rounds until no critical or high finding; the release.

## 5. Traceability

| PRD item                 | Stories                 | PRD item                       | Stories                      |
| ------------------------ | ----------------------- | ------------------------------ | ---------------------------- |
| US-7.1                   | ST-95 to ST-100, ST-106 | A11Y-05, A11Y-10               | ST-97, ST-98                 |
| US-7.2                   | ST-101 to ST-103        | A11Y-06, A11Y-09, A11Y-13      | ST-95, ST-98, ST-105, ST-108 |
| US-7.3                   | ST-104                  | A11Y-07, A11Y-08               | ST-100                       |
| US-2.5, US-4.2 to US-4.4 | ST-101, ST-103          | SEC-01, SEC-02, SEC-04, SEC-07 | ST-101, ST-106, ST-110       |
| A11Y-01 to A11Y-04       | ST-95, ST-98, ST-99     | SEC-05, SEC-08                 | ST-102, ST-110               |
| R1, R2, R3, R11 (Linux)  | ST-95, ST-98            | NFR-01 to NFR-11               | ST-108, ST-110               |
| R4, R5 (Linux desktop)   | ST-101, ST-108          |                                |                              |

## 6. How it runs

The session implements the stories in order; sub-agents research, explore and review. Each decision made on the way is
added to §2, marked **to confirm** when it changes the PRD or an earlier decision, and listed for the owner with the
release.

## 7. Status

| Story  | Status                                                                                   | Commit                                       |
| ------ | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| ST-94  | Done                                                                                     | 597435a                                      |
| ST-95  | Done                                                                                     | c1567cb                                      |
| ST-96  | Done                                                                                     | 21e82b5, a412c95, 6625da3, dd65c67           |
| ST-97  | Done                                                                                     | e66349d                                      |
| ST-98  | Done; its checks are `pnpm test:ax:linux` and `pnpm test:ax:gnome`                       | 7af8c00, bfb2928, 1228d9c, 9713e01           |
| ST-99  | Done                                                                                     | 19d5ca8                                      |
| ST-100 | Done; checked by `pnpm test:ax:gnome`                                                    | 9d0d16b                                      |
| ST-101 | Done                                                                                     | 128512c, 1c4c209, ccef0cc, e8dc082           |
| ST-102 | Done; the AppImage part is checked with the real package in ST-106                       | a0bf3ba                                      |
| ST-103 | Done; its end-to-end tests come with ST-108                                              | 128512c                                      |
| ST-104 | Done                                                                                     | 2152be9                                      |
| ST-105 | Done; the Windows and macOS checks run in `accessibility.yml`                            | c1a4eb3, 97f2500, b4c8c1d, 79d9f1a           |
| ST-106 | Done; Ubuntu's restriction and arm64 are checked in CI                                   | 4ee72b3, cc45a96                             |
| ST-107 | Done                                                                                     | 3af22e0                                      |
| ST-108 | Done                                                                                     | bf239d7, e5fac37                             |
| ST-109 | Done                                                                                     | e448da2                                      |
| ST-110 | Done; `E7-nfr.md`, `E7-security.md` and `E7-manual-at.md`, whose passes run before 1.0.0 | cc45a96, fedb8ec, and the commit of this row |
| ST-111 | Reviews done; released as v0.9.0 by `release.yml`                                        | see the rounds below                         |

Review rounds for 0.9.0 (2026-12-21 and 22), over the commits after v0.8.1 and then each round's fixes, with what became
of each critical and high finding; the release waited until none was left (P-122). One code-reviewer took the app and
another the daemon, the packages and CI:

| Round | Review      | Found (C/H/M/L) | Critical and high findings, and what became of them                                                                                                                                                                  |
| ----- | ----------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | app         | 2/1/1/2         | C1 typing after selecting text beside the cursor erased it, C2 composed text was lost, H3 Paste from the Menu button pasted nothing (`6214bd2`)                                                                      |
| 1     | daemon      | 1/1/3/3         | C1 an ssh login could run the core inside systemd without lingering, where a disconnect ends sessions; H2 a failed registration was never tried again (`ccef0cc`)                                                    |
| 1     | audit       | 0/7/7/11        | H1 to H7 PRIMARY from a command's output, what logging out does without systemd, the guide's High Contrast claim, a set-user-ID file in the deb and rpm, and three untested parts (`cc45a96`, `ccef0cc`, `6214bd2`)  |
| 2     | app         | 1/0/2/1         | A composed text was lost while the view was scrolled up (`7ec7b15`)                                                                                                                                                  |
| 2     | daemon      | 0/0/3/4         | —                                                                                                                                                                                                                    |
| 2     | audit       | 0/0/3/5         | —                                                                                                                                                                                                                    |
| 3     | app         | 0/1/1/0         | E an assistive technology's correction away from the cursor was appended as new text (`8df5f93`)                                                                                                                     |
| 3     | daemon      | 0/0/1/3         | —                                                                                                                                                                                                                    |
| 4     | app         | 0/1/2/0         | G a composition that erases text, such as dictation's "delete that", was ignored without a word (`7744a46`)                                                                                                          |
| 5     | app         | 1/0/0/2         | J a composition given up on an empty row was sent (`5e17fc9`)                                                                                                                                                        |
| 6     | app         | 0/0/1/2         | —                                                                                                                                                                                                                    |
| 7     | app, daemon | 0/0/1/4         | —                                                                                                                                                                                                                    |
| 7     | audit       | 0/1/6/6         | H1 the Linux app was never run against a macOS host (P-148); it now passes all 24 single-host end-to-end tests on one (run 51136952220 at `64af7a5`), which also found the installer's slow copy on Macs (`58cc148`) |
| 8     | daemon      | 0/0/0/0         | — (over the installer's fix for Macs, `58cc148`, which that run led to)                                                                                                                                              |
| 8     | audit       | 0/0/2/4         | — (the two medium ones, P-129's limit and four workarounds with no upstream report, are for the owner)                                                                                                               |

The owner found these defects in 0.9.0 on 2026-12-22, and 0.9.1 fixes them (A11Y-04.1, A11Y-04.3):

- Text selected from or to a blank row was not read as selected on macOS, Windows or Linux: Speak Selection and Narrator
  read from the top of the screen instead. An end of the selection lay in the row's empty text node, since 0.9.0's change
  for GNOME Magnifier (`1228d9c`). In earlier releases too, a drag could not start on a blank row, and a command's output
  that ended on one was not read (`066b758`).
- After Select All assistive technology was told that the empty rows below the prompt were selected too, and on macOS and
  Windows got a U+FFFC for each. Found by the first run of the new test there; 0.9.0 does the same.

Four review rounds took the first fix to no critical or high finding, and two more did for the second. Shift+click,
which does not extend a selection from where the user clicked (A11Y-04.1), was found on the way; 0.9.0 does the same,
and it stays open for the owner.

0.9.1 shipped as v0.9.1 (`d7b860e`) on 2026-12-22, from `0a0c76e` after CI and the accessibility suites passed on it on
macOS, Windows and Linux. The release run's first attempt was refused a Mac runner and lost its arm64 packages job to a
stalled Fedora download; restarting those jobs published it. The end-to-end specs that need the test hosts last ran
before the second fix, as Docker could not start a container that day.

0.10.0 renames the Linux packages and moves the ebuild to an overlay (P-149, P-150). Installing 0.9.1 and then the new
package was tried in containers on 2026-12-23: the deb on Ubuntu 24.04 and the rpm on Fedora 45 and openSUSE Leap 16
replace `trc-desktop` and leave nothing of it, and on Gentoo the new ebuild installs once the old one is removed. One
code review and one audit found nothing critical or high; the one medium finding, `pnpm release` calling a release failed
when only the overlay's job had, is fixed. The 68 end-to-end tests passed on the test hosts, with 0.9.1's second fix in,
which had not run there before.

0.10.0 shipped as v0.10.0 (`3728898`) on 2026-12-23, and its `overlay` job made the overlay's first package. The guide's
commands then installed it from there in a clean Gentoo container. Two Windows jobs failed on the release's first
attempt and passed on the second: the x64 app showed no window within 30 s, cause unknown, and a test pressed Escape
before the notification list had moved focus to Close, which it now waits for.

0.10.1 fixes what a review of the whole product before E8 found on 2026-12-23: the defects that lose data, run commands
or block the app, and the accessibility defects of high severity. The owner chose that scope, one release for all of it,
and an exception to the 14-day rule for libghostty-vt 1.1.0 (D-78). Nothing on the way to 1.0.0 is part of it.

- **Sessions and data:** output no longer ends a session (`c1b2064`); apps stay with a session through its restore
  (`4839b03`); sessions have the user's own umask (`92a5bf6`); a cleared scrollback stays cleared (`9f7e9ec`); a damaged
  state file keeps what it held (`ca7be9e`).
- **Connections:** a moved install location counts at once (`47063d9`); any SSH config connects (`b802a5e`); one host key
  is asked about at a time, by its machine's name (`ac0b4eb`).
- **Terminal and accessibility:** pasted text stays text (`a1839f1`); the caret is right after wide characters
  (`75fbbdd`, D-79); the cursor's settings, review mode and terminal names work (`fb62d8d`), and so do contrast themes,
  the window title and the sidebar's width (`da8f4e3`); the accessibility suites listen for announcements (`e525e74`).

A session keeps the process it was started in, with its code, through an update and a Restart, so sessions from before
0.10.1 keep their umask, their way to clear the scrollback and the old engine, which some output can crash, until they
are closed. No holder protocol change marks this, as the core could not do these for an older holder.

Three code reviews and an audit of these commits on 2026-12-23 found nothing critical. The one high code finding, a
notice that said how many copied lines assistive technology sees and was wrong, is fixed (`bf7b168`), as are the ones the
changes themselves had caused or left (`86fbda7`, `58efced`). The audit's two high ones are the paragraph above and that
nothing had run on Windows or macOS yet, which CI and the accessibility suites did before the release. The
end-to-end suite then found an old defect: an app that quit at once forgot that it had shown its notice (`c91c697`).
A release run whose checks failed before anything was published found another: a session whose holder died while it
started could not be restarted until the core was (`bcd6729`). Medium findings that 0.10.0 has too stay open for the
owner.

0.10.1 shipped as v0.10.1 (`ea9a8d5`) on 2026-12-24, from `766654f` after CI and the accessibility suites passed on it on
macOS, Windows and Linux; the `overlay` job added it to the overlay. A Windows x64 job had failed there once and passed
when restarted: a test could not copy `trcd.exe` into its folder, as another process held a file. The cause is unproven, but
a folder left by an earlier process with the same ID would explain it, so each test now makes a new one.

0.10.2 shipped as v0.10.2 (`485591c`) on 2026-12-30, from `f28d380` after CI and the accessibility suites passed on it on
macOS, Windows and Linux. On Linux the app now reports the caret and focus to tools that only listen (`cbce886`, D-82), and
the release has E8's man pages and PDF (ST-114). Its run took seven attempts: once a browser test on Windows arm64 lost its
frame ("Frame was detached"), which passed on the next attempt and whose cause is unproven; five times,
that one included, no Apple silicon Mac was free; and once GitHub timed out on an upload while publishing, which the
re-run resumed from the draft.

A pass with JAWS by hand stays open: reports about web pages disagree on whether JAWS speaks `ariaNotify`, which the app
announces with, and none is about Electron.
