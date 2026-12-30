<h1 align="center">
  <img src="apps/desktop/resources/icons/icon.svg" alt="" width="64" height="64" align="absmiddle">
  Terminal Remote Control
</h1>

<p align="center">
  <a href="https://github.com/renatorroliveira/terminal-remote-control/actions/workflows/ci.yml"><img src="https://github.com/renatorroliveira/terminal-remote-control/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/renatorroliveira/terminal-remote-control/releases/latest"><img src="https://img.shields.io/github/v/release/renatorroliveira/terminal-remote-control?sort=semver&label=release" alt="Latest release"></a>
</p>

An accessible desktop terminal manager for macOS, Windows and Linux, whose sessions outlive the app and the network. See
the [website](https://renatorroliveira.github.io/terminal-remote-control/) for downloads and the user guide.

> **Status: alpha.** The app runs on macOS, Windows 11 and Linux, and has all the features below. 0.x releases are
> experimental builds. They are not signed with a developer's certificate, so macOS and Windows warn about them, and they
> don't update themselves. 1.0.0 will be the first official release, with signed packages, proof of where each one was
> built, and automatic updates.
>
> **What was tested.** Automated checks read the app through each system's accessibility interface on every change.
> Tests by people are few: VoiceOver, macOS Zoom and the keyboard alone on version 0.3, and informal ones with NVDA,
> Narrator and Windows Magnifier on version 0.8. Nobody has recorded one with JAWS, Orca, a braille display or voice
> control. The guide has [the whole list](website/content/guide/accessibility.md#what-was-tested-and-how). If TRC
> doesn't work with your tool, please [report it](https://github.com/renatorroliveira/terminal-remote-control/issues).

## Why

Developers keep long-running work in terminals: builds, log tails, REPLs, remote shells. Today they choose
between desktop terminals, whose shells die when the app quits, and multiplexers such as tmux, which need setup on
every host and draw their UI as characters that screen readers read as noise. Neither works well with assistive
technology.

Terminal Remote Control combines persistent local and remote sessions, zero per-host setup and first-class support for
screen readers, magnifiers, voice control and keyboard-only use.

## Features

- **Accessible first.** Built to meet WCAG 2.2 AA and to work with VoiceOver, JAWS, NVDA, Narrator, Orca, screen
  magnifiers, Speak Selection and voice control. Terminal text is real, selectable text that the operating system
  can read, and the OS tracks focus and the text cursor. Review mode turns the whole scrollback into text to read,
  search and copy with the keyboard. The default Midnight theme is high contrast (AAA), and the app embeds Atkinson
  Hyperlegible Next and Intel One Mono.
- **Sessions that outlive the app.** A per-user daemon on each host owns the sessions. Quitting or crashing the app,
  or losing the network, doesn't end what runs in them, except on
  [some Linux hosts](website/content/guide/sessions.md#hosts-that-end-your-programs), and restarting your own computer
  ends nothing on the others. After a host restarts, each session comes back in a new shell below its saved scrollback
  when the app next connects, and no command is ever run again. Several computers can share a session.
- **Local sessions too.** This computer is a host like any other: your shells on macOS and Linux, and PowerShell, cmd
  and WSL on Windows (WSL has not been tried on a real distribution yet).
- **Zero remote setup.** Any Linux or macOS host you reach with `ssh` and a key works. The app installs its daemon
  over SSH for your user: no sudo, no packages and no internet access on the host.
- **One place.** Every session, local and remote, in one sidebar grouped by host, with live state. A quick
  switcher finds any session by name, and a command palette any command.
- **Knows your commands.** In bash, zsh, fish and PowerShell, with no change to their files, the terminal moves between
  commands, reads or copies their output, and says when one fails or when something happens in another session.
- **Secure by default.** No network listener anywhere, not even on loopback. SSH is the only door to a remote host,
  authentication is key-based only, and terminal output is treated as untrusted.

## Roadmap

| Epic | Delivers                                                         | Released                                                                                      |
| ---- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| E1   | Accessible macOS app running sessions on Linux hosts             | 0.2.0                                                                                         |
| E2   | Sessions that outlive the app and the network; shared sessions   | 0.3.0                                                                                         |
| E3   | Sessions that survive a host reboot; daemon management           | 0.4.0                                                                                         |
| E4   | Local sessions on the Mac, and macOS hosts                       | 0.5.0                                                                                         |
| E5   | Command-aware terminal: jump between commands, background events | 0.6.0                                                                                         |
| E6   | Windows desktop app, then local sessions on Windows              | 0.7.0 and 0.8.0                                                                               |
| E7   | Linux desktop app, with local sessions                           | 0.9.0                                                                                         |
| E8   | The first official release                                       | The website is up. Provenance, signed packages and checksums, and automatic updates are to do |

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

1. Install the app from the [download page](https://renatorroliveira.github.io/terminal-remote-control/download/) or the
   [latest release](https://github.com/renatorroliveira/terminal-remote-control/releases/latest). It is there for x64 and
   arm64 on each system:
    - **macOS 15 or later:** drag the app from the dmg to Applications. The first launch needs Open Anyway in System
      Settings, Privacy & Security.
    - **Windows 11:** run the `-setup.exe`, which installs for you alone, without administrator rights. The guide covers
      [SmartScreen's warning and the OpenSSH agent](website/content/guide/install.md#on-windows).
    - **Linux, on GNOME or KDE Plasma:** a deb, an rpm, an AppImage, and an overlay for Gentoo. The guide has
      [the commands](website/content/guide/install.md#on-linux).
2. Open it and choose the + next to This computer to start a session there.
3. To add a host, make sure `ssh <host>` works with a key in your SSH agent and no password. Then type the host in the
   New host field (an SSH alias or `user@host:port`), choose Add host, then its Connect button. The + next to it starts a
   session.

The app keeps its settings in `~/.trc`, or in the folder `TRC_HOME` names. On each host, it installs its daemon under
`~/.trc` for your user. The [user guide](website/content/guide/_index.md) covers everything the app does today.

## Documentation

- [User guide](website/content/guide/_index.md): installing, adding hosts, sessions, the terminal, settings, every
  shortcut and troubleshooting, and [how to use it](website/content/guide/how-to/_index.md) with each screen reader, with
  low vision, with a keyboard or your voice alone, and for several kinds of work. It is also in the app, on the
  [website](https://renatorroliveira.github.io/terminal-remote-control/guide/), and with each release as a PDF and as man
  pages, which the Linux packages install.
- [Product requirements (PRD)](docs/PRD.md): goals, global accessibility, security and performance requirements,
  and every epic's user stories.
- [Tech stack](docs/TECH_STACK.md): the chosen languages, libraries and tools, and the decision log.
- [Known issues in other projects](docs/known-issues/README.md): the defects we work around, by the project where the
  fix belongs.
- [Assistive technology and Electron apps](docs/assistive-tech-gotchas.md): what screen readers, magnifiers and other
  assistive technology must do to work with apps like this one.
- Implementation plans, with each epic's stories and their status: [E1](docs/plans/epic-01-implementation-plan.md),
  [E2](docs/plans/epic-02-implementation-plan.md), [E3](docs/plans/epic-03-implementation-plan.md),
  [E4](docs/plans/epic-04-implementation-plan.md), [E5](docs/plans/epic-05-implementation-plan.md),
  [E6](docs/plans/epic-06-implementation-plan.md), [E7](docs/plans/epic-07-implementation-plan.md) and
  [E8](docs/plans/epic-08-implementation-plan.md).

## Development

### Prerequisites

- macOS on Apple silicon, Windows 11, or Linux on x86_64 or arm64. On Windows everything runs against the Linux test hosts on Docker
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
| `pnpm check`                      | The full local gate: Prettier, Biome, document IDs, UI messages, `tsc`, Vitest, Rust fmt/clippy/nextest, generated files                                                                                                                                                               |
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
| `pnpm docs:guide`                 | Renders the guide into the app, after a change to `website/content/guide` or the keymap                                                                                                                                                                                                |
| `pnpm site`                       | Builds the website into `website/public` and checks it; `pnpm site:serve` serves it while you edit                                                                                                                                                                                     |
| `pnpm --filter @trc/desktop dev`  | Runs the app with hot reload                                                                                                                                                                                                                                                           |
| `pnpm icons:mac`                  | Renders the app icons in `apps/desktop/resources/icons` from `tools/icons` (macOS, for `iconutil`)                                                                                                                                                                                     |
| `pnpm dist`                       | Builds for the OS it runs on into `apps/desktop/dist`: ad-hoc signed arm64 and x64 dmg and zip on macOS; on Windows an unsigned per-user installer and zip for this PC's architecture; on Linux an AppImage, a deb and an rpm (needs `rpmbuild`), or another with `--x64` or `--arm64` |
| `pnpm verify:artifact <app>`      | Checks a packaged app before it ships (launches it in the background)                                                                                                                                                                                                                  |
| `pnpm release <level>`            | Starts the release workflow on GitHub; see below                                                                                                                                                                                                                                       |
| `cargo nextest run`               | Rust tests                                                                                                                                                                                                                                                                             |

Single tests: `pnpm exec vitest run <file> -t <name>` and `cargo nextest run <name>`.

### Releases

Versions follow [semver](https://semver.org/). Between releases, `main` carries the next minor version with a
`-dev` suffix (`0.11.0-dev`). Releases run entirely in GitHub Actions (`.github/workflows/release.yml`): start one
from the Actions tab's **Run workflow** button, or with `gh` logged in:

```sh
pnpm release minor --dry-run   # builds and checks everything, pushes and publishes nothing
pnpm release minor             # or patch, or major
```

The workflow computes the version from the last `v*` tag and commits it, and runs CI on that commit. It builds the Linux
and macOS daemons and the macOS packages on a Mac, the Windows and Linux packages on a runner of each architecture, and
the guide's PDF and man pages. `pnpm verify:artifact` then checks each package on its own architecture (signature, fuses,
no test seam, the daemons against their manifest, and no listening sockets). The Windows installer is also installed, for
the current user only, and uninstalled; the deb is installed on Ubuntu, the rpm on Fedora and openSUSE, and the ebuild on
Gentoo.

Only when all of that passes does it tag and push the release commit, publish the
[GitHub Release](https://github.com/renatorroliveira/terminal-remote-control/releases) `TRC v<version>` with the notes, the
packages, the guide's PDF and man pages, and `SHA256SUMS.txt` (a draft until every file is up), and push the next `-dev`
version. Last, it adds the version to the
[Gentoo overlay](https://github.com/renatorroliveira/terminal-remote-control-overlay) and publishes the website, whose
download page then offers it.

- Nothing is published unless the accessibility suites passed on the commit the release starts from. They run on every
  push to `main` but the release's own, and the workflow waits for them. If they failed, re-run them, then the failed
  job of the release; if they never ran, start them with `gh workflow run accessibility.yml --ref main` first.
- A version below the one `main` carries is refused, so before a patch release, set `main` to it (such as `0.10.3-dev`).
- If `main` moved during the run, the push is refused and nothing is published.
- If the publish job fails part way, re-run it from the run's page: it skips each step that is already done. The
  overlay's and the website's jobs can be re-run the same way.
- A job for an Apple silicon Mac that ends as cancelled after 15 minutes
  [found no free runner](docs/known-issues/github/arm64-mac-runners-unavailable.md): re-run it.

### Continuous integration

On every push to `main` and every pull request, GitHub Actions builds the project and runs the unit tests on Linux, macOS
and Windows, checks the Linux packages, builds and checks the website, and runs the accessibility suites on all three
systems. Only a release publishes the website; to correct it in between, run the `website` workflow on `main` by hand,
which publishes `main` as it is. The integration suites, the whole end-to-end suite and the GNOME tests need the
local test hosts, so they run locally.

## Contributing

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) and reference the PRD requirement IDs
they implement (for example `feat(daemon): ... (US-1.9)`).

## License

[MIT](LICENSE)
