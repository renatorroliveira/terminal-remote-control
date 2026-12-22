/**
 * Builds the daemon's tests for Linux musl and runs every test binary as root in Ubuntu, Alpine and Rocky containers,
 * so the Linux-only and other-user checks run too; then the systemd tests in the systemd test hosts that run, as their
 * user, over ssh, as only a login gives a user without lingering a systemd instance (P-128); then each bundled Linux
 * daemon's `--version`. Extra arguments go to each test binary. Run `pnpm test:daemon` (D-69).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import native, { join, type posix } from 'node:path';
import { dockerEnvironment, REPOSITORY } from './hosts.ts';

/** The images the tests run in. */
export const IMAGES: readonly string[] = ['ubuntu:24.04', 'alpine:3.23', 'rockylinux/rockylinux:9'];

/** What each image must have, by the variable that has its tests fail rather than skip without it. */
const EXPECTED = [
    ['ubuntu', 'TRC_TEST_EXPECT_PWSH'],
    ['alpine', 'TRC_TEST_EXPECT_OPENRC'],
] as const;

/** Where the container sees the repository's `target` folder. */
const TARGET_MOUNT = '/target';
const BUNDLES = [
    ['linux-x64', 'amd64'],
    ['linux-arm64', 'arm64'],
] as const;

/** The musl target matching this machine's architecture, which the local containers run natively. */
export function muslTarget(arch: string = process.arch): string {
    if (arch === 'arm64') {
        return 'aarch64-unknown-linux-musl';
    }
    if (arch === 'x64') {
        return 'x86_64-unknown-linux-musl';
    }
    throw new Error(`rust-tests: unsupported architecture ${arch}`);
}

/** The test executables in cargo's `--message-format=json` output. */
export function testExecutables(cargoJson: string): readonly string[] {
    return cargoJson
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map(
            (line) => JSON.parse(line) as { reason?: string; executable?: string | null; profile?: { test?: boolean } },
        )
        .filter((message) => message.reason === 'compiler-artifact' && message.profile?.test === true)
        .flatMap((message) => (typeof message.executable === 'string' ? [message.executable] : []));
}

/** A binary under `target` as the container sees it, through {@link TARGET_MOUNT}, with this OS's path rules. */
export function containerPath(binary: string, target: string, paths: Pick<typeof posix, 'relative'> = native): string {
    return `${TARGET_MOUNT}/${paths.relative(target, binary).replaceAll('\\', '/')}`;
}

/** The PowerShell release the Ubuntu image adds, and the SHA-256 of its tarball for each architecture (US-6.3.1). */
export const PWSH = {
    version: '7.6.10',
    sha256: {
        x86_64: 'e261cabc91c78a9afe8d1e5f24731ab0d38204735ab2ec94b0af55102652e10d',
        aarch64: '439432cdecf4418413b9a8f547e3ab4d9b40e8e4258913ec3d15fc92c67a9235',
    },
} as const;

/**
 * The shell commands that install {@link PWSH} on Ubuntu: the release tarball of the image's architecture, checked
 * against its pinned SHA-256, as `/usr/bin/pwsh` listed in `/etc/shells`, where the daemon finds shells.
 */
function installPwsh(): string {
    const base = `https://github.com/PowerShell/PowerShell/releases/download/v${PWSH.version}`;
    return [
        'case "$(uname -m)" in',
        `x86_64) arch=x64; sum=${PWSH.sha256.x86_64};;`,
        `aarch64) arch=arm64; sum=${PWSH.sha256.aarch64};;`,
        'esac',
        `&& curl -fsSL --proto '=https' -o /tmp/pwsh.tgz ${base}/powershell-${PWSH.version}-linux-$arch.tar.gz`,
        '&& echo "$sum  /tmp/pwsh.tgz" | sha256sum -c -',
        '&& mkdir -p /opt/microsoft/powershell/7 && tar -xzf /tmp/pwsh.tgz -C /opt/microsoft/powershell/7',
        '&& chmod +x /opt/microsoft/powershell/7/pwsh && ln -s /opt/microsoft/powershell/7/pwsh /usr/bin/pwsh',
        '&& echo /usr/bin/pwsh >> /etc/shells && rm /tmp/pwsh.tgz',
    ].join(' ');
}

