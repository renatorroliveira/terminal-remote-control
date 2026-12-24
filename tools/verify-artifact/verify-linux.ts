import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DAEMON_PLATFORMS, expectedFuses, fuseProblems, manifestProblems, seamProblems } from './checks.ts';
import { appImageLeaks, DESKTOP_ID, desktopEntryProblems, EXECUTABLE, elfMachine } from './linux-checks.ts';
import { bundleText, daemonFiles, fuseStates, run } from './package-files.ts';
import { LAUNCH_TIMEOUT_MS, processTree, rendererStarted, SETTLE_MS, sockets } from './unix-launch.ts';
import { asarPackageVersion } from './windows-checks.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const INSTALLED = '/opt/Terminal Remote Control';
/** Where the package's install script finds the profile Ubuntu 24.04 and later ask for (P-124). */
const APPARMOR_PROFILE = 'resources/apparmor-profile';
/** Two of the guide's man pages: the command's, and the one that lists the others (P-153). */
const MAN_PAGES = [`man1/${EXECUTABLE}.1`, 'man7/terminal-remote-control.7'] as const;
/** What the app says when it refuses to run without its sandbox (`src/main/strings.ts`, P-124). */
const REFUSAL = 'cannot run safely here';

/**
 * Every problem a Linux package has, so none means it may ship (P-118, SEC-01, SEC-04.2, SEC-07). A deb and an rpm are
 * unpacked, and checked for the app's own files, the desktop entry, the icons, the man pages and the AppArmor profile. An AppImage is
 * unpacked and checked too, must refuse `--no-sandbox` (P-124), and then runs, or refuses by itself where the system
 * blocks user namespaces. Any other path is the installed app's command, which is checked where it is and runs.
 * Launched with every debugging switch, the app must start This computer's daemon (US-7.2) while none of its processes
 * or the daemon's listens on TCP or holds a UDP socket. Run it in a private desktop, whose folders keep the daemon out
 * of the user's own services.
 */
export async function verifyLinuxArtifact(target: string): Promise<readonly string[]> {
    if (process.env['TRC_PRIVATE_DESKTOP'] === undefined) {
        return ['run it through pnpm verify:artifact, which gives it a private desktop'];
    }
    const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'trc-verify-')));
    try {
        if (/\.(deb|rpm)$/.test(target)) {
            return await packageProblems(target, scratch);
        }
        return target.endsWith('.AppImage')
            ? await appImageProblems(target, scratch)
            : await installedProblems(target, scratch);
    } finally {
        rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    }
}

async function packageProblems(target: string, scratch: string): Promise<readonly string[]> {
    const unpacked = unpackPackage(target, scratch);
    if (unpacked !== undefined) {
        return [unpacked];
    }
    return [
        ...(await appProblems(join(scratch, INSTALLED))),
        ...desktopEntryProblems(
            textOf(join(scratch, 'usr/share/applications', `${DESKTOP_ID}.desktop`)),
            `"${INSTALLED}/${EXECUTABLE}"`,
        ),
        ...missingFrom(scratch, [
            `usr/share/icons/hicolor/256x256/apps/${EXECUTABLE}.png`,
            ...MAN_PAGES.map((page) => `usr/share/man/${page}.gz`),
            join(INSTALLED, APPARMOR_PROFILE),
        ]),
        ...setUserIdProblems(scratch),
    ];
}

/** Unpacks a deb's data with bsdtar, or an rpm with rpm's own tool, into `folder`; returns what went wrong. */
function unpackPackage(target: string, folder: string): string | undefined {
    const command = target.endsWith('.deb')
        ? 'bsdtar -xOf "$1" "data.tar.*" | bsdtar -xf - -C "$2"'
        : 'cd "$2" && rpm2cpio "$1" | cpio -idm --quiet';
    const unpacked = run('sh', ['-c', command, 'sh', target, folder]);
    return unpacked.status === 0 ? undefined : `the package did not unpack: ${unpacked.output}`;
}

