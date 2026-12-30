# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

E1 shipped as v0.2.0 (M1 was v0.1.0), E2 as v0.3.0, E3 as v0.4.0, E4 as v0.5.0
and E5 as v0.6.0; 0.x releases are alpha builds, and 1.0.0 is the first official
release (D-43). E6 ships in two releases: part 1, the Windows app against remote
hosts (US-6.1), shipped as v0.7.0; part 2, local Windows sessions (US-6.2, US-6.3),
shipped as v0.8.0, and the patch v0.8.1 fixed what the owner found in it. E7, the
Linux app with local Linux sessions (US-7.1 to US-7.3), shipped as v0.9.0, and the
patch v0.9.1 fixed the text selections that assistive technology did not get. v0.10.0
renames the Linux packages and brings the Gentoo overlay (P-149, P-150), v0.10.1
fixes what a review of the whole product before E8 found, and v0.10.2 reports the caret
and focus to Linux tools that only listen (D-82) and brings the man pages and the PDF.
`docs/plans/epic-07-implementation-plan.md` records E7's stories and status,
and the E1 to E6 plans sit beside it. Of E8, only the website and the guide's man pages and
PDF are started (`docs/plans/epic-08-implementation-plan.md`); the rest is parked. Usage is in
`website/content/guide`. The monorepo holds the Electron app (`apps/desktop`), the protocol
package (`packages/protocol`), the Rust crates (`crates/*`), the website (`website`) and
tooling (`tools/*`).

## Commands

- Full local gate: `pnpm check` (Prettier, Biome, document IDs, `tsc` per
  process, Vitest node and browser projects, `cargo fmt`, clippy, nextest).
- Lint only: `pnpm lint`. Format: `pnpm format`. Types: `pnpm typecheck`.
- UI messages: `pnpm --filter @trc/desktop i18n` after changing any
  `defineMessages`; `pnpm check` fails while they are stale.
- User guide: its one source is `website/content/guide` (D-81), in the Markdown subset
  `tools/user-docs/markdown.ts` reads: front matter of `title`, `description` and `weight`, no `#` heading, no
  HTML, images or shortcodes, links between files. `pnpm docs:guide` after changing it or the keymap renders the
  in-app guide, `apps/desktop/resources/docs/index.html`, and the shortcut tables; `pnpm check` fails while either
  is stale, or while `settings.md` lacks a key of `config.json`. `pnpm docs:man <folder>` writes the man pages and
  `pnpm docs:pdf <file>` the PDF. A feature that no release has yet says "From version X", as people
  on older versions read the site too, and a run by hand publishes `main` between releases.
- Website (`website`, US-8.1): `pnpm site` builds it into `website/public` with the pinned Hugo and checks its
  links, tags and structure; `pnpm site:check` then checks every page in Chromium (axe, every color scheme, 320 px);
  `pnpm site:serve` serves it while you edit; `pnpm site:images` makes its pictures of the app (needs the test
  hosts). `.github/workflows/website.yml` checks it on every push to `main` and every pull request;
  only the release workflow publishes it, from the release's tag, or a run by hand, from `main` (P-157).
  It loads nothing from other sites and has no inline script or style, which its CSP refuses.
- Unit and component tests: `pnpm test`; one test:
  `pnpm exec vitest run <file> -t <name>`.
- Rust: `cargo nextest run --workspace`; one test: `cargo nextest run <name>`.
  The first build needs `tools/fetch-libghostty.sh` (verified libghostty-vt
  source) and Zig 0.17. `TRC_BLESS_FIXTURES=1` rewrites golden fixtures.
- Integration (needs `node tools/test-hosts/up.ts`, on colima on macOS and Docker
  Desktop on Windows; Windows ssh refuses keys others can read, so it makes
  `.run` user-only): `pnpm test:integration`. It
  builds the daemon bundle (`pnpm build:daemon`), then runs `pnpm test:daemon`, which runs the musl daemon tests as root in
  Ubuntu, Alpine and Rocky containers (Linux-only and other-user checks).
- macOS test host (E4, P-57): `tools/test-hosts/macos/up.sh`, after
  `node tools/test-hosts/up.ts`, starts a tart VM on lima's user-mode network with
  SSH on `127.0.0.1:2230` only, and adds `trc-mac-gui` (LaunchAgent) and
  `trc-mac-nogui` (detached) to the test SSH config; the integration suites and
  `host-restart.spec.ts` then include them (`mac-logout.integration.test.ts`
  logs `trc-mac-gui` out, then reboots the VM), and `TRC_E2E_HOST=trc-mac-gui`
  runs the single-host e2e specs on one. `tools/test-hosts/macos/down.sh` deletes the
  VM (`--purge` also the base image). The x86_64 slice runs under Rosetta with
  `cargo nextest run --target x86_64-apple-darwin --workspace` (P-63).