/**
 * The Dockerfile line that adds the shells TRC integrates (US-5.1), with PowerShell on Ubuntu (US-6.3.1), and OpenRC on
 * Alpine for the core's user service (US-7.2.1); docker
 * keeps the layer for later runs.
 */
export function shellsFor(image: string): string {
    if (image.startsWith('ubuntu')) {
        return [
            'RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends',
            'zsh fish curl ca-certificates libicu74 && rm -rf /var/lib/apt/lists/* &&',
            installPwsh(),
        ].join(' ');
    }
    if (image.startsWith('alpine')) {
        return 'RUN apk add --no-cache bash zsh fish openrc';
    }
    return 'RUN dnf install -y --setopt=install_weak_deps=False zsh && dnf clean all';
}

/** The `sh -c` script that runs every binary in a container, stopping at the first failure. */
export function runScript(binaries: readonly string[]): string {
    return [
        'cd /tmp',
        `for binary in ${binaries.map((binary) => `'${binary}'`).join(' ')}; do`,
        '    "$binary" --test-threads=8 "$@" >/tmp/out 2>&1 || { cat /tmp/out; exit 1; }',
        '    printf "%s: %s\\n" "$(basename "$binary")" "$(grep "^test result" /tmp/out)"',
        'done',
    ].join('\n');
}

function say(line: string): void {
    process.stdout.write(`${line}\n`);
}

function run(program: string, args: readonly string[], input?: string): void {
    const stdin = input === undefined ? 'inherit' : 'pipe';
    const result = spawnSync(program, args, {
        env: dockerEnvironment(),
        stdio: [stdin, 'inherit', 'inherit'],
        input,
        windowsHide: true,
    });
    if (result.status !== 0) {
        throw new Error(`${program} ${args.slice(0, 2).join(' ')} failed`);
    }
}

function buildTests(target: string): readonly string[] {
    const cargoJson = execFileSync(
        'cargo',
        [
            'zigbuild',
            '--quiet',
            '--release',
            '--target',
            muslTarget(),
            '-p',
            'trcd',
            '--tests',
            '--message-format=json',
        ],
        {
            cwd: REPOSITORY,
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
            stdio: ['ignore', 'pipe', 'inherit'],
            windowsHide: true,
        },
    );
    return testExecutables(cargoJson).map((binary) => containerPath(binary, target));
}

function runInImages(target: string, binaries: readonly string[], extra: readonly string[]): void {
    for (const image of IMAGES) {
        say(`rust-tests: ${image}`);
        const tag = `trc-rust-tests-${image.replaceAll(/[:/]/g, '-')}`;
        run('docker', ['build', '-q', '-t', tag, '-'], `FROM ${image}\n${shellsFor(image)}\n`);
        const binary = `TRC_TEST_TRCD=${TARGET_MOUNT}/${muslTarget()}/release/trcd`;
        const mount = `${target}:${TARGET_MOUNT}:ro`;
        const expected = EXPECTED.find(([start]) => image.startsWith(start))?.[1];
        const expectations = expected === undefined ? [] : ['-e', `${expected}=1`];
        run('docker', [
            'run',
            '--rm',
            '-v',
            mount,
            '-e',
            binary,
            ...expectations,
            tag,
            'sh',
            '-c',
            runScript(binaries),
            'rust-tests',
            ...extra,
        ]);
    }
}

/** The systemd test hosts the systemd tests run in, by ssh alias. */
const SYSTEMD_HOSTS = ['trc-systemd', 'trc-systemd-linger'] as const;

