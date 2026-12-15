import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ShellProfile } from '@trc/protocol';
import { afterAll, describe, expect, it } from 'vitest';
import { windowsTrcd } from '../../src/shared/windows-helper';
import { ECHO_ALLOWANCE_MS, ECHO_PERCENTILE, ECHO_SAMPLES } from './echo-target';
import {
    closeLiveHosts,
    connectLive,
    type LiveHost,
    type LiveSession,
    LOCAL_ALIAS,
    localInstallRoot,
    roundTrips,
} from './live-host';
import { percentile, record } from './stats';

/**
 * The NFRs on This computer on Windows (ST-92, US-6.2): its daemon installed from the bundled `trcd.exe` in a scratch
 * folder, measured with Windows' own process data, as the Linux and macOS suites measure theirs with `ps` and `/proc`.
 * Sessions that only idle or scale run cmd, which holds the least memory of the Windows shells, so the figures are
 * the daemon's own: each holder and the `OpenConsole.exe` it runs. Per session, NFR-09 counts private memory, as a
 * working set also counts the system DLL pages every Windows process maps and shares (P-115); both are recorded.
 */

const resources = resolve(import.meta.dirname, '../../resources');
const missing =
    process.platform !== 'win32'
        ? 'This computer on Windows runs only on Windows'
        : existsSync(windowsTrcd(resources, process.arch))
          ? undefined
          : 'build the daemons with pnpm build:daemon';
const SESSIONS = 100;
const STATE_TARGET_MS = 250;
const IDLE_SESSIONS = 10;
const IDLE_SECONDS = 10;
const MARKERS = 40;
let nextRequest = 1;

afterAll(() => {
    closeLiveHosts();
});

/** A process of the daemon: its ID, parent and command line. */
interface DaemonProcess {
    readonly pid: number;
    readonly ppid: number;
    readonly command: string;
}