- A macOS host from the Linux app (P-148): `gh workflow run mac-host.yml` runs the single-host e2e specs in an Ubuntu
  VM on a GitHub Mac, which is the host.
- NFR measurements: `pnpm test:nfr` (needs the test hosts and the daemons;
  launches the app in the background); `TRC_NFR_HOST=local` runs the
  connection-host measurements on This computer instead of `trc-ubuntu`, and
  `node tools/nfr-report/nfr-report.ts` prints the run's table for
  `docs/verification/E5-nfr.md`.
- Soak (NFR-11, P-25): `pnpm test:soak` (needs the test hosts, the daemons and
  `node tools/test-hosts/fetch-old-daemon.ts`); `TRC_SOAK_CYCLES` (1,000),
  `TRC_SOAK_APP_CYCLES` (50) and `TRC_SOAK_LOGOUT_CYCLES` (1,000) set the
  cycles, `TRC_SOAK_REBOOT_CYCLES` (100) the host restarts of the reboot soak,
  and `TRC_SOAK_HOST` the host of the ssh-level app quit and crash and of the
  flap scenarios. `launchd.soak.test.ts` soaks the LaunchAgent on This
  computer (a temporary agent, P-58) and, with the macOS test host, on
  `trc-mac-gui`. It runs for hours (the logout scenario alone takes about
  3.6 hours); each scenario file can run alone with
  `vitest run --project soak <file>`, and its sessions are reached through
  `docker exec` as well as ssh (`DOCKER_CONTEXT`, `colima-trc` by default).
- End to end: `pnpm test:e2e`. Accessibility tree: `pnpm test:ax:mac` (needs the
  macOS Accessibility permission), `pnpm test:ax:win` (UI Automation, MSAA and
  IAccessible2 through `tools/uia-probe`), `pnpm test:ax:linux` (AT-SPI2 through
  `tools/atspi-probe`, on X11) and `pnpm test:ax:gnome` (the same and GNOME's own settings and
  magnifier, in a headless GNOME Shell in Docker). They use `trc-ubuntu` when the test
  hosts are up and This computer otherwise (`TRC_AX_HOST=local` forces it), as
  `.github/workflows/accessibility.yml` does on every push (P-144). All build a test build
  (`pnpm --filter @trc/desktop build:test`, `electron-vite build --mode test`), which compiles
  in the P-14 seam (`TRC_TEST_*`); every test launch gets a scratch `TRC_HOME`; their live-terminal tests skip
  unless the test hosts are up and the daemons are built. Only launches that set
  `TRC_TEST_LOCAL_HOME` (a scratch home for its LaunchAgent plist) get This
  computer, whose daemon installs in their scratch `TRC_HOME` (P-58). Test launches open
  unseen (`TRC_TEST_BACKGROUND=1`, D-27): transparent, click-through, in the
  bottom-right corner, never focused. `pnpm test:ax:mac` and `pnpm test:ax:win` must
  take focus, so warn the owner before running them; on Linux the e2e and accessibility suites run in a private X
  desktop (`tools/private-desktop`), where they open opaque, as Wayland lets no window open unseen and X11 draws a
  transparent one once a second; on Windows the foreground lock
  refuses it to a test launch, so `uia-probe foreground <pid>` hands it over.
- App state lives in the TRC home, `~/.trc` (`config.json`, `hosts.json`, `sessions.json`), or
  `TRC_HOME` when set; hosts install the daemon under `~/.trc` unless the
  user moves a host's install location (US-1.4.3).
- Icons: `pnpm icons:mac` (macOS, for `iconutil`) renders `apps/desktop/resources/icons` from
  `tools/icons`. Packaging: `pnpm dist` builds for the OS it runs on, in
  `apps/desktop/dist`: ad-hoc signed arm64 and x64 dmg and zip on macOS, an
  unsigned per-user NSIS installer and zip on Windows, and an AppImage, a deb and
  an rpm (which needs `rpmbuild`) on Linux (`--x64` or `--arm64`). `pnpm verify:artifact` checks each; the ebuild is in
  `packaging/gentoo`, and each release writes it to the overlay repository, `terminal-remote-control-overlay` (P-149).
  The Linux packages are called `terminal-remote-control` and their command `terminal-remote-control-desktop` (P-150).
