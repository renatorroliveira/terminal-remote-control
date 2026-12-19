import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { type ElectronApplication, expect, type Page } from '@playwright/test';
import { launchApp, skipFirstQuitNotice } from './launch';
import { rowTexts } from './test-host';

const repository = resolve(import.meta.dirname, '../../../../..');
const windows = process.platform === 'win32';
/**
 * The daemon This computer installs: the universal macOS one, or on Windows the `trcd.exe` of this architecture
 * (US-6.2); the local tests skip without it.
 */
export const LOCAL_DAEMON = windows
    ? join(
          repository,
          'apps/desktop/resources/daemon',
          `windows-${process.arch === 'arm64' ? 'arm64' : 'x64'}`,
          'trcd.exe',
      )
    : join(repository, 'apps/desktop/resources/daemon/darwin-universal/trcd');
const uid = process.getuid?.() ?? 0;
/** The folders scratch TRC homes are made in: `/tmp` on macOS, whose path stays short for sockets, else the OS's. */
const SCRATCH_PARENT = windows ? realpathSync.native(tmpdir()) : '/tmp';

/** Why the local tests cannot run here, or `undefined`: This computer exists on macOS and Windows (US-4.1, US-6.2). */
export function localMissing(): string | undefined {
    if (process.platform !== 'darwin' && !windows) {
        return 'needs macOS or Windows';
    }
    return existsSync(LOCAL_DAEMON) ? undefined : 'needs pnpm build:daemon';
}

/** What the bundled daemon is built from: a change to any of it after the build leaves the daemon stale. */
const DAEMON_SOURCES = [join(repository, 'crates'), join(repository, 'Cargo.lock')];

/**
 * Why the bundled daemon is older than the newest change to its sources, or `undefined` when it is not. Local tests
 * refuse a stale daemon rather than test an earlier build's code, as one built before PowerShell's command starts
 * were marked without PSReadLine once made them fail for no fault of the code (US-6.3). Uncommitted changes count, as
 * it compares modification times.
 */
export function staleLocalDaemon(): string | undefined {
    const built = statSync(LOCAL_DAEMON).mtimeMs;
    const newer = DAEMON_SOURCES.flatMap(filesIn).find((file) => statSync(file).mtimeMs > built);
    return newer === undefined ? undefined : `${LOCAL_DAEMON} is older than ${newer}: run pnpm build:daemon`;
}

function filesIn(path: string): readonly string[] {
    if (!statSync(path).isDirectory()) {
        return [path];
    }
    return readdirSync(path, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name));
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
 * otherwise connect again and start the daemon anew. On macOS it boots out its temporary LaunchAgent and ends its
 * processes; on Windows the bundled `trcd.exe bootstrap` removes it as Remove daemon does, its Run value included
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
        const label = `dev.trc.trcd-${createHash('sha256').update(root).digest('hex').slice(0, 8)}`;
        spawnSync('launchctl', ['bootout', `gui/${uid}/${label}`]);
        spawnSync('pkill', ['-KILL', '-f', `${root}/versions/`]);
    }
    rmSync(dirname(root), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}

/**
 * Starts the test build with This computer installing in `local`'s scratch TRC home, without waiting for it; it
 * refuses a stale bundled daemon ({@link staleLocalDaemon}).
 */
export async function startLocal(local: ScratchLocal, args: readonly string[] = []): Promise<ElectronApplication> {
    const stale = staleLocalDaemon();
    if (stale !== undefined) {
        throw new Error(stale);
    }
    skipFirstQuitNotice(local.trcHome);
    const app = await launchApp(args, { TRC_HOME: local.trcHome, TRC_TEST_LOCAL_HOME: local.localHome });
    open.add(app);
    app.on('close', () => open.delete(app));
    return app;
}

/** Launches the test build with This computer installing in `local`'s scratch TRC home, once it is connected. */
export async function launchLocal(
    local: ScratchLocal,
    args: readonly string[] = [],
): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
    const app = await startLocal(local, args);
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

/** A command line for This computer's default shell: sh's on macOS, PowerShell's on Windows. */
export function localCommand(commands: { readonly sh: string; readonly powershell: string }): string {
    return windows ? commands.powershell : commands.sh;
}

/** Opens a local session, has its shell print its PID, and returns it. */
export async function localShell(window: Page): Promise<number> {
    await window.getByRole('button', { name: 'New session on This computer' }).click();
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