function powershell(command: string): string {
    const program = join(
        process.env['SystemRoot'] ?? 'C:\\Windows',
        'System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    );
    return execFileSync(program, ['-NoProfile', '-NonInteractive', '-Command', command], {
        encoding: 'utf8',
        windowsHide: true,
    });
}

function rows(json: string): readonly Record<string, unknown>[] {
    const trimmed = json.trim();
    if (trimmed === '') {
        return [];
    }
    const parsed = JSON.parse(trimmed) as Record<string, unknown> | readonly Record<string, unknown>[];
    return Array.isArray(parsed) ? parsed : [parsed as Record<string, unknown>];
}

/** The processes running from the install of `host`: its core, its holders and their `OpenConsole.exe`. */
function daemonProcesses(host: LiveHost): readonly DaemonProcess[] {
    const versions = `${join(realpathSync.native(localInstallRoot(host.root)), 'versions')}\\`.toLowerCase();
    const json = powershell(
        'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress',
    );
    return rows(json)
        .map((row) => ({
            pid: Number(row['ProcessId']),
            ppid: Number(row['ParentProcessId']),
            command: typeof row['CommandLine'] === 'string' ? row['CommandLine'] : '',
        }))
        .filter((entry) => entry.command.toLowerCase().replace('\\\\?\\', '').includes(versions));
}

function roleOf(process: DaemonProcess): 'core' | 'holder' | 'console' | 'other' {
    const command = process.command.toLowerCase();
    if (command.includes('openconsole.exe')) {
        return 'console';
    }
    if (/trcd\.exe"? holder /.test(command)) {
        return 'holder';
    }
    return /trcd\.exe"? core$/.test(command.trim()) ? 'core' : 'other';
}

/** What a process uses: its working set and private memory, in MiB, and the CPU time it used, in milliseconds. */
interface Usage {
    /** Resident memory, as RSS counts it, every shared system DLL page included. */
    readonly mib: number;
    /** Memory no other process shares: what one more process costs (P-115). */
    readonly privateMib: number;
    readonly cpuMs: number;
}

function usage(pids: readonly number[]): ReadonlyMap<number, Usage> {
    const json = powershell(
        `Get-Process -Id ${pids.join(',')} | Select-Object Id,WorkingSet64,PrivateMemorySize64,@{n='Cpu';e={$_.TotalProcessorTime.TotalMilliseconds}} | ConvertTo-Json -Compress`,
    );
    const mib = (bytes: unknown): number => Number(bytes) / (1024 * 1024);
    return new Map(
        rows(json).map((row) => [
            Number(row['Id']),
            { mib: mib(row['WorkingSet64']), privateMib: mib(row['PrivateMemorySize64']), cpuMs: Number(row['Cpu']) },
        ]),
    );
}

function measureOf(sizes: ReadonlyMap<number, Usage>, pid: number, measure: (use: Usage) => number): number {
    const use = sizes.get(pid);
    return use === undefined ? 0 : measure(use);
}

async function profileOf(host: LiveHost, kind: ShellProfile['kind']): Promise<ShellProfile> {
    const requestId = nextRequest++;
    const { message } = await host.request(
        { type: 'listProfiles', requestId },
        'profiles',
        (reply) => reply.requestId === requestId,
    );
    const found = message.profiles.find((profile) => profile.kind === kind);
    if (found === undefined) {
        throw new Error(`This computer offers no ${kind} profile`);
    }
    return found;
}

async function cmdSession(host: LiveHost, cmd: ShellProfile): Promise<LiveSession> {
    const session = await host.session({ profileId: cmd.id, env: { PROMPT: 'trc-ready$G ' } });
    await session.next('trc-ready>');
    return session;
}

/** Times each typed letter until its echo arrives, then clears the line. */
async function echoTimes(session: LiveSession, samples: number): Promise<readonly number[]> {
    const times: number[] = [];
    for (let index = 0; index < samples; index += 1) {
        const letter = String.fromCharCode(97 + (index % 26));
        const arrived = session.next(letter);
        const sent = performance.now();
        session.type(letter);
        times.push((await arrived) - sent);
        await new Promise((done) => setTimeout(done, 20));
    }
    session.type('\u001b');
    return times;
}

/**
 * The memory one more session costs by `measure`: the largest holder with its `OpenConsole.exe`, plus the core's growth
 * since it idled, shared among the sessions.
 */
function perSessionMiB(
    processes: readonly DaemonProcess[],
    sizes: ReadonlyMap<number, Usage>,
    core: { readonly pid: number; readonly idle: Usage | undefined },
    measure: (use: Usage) => number,
): number {
    const sizeOf = (entry: DaemonProcess): number => measureOf(sizes, entry.pid, measure);
    const perHolder = processes
        .filter((entry) => roleOf(entry) === 'holder')
        .map((holder) => {
            const consoles = processes.filter((entry) => entry.ppid === holder.pid && roleOf(entry) === 'console');
            return sizeOf(holder) + consoles.map(sizeOf).reduce((sum, size) => sum + size, 0);
        });
    const idle = core.idle === undefined ? 0 : measure(core.idle);
    return Math.max(...perHolder) + (measureOf(sizes, core.pid, measure) - idle) / IDLE_SESSIONS;
}

function recordIdle(idleMiB: number, idleCpu: number): void {
    record({
        id: 'NFR-09',
        what: 'This computer (Windows): idle core, no sessions: working set',
        value: idleMiB,
        unit: 'MiB',
        target: '≤ 30 MB',
    });
    record({
        id: 'NFR-09',
        what: `This computer (Windows): idle core: CPU over ${IDLE_SECONDS} s`,
        value: idleCpu,
        unit: '%',
        target: '≤ 0.5%',
    });
}

/** Creates `count` cmd sessions, timing each until the daemon answered. */
async function createSessions(
    host: LiveHost,
    cmd: ShellProfile,
    count: number,
): Promise<readonly { readonly id: string; readonly ms: number }[]> {
    const created: { readonly id: string; readonly ms: number }[] = [];
    for (let index = 0; index < count; index += 1) {
        const requestId = nextRequest++;
        const sent = performance.now();
        const spec = { profileId: cmd.id, env: {}, size: { cols: 80, rows: 24 } };
        const { message, at } = await host.request(
            { type: 'create', requestId, spec },
            'created',
            (reply) => reply.requestId === requestId,
        );
        created.push({ id: message.session.id, ms: at - sent });
    }
    return created;
}

/** Renames a session and returns how long the change took to come back as a session event. */
async function rename(host: LiveHost, id: string, name: string): Promise<number> {
    const event = host.message(
        (message) =>
            message.type === 'sessionEvent' &&
            message.change.kind === 'updated' &&
            message.change.session.id === id &&
            message.change.session.customName === name,
    );
    const sent = performance.now();
    host.connection.send({ type: 'rename', requestId: nextRequest++, session: id, name });
    return (await event) - sent;
}

describe.skipIf(missing !== undefined)('This computer on Windows: footprint (NFR-09)', () => {
    it('idles under 30 MB and 0.5% CPU, with under 10 MB per session', async () => {
        const host = await connectLive(LOCAL_ALIAS);
        const cmd = await profileOf(host, 'cmd');
        await new Promise((done) => setTimeout(done, 3_000));
        const [core] = daemonProcesses(host).filter((entry) => roleOf(entry) === 'core');
        expect(core, 'the core runs').toBeDefined();
        const corePid = core?.pid ?? 0;
        const before = usage([corePid]).get(corePid);
        await new Promise((done) => setTimeout(done, IDLE_SECONDS * 1_000));
        const after = usage([corePid]).get(corePid);
        const idleMiB = before?.mib ?? 0;
        const idleCpu = (((after?.cpuMs ?? 0) - (before?.cpuMs ?? 0)) / (IDLE_SECONDS * 1_000)) * 100;
        for (let index = 0; index < IDLE_SESSIONS; index += 1) {
            await cmdSession(host, cmd);
        }
        await new Promise((done) => setTimeout(done, 2_000));
        const processes = daemonProcesses(host);
        const sizes = usage(processes.map((entry) => entry.pid));
        const holders = processes.filter((entry) => roleOf(entry) === 'holder');
        const measured = { pid: corePid, idle: before };
        const perSession = perSessionMiB(processes, sizes, measured, (use) => use.privateMib);
        const perSessionResident = perSessionMiB(processes, sizes, measured, (use) => use.mib);
        recordIdle(idleMiB, idleCpu);
        record({
            id: 'NFR-09',
            what: `This computer (Windows): per session, private memory (largest holder with its OpenConsole, plus the core's growth), ${IDLE_SESSIONS} idle cmd sessions`,
            value: perSession,
            unit: 'MiB',
            target: '≤ 10 MB',
        });
        record({
            id: 'NFR-09',
            what: `This computer (Windows): per session, working set, shared system pages counted in each process, ${IDLE_SESSIONS} idle cmd sessions`,
            value: perSessionResident,
            unit: 'MiB',
            target: '—',
        });
        expect(holders).toHaveLength(IDLE_SESSIONS);
        expect(idleMiB).toBeLessThanOrEqual(30);
        expect(idleCpu).toBeLessThanOrEqual(0.5);
        expect(perSession).toBeLessThanOrEqual(10);
    }, 300_000);
});

describe.skipIf(missing !== undefined)('This computer on Windows: scale (NFR-05)', () => {
    it(`runs ${SESSIONS} sessions, and state changes reach the app within ${STATE_TARGET_MS} ms, p95`, async () => {
        const host = await connectLive(LOCAL_ALIAS);
        const cmd = await profileOf(host, 'cmd');
        const created = await createSessions(host, cmd, SESSIONS);
        const renames: number[] = [];
        for (const [index, { id }] of created.entries()) {
            renames.push(await rename(host, id, `nfr-${index}`));
        }
        const budget = percentile(await roundTrips(host, 20), 50) + ECHO_ALLOWANCE_MS;
        const echo = percentile(await echoTimes(await cmdSession(host, cmd), ECHO_SAMPLES), ECHO_PERCENTILE);
        const renameP95 = percentile(renames, 95);
        const createP95 = percentile(
            created.map(({ ms }) => ms),
            95,
        );
        record({
            id: 'NFR-05',
            what: `This computer (Windows): create a cmd session, with up to ${SESSIONS} running, p95`,
            value: createP95,
            unit: 'ms',
            target: '—',
        });
        record({
            id: 'NFR-05',
            what: `This computer (Windows): rename to session event, ${SESSIONS} sessions, p95`,
            value: renameP95,
            unit: 'ms',
            target: `≤ ${STATE_TARGET_MS} ms`,
        });
        record({
            id: 'NFR-05',
            what: `This computer (Windows): keystroke to echo with ${SESSIONS + 1} sessions, p${ECHO_PERCENTILE}`,
            value: echo,
            unit: 'ms',
            target: `≤ ${budget.toFixed(1)} ms`,
        });
        expect(renameP95).toBeLessThanOrEqual(STATE_TARGET_MS);
        expect(echo).toBeLessThanOrEqual(budget);
    }, 900_000);
});

describe.skipIf(missing !== undefined)('This computer on Windows: output reaches the disk within 5 s (NFR-08)', () => {
    it('saves each marker of a flood of output to the session’s scrollback file soon after the app sees it', async () => {
        const host = await connectLive(LOCAL_ALIAS);
        const session = await host.session({ env: {} });
        await session.next('> ');
        const shown = new Map<number, number>();
        for (let marker = 1; marker <= MARKERS; marker += 1) {
            void session.next(`trc-durable-${marker}-done`, 120_000).then((at) => shown.set(marker, at));
        }
        const flood = "[Console]::Out.Write(('x' * 100 + [char]10) * 300)";
        session.type(
            `1..${MARKERS} | ForEach-Object { 'trc-durable-' + $_ + '-d' + 'one'; ${flood}; Start-Sleep -Milliseconds 250 }\r`,
        );
        const file = join(localInstallRoot(host.root), 'sessions', session.id, 'scrollback.log');
        const saved = new Map<number, number>();
        const deadline = performance.now() + 120_000;
        while (saved.size < MARKERS && performance.now() < deadline) {
            const newest = newestOnDisk(file);
            const now = performance.now();
            for (let marker = saved.size + 1; marker <= newest; marker += 1) {
                saved.set(marker, now);
            }
            await new Promise((done) => setTimeout(done, 100));
        }
        const lags = [...saved].map(([marker, at]) => at - (shown.get(marker) ?? at));
        expect(saved.size).toBe(MARKERS);
        const worst = Math.max(...lags);
        record({
            id: 'NFR-08',
            what: `This computer (Windows): output to its flushed copy on disk, largest of ${MARKERS} markers over a 1.2 MB flood`,
            value: worst / 1_000,
            unit: 's',
            target: '≤ 5 s',
        });
        expect(worst).toBeLessThanOrEqual(5_000);
    }, 300_000);
});

/** The newest marker in a scrollback file: records are appended in order, so every marker up to it is on disk. */
function newestOnDisk(file: string): number {
    if (!existsSync(file)) {
        return 0;
    }
    const found = [...readFileSync(file, 'latin1').matchAll(/trc-durable-(\d+)-done/g)].at(-1);
    return found === undefined ? 0 : Number(found[1]);
}

function filesUnder(folder: string): readonly string[] {
    return readdirSync(folder, { recursive: true, encoding: 'utf8' })
        .map((entry) => join(folder, entry))
        .filter((path) => statSync(path).isFile());
}

describe.skipIf(missing !== undefined)('This computer on Windows: logs never hold terminal data (SEC-08)', () => {
    it('keeps typed text, output and environment values out of the daemon’s logs and run folder', async () => {
        const canary = `trc-canary-${randomBytes(6).toString('hex')}`;
        const host = await connectLive(LOCAL_ALIAS);
        const cmd = await profileOf(host, 'cmd');
        const env = { PROMPT: 'trc-ready$G ', TRC_CANARY: `${canary}-env` };
        const session = await host.session({ profileId: cmd.id, env });
        await session.next('trc-ready>');
        const finished = session.next('TRC-CANARY-DONE');
        session.type(`echo ${canary}-out & echo %TRC_CANARY% & echo TRC-CANARY-DO^NE & rem ${canary}-typed\r`);
        await finished;
        host.connection.send({ type: 'rename', requestId: 700_001, session: session.id, name: `${canary}-name` });
        await new Promise((done) => setTimeout(done, 2_000));
        const root = localInstallRoot(host.root);
        const logs = filesUnder(join(root, 'logs'));
        const files = [...logs, ...filesUnder(join(root, 'run'))];
        const hits = files.filter((file) => readFileSync(file, 'latin1').includes('trc-canary-'));
        record({
            id: 'SEC-08',
            what: 'This computer (Windows): daemon log and run files holding a typed, printed or environment canary',
            value: hits.length,
            unit: 'files',
            target: '0',
        });
        expect(logs.length).toBeGreaterThan(0);
        expect(hits).toEqual([]);
    }, 120_000);
});