- Releases run entirely in GitHub Actions (`.github/workflows/release.yml`,
  P-21, D-42): `pnpm release <major|minor|patch> [--dry-run]` starts it with
  `gh` and watches it; it commits the version as `github-actions[bot]`, waits for `accessibility.yml` to pass on the
  commit it starts from (D-85), builds,
  runs `pnpm verify:artifact` on each architecture's runner, then tags, pushes
  and publishes with the guide's PDF and man pages, and updates the Gentoo overlay and the website. CI (`.github/workflows/ci.yml`) builds and unit-tests every
  push and PR, and the release commit.
- `pnpm install` also brands the development Electron.app (name, icon,
  ad-hoc re-signature) through `tools/dev-electron` (D-35), so menus and the
  About panel show the product in dev and test builds.
- Shortcuts: `docs/design/keymap.md` and `apps/desktop/src/shared/keymap.ts`
  must match (a test checks); every command runs through the renderer's
  dispatcher (D-36).
- The git hooks install with `pnpm install` into `.git/hooks`; a global
  `core.hooksPath` hook manager runs them. Never bypass hooks with
  `--no-verify`. They also refuse, in files and commit messages, any term
  listed in the clone's own `.git/info/denylist`.

`docs/PRD.md` is the source of truth for requirements. Reference its IDs in
designs, code reviews and commits:

- Global requirements every epic must meet: `A11Y-*`, `SEC-*`, `NFR-*`.
- Epics `E1`–`E7`: incremental, usable deliverables; `E8` then prepares the
  general-availability release (1.0.0). Each epic's acceptance criteria is its
  list of user stories, `US-<epic>.<n>`.

`docs/TECH_STACK.md` records the chosen languages, libraries, tools, configs and
the decision log (`D-01`…). Keep the stack minimal: the PRD is the scope, so
add nothing it doesn't need. Record any new or changed dependency or tool in
`docs/TECH_STACK.md` first.

`docs/known-issues/` has one file per defect in someone else's software that we
work around, in the folder of the project where the fix belongs (its `README.md`
is the index and says how to add one). Add a file with every new workaround, and
look through a dependency's folder when upgrading it.
`docs/assistive-tech-gotchas.md` tells assistive technology developers how to
work with Electron apps; its appendix lists platform rules that are no defects.

The implementation breakdown of each epic goes in
`docs/plans/epic-NN-implementation-plan.md`, not in the PRD. Its stories are
`ST-<n>` and its planning decisions `P-<nn>`, numbered on from the previous
epic's plan so every identifier stays unique. E7's plan is
`docs/plans/epic-07-implementation-plan.md`; keep its status table current.

Platforms arrive in this order (PRD §7.4): macOS desktop app plus Linux remote
daemon (E1–E3), macOS daemon for local sessions and macOS hosts (E4), Windows
desktop (E6), Linux desktop (E7). Don't build ahead for later platforms, and
don't make choices that block them (for example, never depend on
`ControlMaster`, which Windows OpenSSH lacks).

The default scripts also run on Windows (D-59 to D-64); keep it that way:

- `package.json` scripts run under cmd.exe there: no `VAR=x cmd`, `sh` or
  `$(...)`; put any per-OS step in a `tools/*.ts` script (D-60).
- Never `execFileSync` a `node_modules/.bin` shim or bare `pnpm`: on Windows
  they are `.cmd` files; run the package's JS entry with `process.execPath`.
- `.gitattributes` forces LF; a new byte-exact fixture with CRs needs a
  `-text` line there (D-59).
- Tests build paths with `resolve('/x')` and `join`, never `/`-joined
  literals, and gate POSIX file-mode assertions off Windows.
- xterm.js joins selected rows with CRLF on Windows, so selection tests compare
  with the platform line break.
- On Windows `trcd` is the full daemon (US-6.2); `pnpm rust:check` still lints
  its Unix code for Linux musl (D-62) and stages the pinned ConPTY in
  `TRC_TEST_CONPTY` for `tests/windows.rs`. Gate platform code with
  `cfg(unix)` or `cfg(windows)`.
- Windows ends a process tree by parent ID, whatever the job: a long-lived
  daemon process must start through `core --detach` so its parent has exited
  (P-108).
- `sessionsEndAtLogout` means sessions end when the app's last connection
  closes (systemd without lingering), not at OS sign-out; Windows and macOS
  cores report false, or the app asks before every local session.
