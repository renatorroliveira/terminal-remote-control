import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentState, AuthProbes, IdentityProbe } from '../ssh/classify';
import type { EffectiveConfig, SshVersion } from '../ssh/client-checks';
import { parseEffectiveConfig, parseSshVersion } from '../ssh/client-checks';

/** The result of running a local tool. */
interface Ran {
    readonly code: number | 'missing' | 'failed';
    readonly stdout: string;
    readonly stderr: string;
}

type Environment = Readonly<Record<string, string | undefined>>;

const TOOL_TIMEOUT_MS = 10_000;
const VALID_UNTIL = /Valid: (?:from \S+ to|before) (\S+)/;

/** Expands a leading `~/`, or `~\` on Windows, to the home directory. */
export function expandHome(
    path: string,
    home: string = homedir(),
    platform: NodeJS.Platform = process.platform,
): string {
    const leading = path === '~' || path.startsWith('~/') || (platform === 'win32' && path.startsWith('~\\'));
    return leading ? join(home, path.slice(1)) : path;
}

/** The local OpenSSH version, `'missing'` when ssh is not installed, or `undefined` when it is not OpenSSH. */
export async function readSshVersion(
    ssh: string,
    env: Environment,
    signal?: AbortSignal,
): Promise<SshVersion | 'missing' | undefined> {
    const ran = await runTool(ssh, ['-V'], env, signal);
    return ran.code === 'missing' ? 'missing' : parseSshVersion(`${ran.stderr}${ran.stdout}`);
}

/** The effective settings from `ssh -G`, or `undefined` when ssh refuses the configuration. */
export async function readEffectiveConfig(
    ssh: string,
    args: readonly string[],
    env: Environment,
    signal?: AbortSignal,
): Promise<EffectiveConfig | undefined> {
    const ran = await runTool(ssh, args, env, signal);
    return ran.code === 0 ? parseEffectiveConfig(ran.stdout) : undefined;
}

/**
 * Local checks that explain a refused key, with `ssh-add` and `ssh-keygen` next to `ssh` and named as it is, with
 * `.exe` on Windows (US-1.3.1). They end when `signal` aborts.
 */
export function createAuthProbes(toolDir: string, env: Environment, suffix = '', signal?: AbortSignal): AuthProbes {
    const sshAdd = join(toolDir, `ssh-add${suffix}`);
    const sshKeygen = join(toolDir, `ssh-keygen${suffix}`);
    const run = (program: string, args: readonly string[]): Promise<Ran> => runTool(program, args, env, signal);
    return {
        agent: async () => agentState((await run(sshAdd, ['-l'])).code, suffix, env),
        agentKeys: async () => {
            const ran = await run(sshAdd, ['-L']);
            return ran.code === 0 ? ran.stdout.split(/\r?\n/).filter((line) => line !== '') : [];
        },
        identity: (path) => probeIdentity(expandHome(path), (args) => run(sshKeygen, args)),
        certificateExpired: async (path) => {
            const ran = await run(sshKeygen, ['-L', '-f', expandHome(path)]);
            const until = VALID_UNTIL.exec(ran.stdout)?.[1];
            return ran.code === 0 && until !== undefined && new Date(until).getTime() < Date.now();
        },
    };
}

/**
 * What `ssh-add -l`'s exit code says: on Windows, where `.exe` names the tools, no agent with no `SSH_AUTH_SOCK` means
 * the OpenSSH Authentication Agent service is not running, which Windows ships disabled (P-89).
 */
export function agentState(code: Ran['code'], suffix: string, env: Environment): AgentState {
    if (code === 0) {
        return 'loaded';
    }
    if (code === 1) {
        return 'empty';
    }
    return suffix === '.exe' && env['SSH_AUTH_SOCK'] === undefined ? 'windows-agent-off' : 'none';
}

async function probeIdentity(
    path: string,
    sshKeygen: (args: readonly string[]) => Promise<Ran>,
): Promise<IdentityProbe> {
    const exists = await stat(path).then(
        (found) => found.isFile(),
        () => false,
    );
    if (!exists) {
        return { exists: false, encrypted: false, publicKey: undefined };
    }
    const derived = await sshKeygen(['-y', '-P', '', '-f', path]);
    const sidecar = await readFile(`${path}.pub`, 'utf8').catch(() => undefined);
    const publicKey = firstTwoFields(sidecar ?? (derived.code === 0 ? derived.stdout : ''));
    return { exists: true, encrypted: derived.code !== 0, publicKey };
}

function firstTwoFields(text: string): string | undefined {
    const [type, key] = text.trim().split(/\s+/);
    return type !== undefined && key !== undefined && type !== '' ? `${type} ${key}` : undefined;
}

/**
 * Runs a tool hidden, as on Windows a console program the app starts would otherwise open a console window (S9). An
 * aborted `signal` ends it, or keeps it from starting.
 */
function runTool(program: string, args: readonly string[], env: Environment, signal?: AbortSignal): Promise<Ran> {
    if (signal?.aborted === true) {
        return Promise.resolve({ code: 'failed', stdout: '', stderr: '' });
    }
    return new Promise((resolve) => {
        const stop = signal === undefined ? {} : { signal };
        const options = { env, encoding: 'utf8', timeout: TOOL_TIMEOUT_MS, windowsHide: true, ...stop } as const;
        execFile(program, [...args], options, (error, stdout, stderr) => {
            resolve({ code: exitCode(error), stdout, stderr });
        });
    });
}

function exitCode(error: (Error & { code?: unknown }) | null): Ran['code'] {
    if (error === null) {
        return 0;
    }
    if (error.code === 'ENOENT') {
        return 'missing';
    }
    return typeof error.code === 'number' ? error.code : 'failed';
}
