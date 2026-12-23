/**
 * Checks a packaged Terminal Remote Control.app before it ships (ST-20, SEC-01, SEC-04.2, P-11, P-14): the ad-hoc
 * signature, the fuses, no test seam in the bundle, the third-party notices, the bundled daemons against their manifest, and that the app,
 * launched in the background with every debugging switch, opens no listening TCP socket and no UDP socket. On Windows
 * it checks a zip, the installer or an unpacked app instead (`verify-windows.ts`, P-87), and on Linux an AppImage, a
 * deb, an rpm or the installed command (`verify-linux.ts`, P-118). Run
 * `pnpm verify:artifact <path>`.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
    DAEMON_PLATFORMS,
    expectedFuses,
    fuseProblems,
    manifestProblems,
    seamProblems,
    signatureProblems,
} from './checks.ts';
import { bundleText, daemonFiles, fuseStates, run } from './package-files.ts';
import { LAUNCH_TIMEOUT_MS, processTree, rendererStarted, SETTLE_MS, sockets } from './unix-launch.ts';
import { verifyLinuxArtifact } from './verify-linux.ts';
import { verifyWindowsArtifact } from './verify-windows.ts';

const ROOT = resolve(import.meta.dirname, '../..');

/** Every problem the packaged app has; none means it may ship. */
export async function verifyArtifact(app: string): Promise<readonly string[]> {
    const builderYaml = readFileSync(join(ROOT, 'apps/desktop/electron-builder.yml'), 'utf8');
    const resources = join(app, 'Contents/Resources');
    return [
        ...signatureProblems(run('codesign', ['-dv', app]).output),
        ...verifySignature(app),
        ...fuseProblems(await fuseStates(app), expectedFuses(builderYaml)),
        ...seamProblems(bundleText(resources)),
        ...manifestProblems(
            readFileSync(join(resources, 'daemon/manifest.json'), 'utf8'),
            daemonFiles(resources, DAEMON_PLATFORMS),
            plist(app, 'CFBundleShortVersionString'),
        ),
        ...(existsSync(join(resources, 'notices/THIRD_PARTY_NOTICES.txt'))
            ? []
            : ['the third-party notices are missing']),
        ...(await launchProblems(app)),
    ];
}

function verifySignature(app: string): readonly string[] {
    const result = run('codesign', ['--verify', '--deep', '--strict', app]);
    return result.status === 0 ? [] : [`the signature does not verify: ${result.output}`];
}

async function launchProblems(app: string): Promise<readonly string[]> {
    const scratch = mkdtempSync(join(tmpdir(), 'trc-verify-'));
    const profile = join(scratch, 'profile');
    const debugging = ['--remote-debugging-port=0', '--inspect=0', '--inspect-brk=0'];
    run('open', [
        '-g',
        '-n',
        '--env',
        `TRC_HOME=${join(scratch, 'home')}`,
        '-a',
        app,
        '--args',
        `--user-data-dir=${profile}`,
        ...debugging,
    ]);
    try {
        const pid = await rendererStarted(profile);
        if (pid === undefined) {
            return [`the app showed no window within ${LAUNCH_TIMEOUT_MS / 1_000} s`];
        }
        await delay(SETTLE_MS);
        if (run('kill', ['-0', String(pid)]).status !== 0) {
            return ['the app exited right after launch'];
        }
        return sockets(processTree(pid));
    } finally {
        run('pkill', ['-TERM', '-f', '--', `--user-data-dir=${profile}`]);
        await delay(2_000);
        rmSync(scratch, { recursive: true, force: true });
    }
}

function plist(app: string, key: string): string {
    return run('plutil', ['-extract', key, 'raw', join(app, 'Contents/Info.plist')]).output;
}

if (import.meta.main) {
    const [app] = process.argv.slice(2);
    if (app === undefined) {
        throw new Error(
            'usage: pnpm verify:artifact <the .app on macOS; a zip, -setup.exe or app folder on Windows; an AppImage, deb, rpm or the installed terminal-remote-control-desktop on Linux>',
        );
    }
    const verify =
        { win32: verifyWindowsArtifact, linux: verifyLinuxArtifact }[process.platform as string] ?? verifyArtifact;
    const problems = await verify(resolve(app));
    for (const problem of problems) {
        process.stderr.write(`✗ ${problem}\n`);
    }
    process.stdout.write(problems.length === 0 ? `✓ ${app} may ship\n` : '');
    process.exitCode = problems.length === 0 ? 0 : 1;
}