/** The systemd tests among the test binaries, as cargo names them: `systemd-<hash>`. */
export function systemdTests(binaries: readonly string[]): string | undefined {
    return binaries.find((binary) => /\/systemd-[0-9a-f]+$/.test(binary));
}

function runUnderSystemd(target: string, binaries: readonly string[], extra: readonly string[]): void {
    const tests = systemdTests(binaries);
    if (tests === undefined) {
        throw new Error('rust-tests: cargo built no systemd tests');
    }
    const files = {
        test: join(target, tests.slice(TARGET_MOUNT.length)),
        trcd: join(target, muslTarget(), 'release/trcd'),
    };
    for (const alias of SYSTEMD_HOSTS) {
        const container = `trc-test-hosts-${alias.replace('trc-', '')}-1`;
        if (!isRunning(container)) {
            say(`rust-tests: ${alias} does not run, so the systemd tests skip it (node tools/test-hosts/up.ts)`);
            continue;
        }
        say(`rust-tests: ${alias}`);
        run('docker', ['cp', '-q', files.test, `${container}:/tmp/systemd-tests`]);
        run('docker', ['cp', '-q', files.trcd, `${container}:/tmp/trcd-under-test`]);
        run('docker', ['exec', container, 'chmod', '755', '/tmp/systemd-tests', '/tmp/trcd-under-test']);
        const environment = 'TRC_TEST_SYSTEMD=1 TRC_TEST_TRCD=/tmp/trcd-under-test';
        const command = [environment, '/tmp/systemd-tests', '--test-threads=1', ...extra].join(' ');
        run('ssh', [...sshArguments(), alias, command]);
    }
}

function sshArguments(): readonly string[] {
    const folder = join(REPOSITORY, 'tools/test-hosts/.run');
    const known = `UserKnownHostsFile=${join(folder, 'known_hosts.smoke')}`;
    return ['-F', join(folder, 'ssh_config'), '-o', 'BatchMode=yes', '-o', known];
}

function isRunning(container: string): boolean {
    const inspect = ['inspect', '--format', '{{.State.Running}}', container];
    const result = spawnSync('docker', inspect, { env: dockerEnvironment(), encoding: 'utf8', windowsHide: true });
    return result.stdout?.trim() === 'true';
}

/** Whether a container failed only because the engine cannot run programs of its architecture. */
export function cannotEmulate(errors: string): boolean {
    return /exec format error/i.test(errors);
}

function checkBundles(): void {
    for (const [platform, dockerPlatform] of BUNDLES) {
        const folder = join(REPOSITORY, 'apps/desktop/resources/daemon', platform);
        if (existsSync(join(folder, 'trcd'))) {
            checkBundle(platform, dockerPlatform, folder);
        }
    }
}

function checkBundle(platform: string, dockerPlatform: string, folder: string): void {
    const mount = ['--platform', `linux/${dockerPlatform}`, '-v', `${folder}:/d:ro`];
    const result = spawnSync('docker', ['run', '--rm', ...mount, 'alpine:3.23', '/d/trcd', '--version'], {
        env: dockerEnvironment(),
        encoding: 'utf8',
        windowsHide: true,
    });
    if (result.status === 0) {
        say(`rust-tests: bundled ${platform}: ${result.stdout.trim()}`);
    } else if (platform !== `linux-${process.arch}` && cannotEmulate(result.stderr)) {
        say(`rust-tests: bundled ${platform}: not run, as this Docker engine cannot run ${dockerPlatform} programs`);
    } else {
        throw new Error(`the bundled ${platform} daemon does not run: ${result.stderr.trim()}`);
    }
}

if (import.meta.main) {
    try {
        const target = join(REPOSITORY, 'target');
        const binaries = buildTests(target);
        const extra = process.argv.slice(2);
        runInImages(target, binaries, extra);
        runUnderSystemd(target, binaries, extra);
        checkBundles();
    } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    }
}
