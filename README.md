<h1 align="center">
  <img src="apps/desktop/resources/icons/icon.svg" alt="" width="64" height="64" align="absmiddle">
  Terminal Remote Control
</h1>

<p align="center">
  <a href="https://github.com/renatorroliveira/terminal-remote-control/actions/workflows/ci.yml"><img src="https://github.com/renatorroliveira/terminal-remote-control/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/renatorroliveira/terminal-remote-control/releases/latest"><img src="https://img.shields.io/github/v/release/renatorroliveira/terminal-remote-control?sort=semver&label=release" alt="Latest release"></a>
</p>

An accessible desktop terminal manager whose sessions outlive the app, the network and the client computer. See the
[website](https://renatorroliveira.github.io/terminal-remote-control/) for downloads and the user guide.

> **Status: alpha.** Version 0.6 delivers Epics 1 to 5: a macOS app that runs terminal sessions on the Mac itself
> and on Linux and macOS hosts it adds over SSH, installing its daemon on each, with VoiceOver, Zoom, Voice Control
> and keyboard support. Sessions outlive the app, its crashes, network loss and daemon upgrades: the app reconnects
> by itself, restores every host at launch, and several Macs can share a session. Sessions come back after a reboot
> with their scrollback, the Mac's own sessions also survive a logout, and each daemon can be inspected, restarted,
> upgraded and removed from the app. In bash, zsh, fish and PowerShell, with no change to their files, the terminal
> knows each command: it moves between them, reads their output, and says when one fails or when something happens in
> another session, and Command-P reaches any session by name. Version 0.7 adds the Windows 11 app, which reaches the
> same hosts through Windows' OpenSSH with NVDA, JAWS, Narrator, Magnifier and Windows keys, and 0.8 its sessions on
> the Windows PC itself, in PowerShell, cmd and WSL (not yet tried on a real distribution), which outlive the app as a
> host's do. Version 0.9 adds the Linux app, for GNOME and KDE Plasma, with Orca and GNOME Magnifier, and sessions on
> the Linux computer itself that start at login under systemd or OpenRC. 0.x releases are
> experimental builds, ad-hoc-signed on macOS and unsigned on Windows and Linux; 1.0.0
> is the first official release. The [E1](docs/plans/epic-01-implementation-plan.md),
> [E2](docs/plans/epic-02-implementation-plan.md), [E3](docs/plans/epic-03-implementation-plan.md),
> [E4](docs/plans/epic-04-implementation-plan.md), [E5](docs/plans/epic-05-implementation-plan.md),
> [E6](docs/plans/epic-06-implementation-plan.md) and
> [E7 implementation plans](docs/plans/epic-07-implementation-plan.md) record how each epic was built.

## Why

Developers keep long-running work in terminals: builds, log tails, REPLs, remote shells. Today they choose
between desktop terminals, whose shells die when the app quits, and multiplexers such as tmux, which need setup on
every host and draw their UI as characters that screen readers read as noise. Neither works well with assistive
technology.

Terminal Remote Control combines persistent local and remote sessions, zero per-host setup and first-class support for
screen readers, magnifiers, voice control and keyboard-only use.

## Features

Planned for the first full release (P0), delivered in seven epics, then a general-availability release (E8):

- **Accessible first.** WCAG 2.2 AA, with native integration for VoiceOver, JAWS, NVDA, Narrator, Orca, screen
  magnifiers, Speak Selection and voice control. Terminal text is real, selectable text that the operating system
  can read, and the OS tracks focus and the text cursor. The default Midnight theme is high contrast (AAA), and the
  app embeds Atkinson Hyperlegible Next and Intel One Mono.
- **Sessions that never die.** A per-user daemon on each host owns the sessions. Quitting or crashing the app,
  losing the network or rebooting the client ends no session. After a host reboot, the daemon respawns each
  session's shell below its saved scrollback when the app next connects, without ever re-running commands.
- **Zero remote setup.** Any Linux or macOS host you reach with `ssh` and a key works. The app installs its daemon
  over SSH for your user: no sudo, no packages and no internet access on the host.
- **One place.** Every session, local and remote, in one sidebar grouped by host, with live state.
- **Secure by default.** No network listener anywhere, not even on loopback. SSH is the only door to a remote host,
  authentication is key-based only, and terminal output is treated as untrusted.

| Epic | Delivers                                                                         |
| ---- | -------------------------------------------------------------------------------- |
| E1   | Accessible macOS app running sessions on Linux hosts                             |
| E2   | Sessions that outlive the app and the network; shared sessions                   |
| E3   | Sessions that survive a host reboot; daemon management                           |
| E4   | Local sessions on the Mac, and macOS hosts                                       |
| E5   | Command-aware terminal: jump between commands, background events                 |
| E6   | Windows desktop app                                                              |
| E7   | Linux desktop app                                                                |
| E8   | GA release 1.0.0: downloads site, provenance, signed packages, automatic updates |

## How it works

```
Desktop app (Electron)                        Host
┌───────────────────────────────┐             ┌─────────────────────────────────┐
│ renderer: React UI, xterm.js, │             │ trcd bridge: one per connection │
│   accessible text surface     │   ssh exec  │ trcd core: one per user         │
│ connection host: one ssh      │ ──────────► │ trcd holder: one per session    │
│   process per host            │   channel   │   (PTY, shell, scrollback)      │
└───────────────────────────────┘             └─────────────────────────────────┘
```

- The **desktop app** is an Electron app built the way VS Code is. It renders sessions and relays input, and holds
  no session state that a daemon cannot recover.
- The **daemon**, `trcd`, is a small static Rust binary: one per user per host, the same binary locally and
  remotely. It owns the PTYs, supervises processes and keeps scrollback.
- The app reaches remote daemons through the system OpenSSH client, honoring your SSH config and agent. One exec
  channel per host carries every session, so it works even when SSH forwarding is disabled.

## Get started

1. Download the dmg for your Mac (Apple silicon or Intel) from the
   [latest release](https://github.com/renatorroliveira/terminal-remote-control/releases/latest) and drag the app to
   Applications. 0.x releases are alpha, experimental builds, ad-hoc signed until 1.0.0, so the first launch needs
   Open Anyway in System Settings, Privacy & Security. On Windows 11 (x64 or arm64), from 0.7, run the
   `-setup.exe` instead: it installs for you alone, without administrator rights; the user guide's
   [On Windows](website/content/guide/install.md#on-windows) covers SmartScreen's warning and the OpenSSH agent, and
   [On Linux](website/content/guide/install.md#on-linux) the Linux packages.
2. Make sure `ssh <host>` works in Terminal with a key in your SSH agent and no password.
3. Open the app, type the host in the New host field (an SSH alias or `user@host:port`), choose Add host, then its
   Connect button.
4. Choose the + next to the host to start a session.

The app keeps its settings in `~/.trc` (`config.json`, `hosts.json` and the session cache `sessions.json`); set
`TRC_HOME` to use another folder. On
each host, it installs its daemon under `~/.trc` for your user. The [user guide](website/content/guide/_index.md) covers everything
the app does today.

## Documentation

- [User guide](website/content/guide/_index.md): installing, adding hosts, sessions, the terminal, settings, every
  shortcut and troubleshooting, and [how to use it](website/content/guide/how-to/_index.md) with each screen reader, with
  low vision, with a keyboard or your voice alone, and for several kinds of work.

- [Product requirements (PRD)](docs/PRD.md): goals, global accessibility, security and performance requirements,
  and every epic's user stories.
- [Tech stack](docs/TECH_STACK.md): the chosen languages, libraries and tools, and the decision log.
- [Known issues in other projects](docs/known-issues/README.md): the defects we work around, by the project where the
  fix belongs.
- [Assistive technology and Electron apps](docs/assistive-tech-gotchas.md): what screen readers, magnifiers and other
  assistive technology must do to work with apps like this one.
- [E1 implementation plan](docs/plans/epic-01-implementation-plan.md): the stories that deliver Epic 1 and their
  status.
- [E2 implementation plan](docs/plans/epic-02-implementation-plan.md): the same for Epic 2.
- [E3 implementation plan](docs/plans/epic-03-implementation-plan.md): the same for Epic 3.
- [E4 implementation plan](docs/plans/epic-04-implementation-plan.md): the same for Epic 4.
- [E5 implementation plan](docs/plans/epic-05-implementation-plan.md): the same for Epic 5.

## Development

### Prerequisites

- macOS on Apple silicon, Windows 11 (E6), or Linux on x86_64 or arm64 (E7). On Windows everything runs against the Linux test hosts on Docker
  Desktop, `test:ax:win` included, except the macOS daemon and test host and the `*:mac` scripts; the Windows app
  is tested against the Linux hosts only, as macOS hosts share its connection code.
- Node.js 24 and pnpm 12 (`corepack enable pnpm`).
- Rust through rustup; `rust-toolchain.toml` pins the version, the musl targets and both Apple targets.
- `cargo install --locked cargo-nextest@0.9.151 cargo-zigbuild@0.24.1`, Zig 0.17 and minisign (`brew install zig minisign`), then
  `tools/fetch-libghostty.sh` once to download and verify libghostty-vt.
- On Windows: Git for Windows, whose Git Bash runs `tools/fetch-libghostty.sh`, and Zig and minisign from winget
  (`winget install zig.zig --version 0.17.1`, `winget install jedisct1.minisign --version 0.12`). `pnpm rust:check` and
  `pnpm build:daemon` download and verify the pinned ConPTY (`tools/fetch-conpty`) the first time.
- On Linux: Zig 0.17.1 from [ziglang.org](https://ziglang.org/download/) if your distribution has another version, its
  own minisign and unzip packages, and Xvfb, dbus-run-session and at-spi2-core, in whose private desktop the end-to-end and
  accessibility suites open their windows. `pnpm dist` also needs
  rpmbuild, and `pnpm verify:artifact` bsdtar, rpm2cpio, cpio and lsof. The macOS daemon and test host and the `*:mac` and `*:win` scripts do not run.
- For the Linux test hosts: a Docker engine on Linux; colima and the docker CLI (`brew install colima docker`), or Docker Desktop with its WSL 2
  engine on Windows.
- For the accessibility probes: Xcode command-line tools (Swift), and the Accessibility permission for your terminal,
  on macOS; nothing more on Windows and Linux, where `tools/uia-probe` and `tools/atspi-probe` are Rust.

### Commands

| Command                           | What it does                                                                                                                                                                                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                    | Installs dependencies and the git hooks                                                                                                                                                                                                                                                |
| `pnpm check`                      | The full local gate: Prettier, Biome, document IDs, `tsc`, Vitest, Rust fmt/clippy/nextest                                                                                                                                                                                             |
| `pnpm --filter @trc/desktop i18n` | Extracts and precompiles the UI messages after a string changes                                                                                                                                                                                                                        |
| `pnpm test`                       | Vitest unit tests (Node) and component tests (Chromium, with axe)                                                                                                                                                                                                                      |
| `pnpm test:integration`           | Tests against the Linux test hosts (start them with `node tools/test-hosts/up.ts`), and the macOS one if `tools/test-hosts/macos/up.sh` runs it                                                                                                                                        |
| `pnpm build:daemon`               | Builds the Linux daemons, and on macOS the universal macOS one, into `apps/desktop/resources/daemon`, with their manifest                                                                                                                                                              |
| `pnpm test:daemon`                | The daemon's musl tests in Ubuntu, Alpine and Rocky containers (part of the above)                                                                                                                                                                                                     |
| `pnpm test:e2e`                   | Builds a test build of the app and runs the Playwright Electron tests                                                                                                                                                                                                                  |
| `pnpm test:nfr`                   | Measures the NFR targets against the test hosts; see `docs/verification/E5-nfr.md`                                                                                                                                                                                                     |
| `pnpm test:soak`                  | The NFR-11 soak against the test hosts: 1,000 cycles per scenario (50 for app launches, 100 for host restarts), for hours                                                                                                                                                              |
| `pnpm test:ax:mac`                | Builds `tools/ax-probe` and a test build, then runs the macOS accessibility-tree tests (macOS)                                                                                                                                                                                         |
| `pnpm test:ax:win`                | Builds `tools/uia-probe` and a test build, then runs the UI Automation tests (Windows); it takes focus                                                                                                                                                                                 |
| `pnpm test:ax:linux`              | Builds `tools/atspi-probe` and a test build, then runs the AT-SPI2 tests in a private X desktop (Linux)                                                                                                                                                                                |
| `pnpm test:ax:gnome`              | The same tests and those of GNOME's magnifier and display settings, in a headless GNOME Shell in Docker (Linux)                                                                                                                                                                        |
| `pnpm --filter @trc/desktop dev`  | Runs the app with hot reload                                                                                                                                                                                                                                                           |
| `pnpm icons:mac`                  | Renders the app icons in `apps/desktop/resources/icons` from `tools/icons` (macOS, for `iconutil`)                                                                                                                                                                                     |
| `pnpm dist`                       | Builds for the OS it runs on into `apps/desktop/dist`: ad-hoc signed arm64 and x64 dmg and zip on macOS; on Windows an unsigned per-user installer and zip for this PC's architecture; on Linux an AppImage, a deb and an rpm (needs `rpmbuild`), or another with `--x64` or `--arm64` |
| `pnpm verify:artifact <app>`      | Checks a packaged app before it ships (launches it in the background)                                                                                                                                                                                                                  |
| `pnpm release <level>`            | Starts the release workflow on GitHub; see below                                                                                                                                                                                                                                       |
| `cargo nextest run`               | Rust tests                                                                                                                                                                                                                                                                             |

Single tests: `pnpm exec vitest run <file> -t <name>` and `cargo nextest run <name>`.

### Releases

Versions follow [semver](https://semver.org/). Between releases, `main` carries the next minor version with a
`-dev` suffix (`0.2.0-dev`). Releases run entirely in GitHub Actions (`.github/workflows/release.yml`): start one
from the Actions tab's **Run workflow** button, or with `gh` logged in:

```sh
pnpm release minor --dry-run   # builds and checks everything, pushes and publishes nothing
pnpm release minor             # or patch, or major
```

The workflow computes the version from the last `v*` tag and commits it, runs CI on that commit, builds both Linux
daemons on Ubuntu and the arm64 and x64 dmg and zip on macOS, then checks each package on its own architecture's
runner with `pnpm verify:artifact` on the app in both the zip and the dmg (signature, fuses, no test seam, the
daemons against their manifest, and no listening sockets). The Windows installer and zip are built and checked the
same way on `windows-2025` and `windows-11-arm`, the installer also installed, for the current user only, and
uninstalled. Only when all of that passes does it tag and push the
release commit, publish the [GitHub Release](https://github.com/renatorroliveira/terminal-remote-control/releases)
`TRC v<version>` with the notes, the packages, the user guide as a PDF and as man pages, and `SHA256SUMS.txt` (a
draft until every file is up), and push the next `-dev` version. Last, it adds the version to the
[Gentoo overlay](https://github.com/renatorroliveira/terminal-remote-control-overlay) and publishes the website, whose
Downloads page then offers it. If `main` moved during the run, the push is refused and nothing is published. A version
below the one `main` carries is refused too. If the publish job fails part way, re-run it from the run's page: it
skips each step that is already done (the tag, the release, the `-dev` version). The overlay's and the website's jobs can be re-run the
same way.

CI builds the project and runs the unit tests on every push to `main` and every pull request, on Linux, macOS and
both Windows architectures. The integration, e2e and accessibility-tree suites need the local test hosts and, on
macOS, its permissions, so they run locally.

## Contributing

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) and reference the PRD requirement IDs
they implement (for example `feat(daemon): ... (US-1.9)`).

## License

[MIT](LICENSE)
