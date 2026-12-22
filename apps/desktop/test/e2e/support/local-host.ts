import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { type ElectronApplication, expect, type Page } from '@playwright/test';
import { changedSince, daemonInputs } from '../../../../../tools/build-daemon/daemon-inputs';
import { launchApp, skipFirstQuitNotice } from './launch';
import { newSessionOn, rowTexts } from './test-host';

const repository = resolve(import.meta.dirname, '../../../../..');
const windows = process.platform === 'win32';
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
/** The bundled daemon of each desktop OS: the universal macOS one, elsewhere this architecture's (US-6.2, US-7.2). */
const DAEMONS: Partial<Record<NodeJS.Platform, string>> = {
    darwin: 'darwin-universal/trcd',
    linux: `linux-${arch}/trcd`,
    win32: `windows-${arch}/trcd.exe`,
};
/** The daemon This computer installs; the local tests skip without it. */
export const LOCAL_DAEMON = join(
    repository,
    'apps/desktop/resources/daemon',
    DAEMONS[process.platform] ?? 'no-daemon-for-this-os',
);
const uid = process.getuid?.() ?? 0;
/**
 * The folder scratch TRC homes are made in, with every link resolved, as macOS's `/tmp` is one: `/tmp` on macOS and
 * Linux, short enough for sockets, else the OS's.
 */
const SCRATCH_PARENT = realpathSync.native(windows ? tmpdir() : '/tmp');

/** Why the local tests cannot run here, or `undefined` (US-4.1, US-6.2, US-7.2). */
export function localMissing(): string | undefined {
    return existsSync(LOCAL_DAEMON) ? undefined : 'needs pnpm build:daemon';
}

/**
 * Why the bundled daemon is older than the newest change to a file it is built from, or `undefined` when it is not.
 * Local tests refuse a stale daemon rather than test an earlier build's code, as one built before PowerShell's command
 * starts were marked without PSReadLine once made them fail for no fault of the code (US-6.3). Uncommitted changes
 * count, as it compares modification times, and `pnpm build:daemon` stamps the daemon with its build's time.
 */
export function staleLocalDaemon(): string | undefined {
    const newer = changedSince(daemonInputs(repository), statSync(LOCAL_DAEMON).mtimeMs);
    return newer === undefined ? undefined : `${LOCAL_DAEMON} is older than ${newer}: run pnpm build:daemon`;
}

/** This computer's scratch folders: the TRC home its daemon installs in, and the home its LaunchAgent plist goes to. */
export interface ScratchLocal {
    readonly trcHome: string;
    readonly localHome: string;
}

/** A scratch TRC home, where This computer's daemon installs, and the scratch home its LaunchAgent plist goes to. */
export function scratchLocal(): ScratchLocal {
    const base = realpathSync.native(mkdtempSync(join(SCRATCH_PARENT, 'trce-')));
    const localHome = join(base, 'local-home');
    mkdirSync(localHome, { mode: 0o700 });
    return { trcHome: join(base, 'home'), localHome };
}

/** The apps the local tests launched that are still open, which {@link removeLocalDaemon} closes first. */
const open = new Set<ElectronApplication>();

/**
 * Removes the scratch daemon, deletes the scratch folders and refuses any TRC home that {@link scratchLocal} did not
 * make, so it never touches a real one (P-58). It first closes every app a local test left open, which would
 * otherwise connect again and start the daemon anew. On macOS it boots out its temporary LaunchAgent; there and on Linux, where a scratch home gets no
 * service, it ends its processes; on Windows the bundled `trcd.exe bootstrap` removes it as Remove daemon does, its Run value included
 * (US-6.2).
 */
export async function removeLocalDaemon(trcHome: string): Promise<void> {
    for (const app of [...open]) {
        await app.close().catch(() => undefined);
    }
    open.clear();
    if (!existsSync(trcHome)) {
        return;
    }
    const root = realpathSync.native(trcHome);
    const scratch = join(SCRATCH_PARENT, 'trce-');
    if (
        !root.startsWith(scratch) ||
        root.slice(scratch.length).split(sep).length !== 2 ||
        !root.endsWith(`${sep}home`)
    ) {
        throw new Error(`not a scratch TRC home: ${root}`);
    }
    if (windows) {
        const removed = spawnSync(LOCAL_DAEMON, ['bootstrap'], {
            input: `TRC_NONCE='e2e'\nTRC_ROOT='${root}'\nREMOVE\nEXIT\n`,
            encoding: 'utf8',
            windowsHide: true,
        });
        if (!/^e2e REMOVED/m.test(removed.stdout)) {
            throw new Error(`removing the scratch daemon failed: ${removed.stdout}${removed.stderr}`);
        }
    } else {
        if (process.platform === 'darwin') {
            const label = `dev.trc.trcd-${createHash('sha256').update(root).digest('hex').slice(0, 8)}`;
            spawnSync('launchctl', ['bootout', `gui/${uid}/${label}`]);
        }
        spawnSync('pkill', ['-KILL', '-f', `${root}/versions/`]);
    }
    rmSync(dirname(root), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}

/** How {@link startLocal} launches the app. */
export interface LocalLaunch {
    readonly args?: readonly string[];
    /** Opens the app opaque and able to take focus, for the accessibility suites; other launches open unseen (D-27). */
    readonly foreground?: boolean;
}

/**
 * Starts the test build with This computer installing in `local`'s scratch TRC home, without waiting for it; it
 * refuses a stale bundled daemon ({@link staleLocalDaemon}).
 */
export async function startLocal(local: ScratchLocal, options: LocalLaunch = {}): Promise<ElectronApplication> {
    const stale = staleLocalDaemon();
    if (stale !== undefined) {
        throw new Error(stale);
    }
    skipFirstQuitNotice(local.trcHome);
    const app = await launchApp(options.args, {
        TRC_HOME: local.trcHome,
        TRC_TEST_LOCAL_HOME: local.localHome,
        ...(options.foreground === true ? { TRC_TEST_BACKGROUND: '0' } : {}),
    });
    open.add(app);
    app.on('close', () => open.delete(app));
    return app;
}

/** Launches the test build with This computer installing in `local`'s scratch TRC home, once it is connected. */
export async function launchLocal(
    local: ScratchLocal,
    options: LocalLaunch = {},
): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
    const app = await startLocal(local, options);
    const window = await app.firstWindow();
    await window.getByRole('button', { name: 'Disconnect This computer' }).waitFor({ timeout: 60_000 });
    return { app, window };
}

/** Whether the process `pid` runs on this computer. */
export function alive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

/** A command line for This computer's default shell: sh's on macOS and Linux, PowerShell's on Windows. */
export function localCommand(commands: { readonly sh: string; readonly powershell: string }): string {
    return windows ? commands.powershell : commands.sh;
}

/** Opens a local session, has its shell print its PID, and returns it. */
export async function localShell(window: Page): Promise<number> {
    await newSessionOn(window, 'This computer');
    const terminal = window.getByRole('textbox', { name: /, This computer$/ });
    await terminal.waitFor({ timeout: 30_000 });
    await terminal.focus();
    await window.keyboard.type(localCommand({ sh: 'echo "pid=$$"', powershell: '"pid=$PID"' }));
    await window.keyboard.press('Enter');
    let pid = 0;
    await expect
        .poll(async () => {
            pid = Number(/^pid=(\d+)$/m.exec((await rowTexts(terminal)).join('\n'))?.[1] ?? 0);
            return pid;
        })
        .not.toBe(0);
    return pid;
}