async function appImageProblems(target: string, scratch: string): Promise<readonly string[]> {
    const unpacked = spawnSync(target, ['--appimage-extract'], { cwd: scratch, encoding: 'utf8' });
    const folder = join(scratch, 'squashfs-root');
    if (unpacked.status !== 0) {
        return [`the AppImage did not unpack: ${unpacked.stderr}`];
    }
    const sandboxed = run('unshare', ['-Ur', 'true']).status === 0;
    process.stdout.write(`user namespaces are ${sandboxed ? 'allowed, so the AppImage runs' : 'blocked'}\n`);
    return [
        ...(await appProblems(folder)),
        ...desktopEntryProblems(textOf(join(folder, `${DESKTOP_ID}.desktop`)), 'AppRun'),
        ...(await refusalProblems(target, scratch, ['--no-sandbox'])),
        ...(await (sandboxed ? launchProblems(target, folder, scratch) : refusalProblems(target, scratch, []))),
    ];
}

async function installedProblems(command: string, scratch: string): Promise<readonly string[]> {
    if (!existsSync(command)) {
        return [`${command} is missing`];
    }
    const folder = dirname(realpathSync(command));
    return [
        ...(await appProblems(folder)),
        ...setUserIdProblems(folder),
        ...(await launchProblems(command, folder, scratch)),
    ];
}

/** The files under `folder` that run as another user, which neither a package nor its install script may make. */
function setUserIdProblems(folder: string): readonly string[] {
    const found = run('find', [folder, '-perm', '/6000']).stdout.trim();
    return found === '' ? [] : [`it holds set-user-ID files: ${found}`];
}

/** What is wrong with the app's own files: its fuses, a test seam, its notices and its daemons. */
async function appProblems(folder: string): Promise<readonly string[]> {
    const executable = join(folder, EXECUTABLE);
    const resources = join(folder, 'resources');
    if (!existsSync(executable)) {
        return [`${executable} is missing`];
    }
    const arch = elfMachine(readFileSync(executable));
    const builderYaml = readFileSync(join(ROOT, 'apps/desktop/electron-builder.yml'), 'utf8');
    const own = join(resources, 'daemon', `linux-${arch}`, 'trcd');
    return [
        ...(arch === undefined ? [`${EXECUTABLE} is not an x64 or arm64 Linux program`] : []),
        ...(existsSync(own) && elfMachine(readFileSync(own)) !== arch ? [`${own} is not built for ${arch}`] : []),
        ...fuseProblems(await fuseStates(executable), expectedFuses(builderYaml)),
        ...seamProblems(bundleText(resources)),
        ...manifestProblems(
            readFileSync(join(resources, 'daemon/manifest.json'), 'utf8'),
            daemonFiles(resources, bundledPlatforms()),
            asarPackageVersion(readFileSync(join(resources, 'app.asar'))) ?? 'with no version',
            bundledPlatforms(),
        ),
        ...missingFrom(resources, ['notices/THIRD_PARTY_NOTICES.txt', 'docs/index.html', 'bin/bootstrap.sh']),
    ];
}

/** The daemons the package must hold: every one in a release, and what Linux can build in CI's own check. */
function bundledPlatforms(): readonly string[] {
    return process.env['TRC_VERIFY_LINUX_DAEMONS_ONLY'] === '1'
        ? DAEMON_PLATFORMS.filter((platform) => platform.startsWith('linux-'))
        : DAEMON_PLATFORMS;
}

/** Starts the app without its sandbox, which it must refuse, saying why, before it connects anything (P-124). */
async function refusalProblems(target: string, scratch: string, args: readonly string[]): Promise<readonly string[]> {
    const profile = join(scratch, 'refused');
    const home = join(scratch, 'refused-home');
    const app = spawn(target, [`--user-data-dir=${profile}`, ...args], {
        env: { ...process.env, TRC_HOME: home },
        detached: true,
        stdio: ['ignore', 'ignore', 'pipe'],
    });
    let said = '';
    app.stderr.on('data', (chunk: Buffer) => {
        said += chunk.toString();
    });
    try {
        for (let waited = 0; waited < LAUNCH_TIMEOUT_MS && !said.includes(REFUSAL); waited += 250) {
            await delay(250);
        }
        await delay(SETTLE_MS);
        return [
            ...(said.includes(REFUSAL) ? [] : [`the app did not refuse to run without its sandbox: ${said}`]),
            ...(existsSync(home) ? ['the app started all the same without its sandbox'] : []),
        ];
    } finally {
        await endApp(profile);
    }
}

