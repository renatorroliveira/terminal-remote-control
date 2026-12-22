/**
 * Runs a command in a desktop of its own on Linux: its own X display (Xvfb), session bus, runtime folder and settings,
 * all gone when the command ends. Wayland lets no app open unseen, so GUI tests run here instead of on the
 * developer's desktop (D-27), whose settings and accessibility bus they then cannot reach either: a session bus alone
 * is not enough, as dconf follows `XDG_CONFIG_HOME` and the accessibility bus's socket `XDG_RUNTIME_DIR`. On other
 * systems, where test windows open unseen, it runs the command as it is, so one script serves every OS.
 * Run as `node tools/private-desktop/private-desktop.ts <command> [arguments…]`.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { accessSync, constants, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { Readable } from 'node:stream';

type Environment = Readonly<Record<string, string | undefined>>;

/** The scratch folders a private desktop uses instead of the user's. */
export interface DesktopFolders {
    readonly config: string;
    readonly data: string;
    readonly state: string;
    readonly runtime: string;
}

const PROGRAMS = ['Xvfb', 'dbus-run-session'] as const;
const MARKER = 'TRC_PRIVATE_DESKTOP';
/** What leads to the desktop a command was started from. */
const DESKTOP_VARIABLE =
    /^(DISPLAY|WAYLAND_|XAUTHORITY|DBUS_|SESSION_MANAGER|AT_SPI_|XDG_(?!CACHE_HOME$)|DESKTOP_|KDE_|GNOME_|GTK_|QT_)/;
const SCREEN = '1600x1000x24';

/** The programs a private desktop needs that `available` does not find. */
export function missingPrograms(available: (program: string) => boolean = onPath): readonly string[] {
    return PROGRAMS.filter((program) => !available(program));
}

/** `env` without anything that leads to its desktop, and with the private desktop's display, folders and marker. */
export function privateEnvironment(
    env: Environment,
    folders: DesktopFolders,
    display: string,
    marker: string,
): Record<string, string | undefined> {
    return {
        ...Object.fromEntries(Object.entries(env).filter(([name]) => !DESKTOP_VARIABLE.test(name))),
        DISPLAY: display,
        XDG_CONFIG_HOME: folders.config,
        XDG_DATA_HOME: folders.data,
        XDG_STATE_HOME: folders.state,
        XDG_RUNTIME_DIR: folders.runtime,
        XDG_SESSION_TYPE: 'x11',
        GSETTINGS_BACKEND: 'memory',
        [MARKER]: marker,
    };
}

/** Runs `command` in a private desktop and returns its exit status. */
export async function runInPrivateDesktop(command: readonly string[]): Promise<number> {
    const root = mkdtempSync('/tmp/trc-desktop-');
    const folders = scratchFolders(root);
    const server = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', SCREEN, '-nolisten', 'tcp'], {
        env: { PATH: process.env['PATH'], [MARKER]: root },
        stdio: ['ignore', 'ignore', 'ignore', 'pipe'],
    });
    try {
        const env = privateEnvironment(process.env, folders, await displayOf(server), root);
        const child = spawn('dbus-run-session', ['--', ...command], { env, stdio: 'inherit' });
        const [status] = (await once(child, 'exit')) as [number | null];
        return status ?? 1;
    } finally {
        endProcessesOf(root);
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
}

function scratchFolders(root: string): DesktopFolders {
    const folders = {
        config: join(root, 'config'),
        data: join(root, 'data'),
        state: join(root, 'state'),
        runtime: join(root, 'run'),
    };
    for (const folder of Object.values(folders)) {
        mkdirSync(folder, { mode: 0o700 });
    }
    return folders;
}

async function displayOf(server: ChildProcess): Promise<string> {
    const numbers = server.stdio[3] as Readable;
    const ended = once(server, 'exit').then(() => {
        throw new Error('Xvfb ended before it had a display');
    });
    const [chunk] = (await Promise.race([once(numbers, 'data'), ended])) as [Buffer];
    return `:${chunk.toString().trim()}`;
}

/** Runs `command` on the desktop it was started from and returns its exit status. */
async function runHere(command: readonly string[]): Promise<number> {
    const [program = '', ...args] = command;
    const child = spawn(program, args, { stdio: 'inherit', windowsHide: true });
    const [status] = (await once(child, 'exit')) as [number | null];
    return status ?? 1;
}

/** Ends what the private desktop started, services its bus activated included, which outlive the bus. */
function endProcessesOf(marker: string): void {
    for (const pid of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
        if (Number(pid) !== process.pid && environmentOf(pid).includes(`${MARKER}=${marker}`)) {
            end(Number(pid));
        }
    }
}

function environmentOf(pid: string): readonly string[] {
    try {
        return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');
    } catch {
        return [];
    }
}

function end(pid: number): void {
    try {
        process.kill(pid, 'SIGKILL');
    } catch {
        return;
    }
}

function onPath(program: string): boolean {
    return (process.env['PATH'] ?? '').split(delimiter).some((folder) => {
        try {
            accessSync(join(folder, program), constants.X_OK);
            return true;
        } catch {
            return false;
        }
    });
}

if (import.meta.main) {
    const command = process.argv.slice(2);
    const missing = process.platform === 'linux' ? missingPrograms() : [];
    if (command.length === 0) {
        process.stderr.write('usage: private-desktop.ts <command> [arguments…]\n');
        process.exitCode = 64;
    } else if (process.platform !== 'linux') {
        process.exitCode = await runHere(command);
    } else if (missing.length > 0) {
        process.stderr.write(`install ${missing.join(' and ')} to run GUI tests in a private desktop\n`);
        process.exitCode = 1;
    } else {
        process.exitCode = await runInPrivateDesktop(command);
    }
}