- ConPTY output differs from a Unix PTY's and between the inbox and the
  redistributable one (`docs/known-issues/windows/conpty-inbox-output.md`), and
  PSReadLine redraws the typed line per key; Windows tests strip escapes and
  wait for text only the output holds.
- Where Windows PowerShell is the default, `detected:powershell` is not listed
  (the `login` profile is it); tests pick Windows profiles by kind.
- Windows' pipe namespace is shared by every account: a client must check the
  server's SID before it sends or reads anything, as `win::pipe::connect` does.
- The Windows runners' Git Bash has no `unzip`
  (`docs/known-issues/git-for-windows/unzip-missing.md`); unpack zips with PowerShell's
  `Expand-Archive` in CI steps.
- Homebrew builds nothing for Intel macOS any more (`brew install` compiles from
  source past CI's timeout); the `macos-15-intel` job installs no brew formula.
- CI's Windows temporary folder is an 8.3 short path (`RUNNER~1`): canonicalize
  a path before comparing it with one Windows reports, such as a process's.
- Nothing in `trc.ps1` may depend on PSReadLine: Windows PowerShell 5.1 and
  pwsh 7.5 and earlier leave it out while a screen reader runs, and any pwsh 7
  may under Restricted
  (`docs/known-issues/powershell/no-psreadline-with-a-screen-reader.md`).
- CI's PowerShell loads PSReadLine at startup and a screen reader's does not,
  where TRC hooks command lookups before any handler of the user's: a
  PowerShell test must cover both orders, removing PSReadLine first for one.
- Under AllSigned, pwsh 7 asks before loading each Microsoft-signed module
  file; Windows tests answer "Run once", never "Always run" (trusts for good).
- Start every child process with `windowsHide`, and give every ssh call, the
  test suites' own included, `BatchMode=yes`
  (`docs/known-issues/openssh/windows-hidden-ssh-waits-for-passphrase.md`).
- Electron 45 downloads its binary on the first `require('electron')`
  (`docs/known-issues/electron-vite/development-electron-not-found.md`); the
  postinstall does that on every OS, or `electron-vite dev` fails with
  "Electron uninstall".
- A shortcut's letter is the one the key types, not its place (D-84): read key presses with `pressedChord`, never
  `event.code`.
- The keymap functions default to macOS's keymap (D-67): pass the platform
  wherever the app runs, and have e2e specs press `shortcutKeys(command)` from
  `test/test-platform.ts`, never a literal chord.
- e2e helpers submit a combobox's typed text and never click a suggestion
  (`docs/known-issues/react-aria/combobox-late-popover.md`).
- The pre-commit guard refuses a `C:\Users\<name>\` path anywhere, test
  fixtures included; use another folder, such as `E:\Accounts\someone`.
- Reading under the pointer takes a different path in each API: call
  `letPointerReachPage` for every window, check with `uia-probe msaa-at` as well
  as `at`, ask again after a change, and keep `line-under-pointer.ts` over text
  fields (`docs/known-issues/electron/empty-content-view-stops-hit-tests.md`,
  `docs/known-issues/chromium/stale-first-hit-test.md` and
  `docs/known-issues/chromium/windows-no-text-under-pointer-in-fields.md`).
- Never put the caret or an end of a selection in an empty text node: assistive
  technology is then told that nothing is selected
  (`docs/known-issues/chromium/selection-lost-in-empty-text.md`).
- A local Windows session's working directory and the host's home reach the
  renderer as `C:\…` or `\\server\share\…`, never `/`-rooted: renderer path
  code must take both forms, and compare Windows folders without regard to case.
- Private folders grant the user and SYSTEM (D-68), or some Windows builds, not
  CI's, refuse to rename folders in them
  (`docs/known-issues/windows/folder-rename-needs-system.md`).
- The terminal cancels every key it encodes, which keeps it from Windows too: a
  key the OS acts on, such as Alt+F4, must leave in `leavesToBrowser`.
- Holders outlive upgrades with their old code: a fix inside the holder needs a
  holder protocol bump and a core-side guard for older holders (round 5, 0.8.1).
- An older OpenSSH refuses its whole configuration over an option it does not know:
  gate any option newer than 8.5 on the client's version (`ssh/client-checks.ts`).
- xterm.js never has the focus, so nothing it draws only with focus ever shows; the
  view must ask for it (`docs/known-issues/xterm-js/cursor-ignores-focus-elsewhere.md`).

## What the product is

A desktop terminal manager. An Electron app (built the way VS Code is) shows a
session list on the left and the selected terminal in the center. Sessions
belong to a per-user **daemon** on each host, not to the app, so they survive
app quit, app crash, network loss and client reboot. After a host reboot, the
daemon respawns each session's shell below its saved scrollback when the app
next connects; it never re-runs commands.

## Planned architecture

These components span the whole system; changes in one usually constrain the
others.

- **Desktop app (Electron, TypeScript 7, React).** Renders sessions and relays
  input. It holds no session state that a daemon can't recover. Three
  processes:
    - The main process holds no session state.
    - A `utilityProcess` connection host owns every `ssh` child and daemon
      connection.
    - The sandboxed renderer runs xterm.js plus the Accessible Text Surface, which
      gives the OS real text, selection and caret.

    The app has no native Node modules (no node-pty).

- **Daemon (`trcd`, Rust).** One per user per host, the same binary locally and
  remotely.
    - Registered with the OS per-user service manager: launchd LaunchAgent,
      systemd user unit, Windows per-user auto-start.
    - Owns PTYs (ConPTY on Windows), supervises processes, persists scrollback,
      and serves several attached clients at once.
    - Three subcommands:
        - `core`: the restartable supervisor.
        - `holder`: one per session; owns the PTY, the shell and the libghostty-vt
          emulator.
        - `bridge`: relays stdio to the core's socket.
    - A daemon crash or upgrade must not end sessions (US-2.5). So holders run
      apart from the upgradable core _and_ outside the service manager's kill
      scope: systemd kills the whole unit cgroup, launchd kills the job's process
      group, and ConPTY children die with their owner.
    - App↔daemon traffic is length-prefixed frames: JSON control messages (with
      TypeScript types generated from Rust by ts-rs) plus raw I/O.
- **Remote hosts (Linux x86_64/arm64, macOS).** The app connects with the
  system OpenSSH client and the user's SSH config and agent, uploads the daemon
  binary bundled in the app, verifies its SHA-256, installs it under the user's
  home without sudo or internet access, and talks to it through the SSH
  connection. One exec channel per host runs `trcd bridge` into the daemon's
  Unix socket, so this works even when SSH forwarding is disabled.
- **Detached daemon.** On Linux without systemd lingering, a user unit dies
  about 10 s after the last SSH session closes, so the daemon must then run
  detached, outside the user's systemd instance (US-2.4). Remote macOS without
  a GUI login also gets a detached daemon.

## Non-negotiable constraints

- **Accessibility is the number one requirement and a release gate.** WCAG 2.2
  AA plus native integration with VoiceOver, JAWS, NVDA, Narrator, Orca,
  magnifiers and voice control on macOS, Windows and Linux. Any change to
  terminal rendering, focus, keyboard handling, selection or UI chrome must
  keep the global `A11Y-*` requirements in `docs/PRD.md` passing. In
  particular:
    - Terminal text must be exposed to the OS as real text, not only pixels.
    - Terminal selection must be real OS-visible selection (A11Y-04), which a
      canvas/WebGL renderer does not provide on its own.
    - The OS must be able to track focus and the terminal cursor (A11Y-06).
    - Focus must never be trapped in the terminal (A11Y-05).
- **No network listeners anywhere, including loopback.** Daemon IPC uses a Unix
  socket (mode 0600 inside a 0700 directory) or a Windows named pipe restricted
  to the user. Peers are authenticated by OS identity (peer credentials, pipe
  client account), never by tokens or secrets the product mints itself.
  Remote access goes only through SSH.
- **SSH is key-based only.** Never prompt for passwords, passphrases or
  keyboard-interactive input. Never relax host-key checking or enable agent
  forwarding on the user's behalf.
- **No root, sudo or administrator rights** for install, upgrade, operation or
  removal on any host.
- **Terminal output is untrusted.** OSC 52 clipboard writes are off by default,
  clipboard reads are refused, and no escape sequence acts without a user
  action.
- **Logs never contain terminal output, keystrokes, environment values or key
  material.**

## Commits

- Always write commit messages in the
  [Conventional Commits](https://www.conventionalcommits.org/) format:
  `type(scope): subject`, for example `docs(prd): ...` or `feat(daemon): ...`.
- After the subject line, add a body of 1 to 3 paragraphs that summarizes what
  changed and why, word-wrapped at 72 columns.
- Reference the PRD IDs the change implements or affects (`US-1.4`,
  `A11Y-04`, ...).