/** Launches the app with a scratch TRC home, and removes the daemon it starts as Remove daemon does (US-3.3.3). */
async function launchProblems(program: string, folder: string, scratch: string): Promise<readonly string[]> {
    const profile = join(scratch, 'profile');
    const home = join(scratch, 'home');
    mkdirSync(home, { mode: 0o700 });
    const debugging = ['--remote-debugging-port=0', '--inspect=0', '--inspect-brk=0'];
    spawn(program, [`--user-data-dir=${profile}`, ...debugging], {
        env: { ...process.env, TRC_HOME: home },
        detached: true,
        stdio: 'ignore',
    }).unref();
    let problems: readonly string[] = [];
    try {
        problems = await runningProblems(profile, home);
    } finally {
        await endApp(profile);
        problems = [...problems, ...(await removeLocalDaemon(join(folder, 'resources/bin/bootstrap.sh'), home))];
    }
    return problems;
}

async function runningProblems(profile: string, home: string): Promise<readonly string[]> {
    const main = await rendererStarted(profile);
    if (main === undefined) {
        return [`the app showed no window within ${LAUNCH_TIMEOUT_MS / 1_000} s`];
    }
    const daemon = await daemonStarted(home);
    if (daemon.length === 0) {
        return [`the app started no daemon for This computer within ${LAUNCH_TIMEOUT_MS / 1_000} s`];
    }
    await delay(SETTLE_MS);
    if (!existsSync(`/proc/${main}`)) {
        return ['the app exited right after launch'];
    }
    const leaks = daemon.flatMap((pid) => appImageLeaks(textOf(`/proc/${pid}/environ`) ?? ''));
    return [
        ...sockets([...processTree(main), ...daemonProcesses(home)]),
        ...[...new Set(leaks)].map((name) => `the daemon inherits ${name} from the AppImage`),
    ];
}

/** The processes of the daemon installed in `home`, which run outside the app's process tree. */
function daemonProcesses(home: string): readonly number[] {
    const lines = run('pgrep', ['-f', '--', `${home}/versions/`]).stdout.split('\n');
    return lines.filter((line) => line.trim() !== '').map(Number);
}

async function daemonStarted(home: string): Promise<readonly number[]> {
    for (let waited = 0; waited < LAUNCH_TIMEOUT_MS; waited += 500) {
        const found = daemonProcesses(home);
        if (found.length > 0) {
            return found;
        }
        await delay(500);
    }
    return [];
}

/**
 * Removes the daemon with the bootstrap script, as Remove daemon does. The command waits for the script's greeting, as
 * the app's do: some shells read ahead, and would take one sent with the script for a line of it.
 */
async function removeLocalDaemon(script: string, root: string): Promise<readonly string[]> {
    const shell = spawn('/bin/sh', ['-s'], { env: { ...process.env, TRC_LOCAL: '1' }, timeout: 60_000 });
    let said = '';
    let asked = false;
    const hear = (chunk: Buffer): void => {
        said += chunk.toString();
        if (!asked && /^c0ffee HELLO.*\n/m.test(said)) {
            asked = true;
            shell.stdin.end('REMOVE\nEXIT\n');
        }
    };
    shell.stdout.on('data', hear);
    shell.stderr.on('data', hear);
    shell.stdin.write(`TRC_NONCE='c0ffee'\nTRC_ROOT='${root}'\n${readFileSync(script, 'utf8')}`);
    await once(shell, 'close');
    const left = daemonProcesses(root);
    return /^c0ffee REMOVED/m.test(said) && left.length === 0
        ? []
        : [`removing This computer's daemon failed, leaving ${left.length} processes: ${said}`];
}

/** Ends every process of the app started with `profile`, and waits until an AppImage's mount is free. */
async function endApp(profile: string): Promise<void> {
    for (const signal of ['-TERM', '-KILL']) {
        run('pkill', [signal, '-f', '--', `--user-data-dir=${profile}`]);
        await delay(2_000);
    }
}

function missingFrom(folder: string, files: readonly string[]): readonly string[] {
    return files.filter((file) => !existsSync(join(folder, file))).map((file) => `${file} is missing`);
}

function textOf(path: string): string | undefined {
    try {
        return readFileSync(path, 'utf8');
    } catch {
        return undefined;
    }
}
