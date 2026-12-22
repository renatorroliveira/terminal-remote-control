/**
 * Runs a command under GNOME Shell on Wayland in a container without a screen (P-132): what KDE and Xvfb on the
 * developer's computer cannot show, such as GNOME Magnifier following the terminal's caret. The container has no
 * network of its own, so the command reaches the test hosts on this computer, and sees the repository and the
 * toolchain where they are. Run as `node tools/test-hosts/desktop/gnome.ts <command> [arguments…]`, on Linux.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { dockerEnvironment, REPOSITORY } from '../hosts.ts';

const IMAGE = 'trc-test-desktop:latest';
const FOLDER = join(REPOSITORY, 'tools/test-hosts/desktop');

/** The arguments of `docker run`; Chromium's sandbox needs the user namespaces that Docker's seccomp profile blocks. */
export function runArguments(command: readonly string[], mounts: readonly string[], path: string): readonly string[] {
    return [
        'run',
        '--rm',
        '--network=host',
        '--security-opt=seccomp=unconfined',
        '--shm-size=1g',
        ...mounts.flatMap((folder) => ['-v', `${folder}:${folder}`]),
        '-w',
        REPOSITORY,
        '-e',
        `PATH=${path}`,
        IMAGE,
        join(FOLDER, 'gnome-session.sh'),
        ...command,
    ];
}

function docker(args: readonly string[]): number {
    return spawnSync('docker', args, { env: dockerEnvironment(), stdio: 'inherit' }).status ?? 1;
}

if (import.meta.main) {
    const command = process.argv.slice(2);
    if (process.platform !== 'linux' || command.length === 0) {
        process.stderr.write('usage, on Linux: gnome.ts <command> [arguments…]\n');
        process.exitCode = 64;
    } else {
        const node = join(process.execPath, '..');
        const outside = [node, join(homedir(), '.cache/ms-playwright')].filter(existsSync);
        process.exitCode =
            docker(['build', '-q', '-t', IMAGE, FOLDER]) ||
            docker(runArguments(command, [REPOSITORY, ...outside], `${node}:/usr/local/bin:/usr/bin:/bin`));
    }
}
