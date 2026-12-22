/** Finds a launched app's processes and their sockets on macOS and Linux, with `ps`, `pgrep` and `lsof`. */
import { setTimeout as delay } from 'node:timers/promises';
import { descendants, listenerProblems, lsofVisibilityProblems } from './checks.ts';
import { run } from './package-files.ts';

/** How long an app may take to show its window. */
export const LAUNCH_TIMEOUT_MS = 30_000;
/** How long a launched app settles before its sockets are listed. */
export const SETTLE_MS = 3_000;

/** The app's main process, found by its own profile folder, once its window's renderer runs. */
export async function rendererStarted(profile: string): Promise<number | undefined> {
    for (let waited = 0; waited < LAUNCH_TIMEOUT_MS; waited += 500) {
        const pid = mainProcesses(profile).find((candidate) => commandsOf(candidate).includes('--type=renderer'));
        if (pid !== undefined) {
            return pid;
        }
        await delay(500);
    }
    return undefined;
}

/** `pid` and every process it started. */
export function processTree(pid: number): readonly number[] {
    return descendants(run('ps', ['-A', '-o', 'pid=,ppid=']).stdout, pid);
}

/** Every listening TCP socket and UDP socket of `pids`, whose first must be a process `lsof` can see (SEC-01). */
export function sockets(pids: readonly number[]): readonly string[] {
    const list = pids.join(',');
    const main = pids[0] ?? 0;
    return [
        ...lsofVisibilityProblems(run('lsof', ['-nPw', '-a', '-p', String(main), '-d', 'cwd', '-F', 'n']), main),
        ...listenerProblems(run('lsof', ['-nPw', '-a', '-p', list, '-iTCP', '-sTCP:LISTEN', '-F', 'pcn'])),
        ...listenerProblems(run('lsof', ['-nPw', '-a', '-p', list, '-iUDP', '-F', 'pcn'])),
    ];
}

/** The processes started with the profile folder that are not Chromium's own; an AppImage's runtime is one too. */
function mainProcesses(profile: string): readonly number[] {
    return run('pgrep', [process.platform === 'darwin' ? '-lf' : '-af', '--', `--user-data-dir=${profile}`])
        .stdout.split('\n')
        .filter((line) => line.trim() !== '' && !line.includes('--type='))
        .map((line) => Number.parseInt(line, 10));
}

/** The command lines of `pid` and every process it started. */
function commandsOf(pid: number): string {
    return run('ps', ['-o', 'command=', '-p', processTree(pid).join(',')]).stdout;
}
