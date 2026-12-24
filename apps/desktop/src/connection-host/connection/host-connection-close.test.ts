import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FrameKind } from '@trc/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DaemonRemoval } from '../../shared/connection';
import { type ConnectionRuntime, HostConnection } from './host-connection';
import { Pinger } from './pinger';

vi.mock('node:fs/promises', async (original) => {
    const real = await original<typeof import('node:fs/promises')>();
    return { ...real, writeFile: vi.fn(real.writeFile) };
});

/**
 * The points where something of a connection attempt or a removal is under way, in the order they are reached; the
 * stand-in for ssh logs each with its process ID, and stops for good at the one in `FAKE_HOLD`, the first time.
 */
type Stage = 'version' | 'config' | 'script' | 'upload' | 'run' | 'hello' | 'diagnosis' | 'removeDaemon' | 'remove';

/**
 * Stands in for ssh and ssh-add: it answers `-V` and `-G`, and as a host it speaks the bootstrap's lines, with the
 * daemon installed unless `FAKE_EMPTY`, then the daemon's frames, sending output with its welcome. With `FAKE_REJECT` the
 * host refuses every key.
 */
const FAKE = `
import { appendFileSync, readFileSync } from 'node:fs';
const { FAKE_LOG, FAKE_HOLD, FAKE_EMPTY, FAKE_REJECT } = process.env;
const [tool, ...args] = process.argv.slice(2);
const say = (text) => process.stdout.write(text);
const reach = (stage, answer) => {
    const before = readFileSync(FAKE_LOG, 'utf8').includes(' ' + stage + '\\n');
    appendFileSync(FAKE_LOG, process.pid + ' ' + stage + '\\n');
    if (stage === FAKE_HOLD && !before) setInterval(() => {}, 1_000);
    else answer();
};
const frame = (kind, stream, payload) => {
    const header = Buffer.alloc(9);
    header.writeUInt32BE(payload.length + 5, 0);
    header.writeUInt8(kind, 4);
    header.writeUInt32BE(stream, 5);
    return Buffer.concat([header, payload]);
};
const SHA = 'a'.repeat(64);
const onLine = (nonce, line) => {
    if (line.startsWith('UPLOAD ')) reach('upload', () => say(nonce + ' INSTALLED ' + SHA + ' 0.1.0\\n'));
    else if (line.startsWith('RUN ')) reach('run', () => say(nonce + ' RUNNING\\n'));
    else if (line === 'REMOVE') reach('remove', () => say(nonce + ' REMOVED\\n'));
    else if (line === 'EXIT') process.exit(0);
};
const onMessage = (message) => {
    if (message.type === 'hello') {
        const welcome = { type: 'welcome', proto: message.maxProto, daemonVersion: '0.1.0', binarySha256: SHA, caps: [] };
        const output = frame(${FrameKind.Output}, 1, Buffer.from('x'));
        reach('hello', () => say(Buffer.concat([frame(${FrameKind.Control}, 0, Buffer.from(JSON.stringify(welcome))), output])));
    } else if (message.type === 'removeDaemon') {
        reach('removeDaemon', () => say(frame(${FrameKind.Control}, 0, Buffer.from(JSON.stringify({ type: 'done', requestId: message.requestId })))));
    }
};
const host = () => {
    let pending = Buffer.alloc(0);
    let nonce;
    let framed = false;
    process.stdin.on('data', (chunk) => {
        pending = Buffer.concat([pending, chunk]);
        for (let end = pending.indexOf(10); !framed && end >= 0; end = pending.indexOf(10)) {
            const line = pending.subarray(0, end).toString();
            pending = pending.subarray(end + 1);
            const parameter = /^TRC_NONCE='([0-9a-f]+)'/.exec(line);
            if (parameter) {
                nonce = parameter[1];
                const installed = FAKE_EMPTY ? '-' : SHA + ':0.1.0';
                reach('script', () => say(nonce + ' HELLO os=Linux arch=x86_64 checksum=sha256sum installed=' + installed + '\\n'));
            } else onLine(nonce, line);
            framed = line.startsWith('RUN ');
        }
        while (framed && pending.length >= 4 && pending.length >= 4 + pending.readUInt32BE(0)) {
            const end = 4 + pending.readUInt32BE(0);
            onMessage(JSON.parse(pending.subarray(9, end).toString()));
            pending = pending.subarray(end);
        }
    });
    process.stdin.on('end', () => process.exit(0));
};
if (tool === 'ssh-add') reach('diagnosis', () => process.exit(2));
else if (args[0] === '-V') reach('version', () => process.stderr.write('OpenSSH_9.9p1\\n'));
else if (args.includes('-G')) reach('config', () => say('user me\\nhostname vm-1\\nport 22\\n'));
else if (FAKE_REJECT) {
    process.stderr.write('me@vm-1: Permission denied (publickey).\\n');
    process.exitCode = 255;
} else host();
`;

/** Each test starts up to five programs, which a busy CI machine does slowly. */
vi.setConfig({ testTimeout: 30_000 });

/** Every pinger started and not stopped again. */
const pinging = new Set<Pinger>();
/** Ends what a failed test left running. */
const cleanups: (() => void)[] = [];

interface Setup {
    readonly hold?: Stage;
    /** The host has no daemon, so one is uploaded. */
    readonly empty?: true;
    readonly reject?: true;
    readonly readBinary?: () => Promise<Uint8Array>;
    readonly onOutput?: () => void;
}

/** A connection over the stand-in, and what it leaves behind. */
function connectionTo({ hold, empty, reject, readBinary, onOutput }: Setup) {
    const home = mkdtempSync(join(tmpdir(), 'trc-close-'));
    const log = join(home, 'stages');
    writeFileSync(log, '');
    writeFileSync(join(home, 'fake.mjs'), FAKE);
    for (const tool of ['ssh', 'ssh-add']) {
        writeFileSync(join(home, tool), `#!/bin/sh\nexec "${process.execPath}" "${home}/fake.mjs" ${tool} "$@"\n`);
        chmodSync(join(home, tool), 0o755);
    }
    const runtime: ConnectionRuntime = {
        ssh: join(home, 'ssh'),
        helpers: { askpass: '/x/askpass', knownHosts: '/x/known-hosts' },
        seam: undefined,
        env: {
            PATH: '/usr/bin:/bin',
            FAKE_LOG: log,
            FAKE_HOLD: hold,
            FAKE_EMPTY: empty === true ? '1' : undefined,
            FAKE_REJECT: reject === true ? '1' : undefined,
        },
        runDir: join(home, 'run'),
        appVersion: '0.1.0',
        bootstrapTemplate: '',
        manifest: { version: '0.1.0', binaries: { 'linux-x64': { sha256: 'a'.repeat(64), size: 1 } } },
        readBinary: readBinary ?? (() => Promise.resolve(new Uint8Array(1))),
        log: { info: () => undefined, warn: () => undefined, error: () => undefined },
    };
    const connection = new HostConnection(
        runtime,
        'host-1',
        { destination: 'vm-1', installRoot: '~/.trc' },
        { state: () => undefined, message: () => undefined, output: () => onOutput?.() },
    );
    const reached = (): readonly (readonly [pid: number, stage: string])[] =>
        readFileSync(log, 'utf8')
            .split('\n')
            .filter((line) => line !== '')
            .map((line) => [Number(line.split(' ')[0]), line.split(' ')[1] ?? ''] as const);
    cleanups.push(() => {
        connection.close();
        for (const [pid] of reached().filter(([left]) => isRunning(left))) {
            process.kill(pid, 'SIGKILL');
        }
    });
    const stages = (): readonly string[] => reached().map(([, stage]) => stage);
    return {
        connection,
        stages,
        at: (stage: Stage) => vi.waitFor(() => expect(stages()).toContain(stage), { timeout: 10_000 }),
        /** What is still there: processes, wrapper configs and pingers. */
        left: () => ({
            running: reached().filter(([pid]) => isRunning(pid)),
            wrappers: existsSync(runtime.runDir) ? readdirSync(runtime.runDir) : [],
            pingers: pinging.size,
        }),
    };
}

type Observed = ReturnType<typeof connectionTo>;

const NOTHING = { running: [], wrappers: [], pingers: 0 };

function isRunning(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

/** Expects what was under way to end within 2 s of the close, reaching no further stage and leaving nothing. */
async function expectStopped(observed: Observed, underWay: Promise<unknown>, last: Stage | undefined): Promise<void> {
    const late = new Promise((resolve) => setTimeout(() => resolve('still under way'), 2_000));
    expect(await Promise.race([underWay.then(() => 'ended'), late])).toBe('ended');
    await vi.waitFor(() => expect(observed.left()).toEqual(NOTHING), { timeout: 2_000 });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(observed.left()).toEqual(NOTHING);
    expect(observed.stages().at(-1)).toBe(last);
    expect(observed.connection.state).toEqual({ status: 'closed' });
}

beforeEach(() => {
    const { start, stop } = Pinger.prototype;
    vi.spyOn(Pinger.prototype, 'start').mockImplementation(function (this: Pinger) {
        pinging.add(this);
        start.call(this);
    });
    vi.spyOn(Pinger.prototype, 'stop').mockImplementation(function (this: Pinger) {
        pinging.delete(this);
        stop.call(this);
    });
});

afterEach(() => {
    for (const cleanUp of cleanups.splice(0)) {
        cleanUp();
    }
    vi.restoreAllMocks();
    pinging.clear();
});

/** The stand-in is a script; Windows runs none as a program. */
const SCRIPTS_RUN = process.platform !== 'win32';

describe.runIf(SCRIPTS_RUN)('closing a connection while it connects (US-2.2, US-1.4.3)', () => {
    it('starts nothing when it is closed at once', async () => {
        const observed = connectionTo({});
        const connecting = observed.connection.connect();
        observed.connection.close();
        await expectStopped(observed, connecting, undefined);
    });

    it.each(['version', 'config', 'script', 'run', 'hello'] as const)(
        'stops at %s, leaving no ssh, no daemon it goes on installing and no pinger',
        async (stage) => {
            const observed = connectionTo({ hold: stage });
            const connecting = observed.connection.connect();
            await observed.at(stage);
            observed.connection.close();
            await expectStopped(observed, connecting, stage);
        },
    );
});

describe.runIf(SCRIPTS_RUN)('closing a connection between two steps (US-2.2, US-1.4.3)', () => {
    it('deletes the wrapper config it was still writing', async () => {
        const real = vi.mocked(writeFile).getMockImplementation();
        let write: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            write = resolve;
        });
        const writing = new Promise<void>((started) => {
            vi.mocked(writeFile).mockImplementationOnce(async (...args) => {
                started();
                await gate;
                await real?.(...args);
            });
        });
        const observed = connectionTo({});
        const connecting = observed.connection.connect();
        await writing;
        observed.connection.close();
        write();
        await expectStopped(observed, connecting, 'version');
    });

    it('uploads nothing once closed while it reads the daemon to upload', async () => {
        let read: () => void = () => undefined;
        const binary = new Promise<Uint8Array>((resolve) => {
            read = () => resolve(new Uint8Array(1));
        });
        let reading = false;
        const readBinary = (): Promise<Uint8Array> => {
            reading = true;
            return binary;
        };
        const observed = connectionTo({ empty: true, readBinary });
        const connecting = observed.connection.connect();
        await vi.waitFor(() => expect(reading).toBe(true), { timeout: 10_000 });
        observed.connection.close();
        read();
        await expectStopped(observed, connecting, 'script');
    });

    it('starts no pinger when the welcome arrives with the close', async () => {
        const observed: Observed = connectionTo({ onOutput: () => observed.connection.close() });
        await expectStopped(observed, observed.connection.connect(), 'hello');
    });

    it('stops looking for why the host refused every key', async () => {
        const observed = connectionTo({ reject: true, hold: 'diagnosis' });
        const connecting = observed.connection.connect();
        await observed.at('diagnosis');
        observed.connection.close();
        await expectStopped(observed, connecting, 'diagnosis');
    });
});

describe.runIf(SCRIPTS_RUN)('closing a connection while it removes the daemon (US-3.3.3)', () => {
    const cancelled: DaemonRemoval = {
        kind: 'failed',
        failure: { kind: 'other', details: 'the connection was closed before the daemon was removed' },
    };

    it.each(['version', 'config', 'script', 'remove'] as const)('stops at %s and says so', async (stage) => {
        const observed = connectionTo({ hold: stage });
        const removing = observed.connection.removeDaemon();
        await observed.at(stage);
        observed.connection.close();
        await expectStopped(observed, removing, stage);
        expect(await removing).toEqual(cancelled);
    });

    it('stops waiting for a connected daemon to end its sessions, and removes nothing', async () => {
        const observed = connectionTo({ hold: 'removeDaemon' });
        await observed.connection.connect();
        const removing = observed.connection.removeDaemon();
        await observed.at('removeDaemon');
        observed.connection.close();
        await expectStopped(observed, removing, 'removeDaemon');
        expect(await removing).toEqual(cancelled);
    });

    it('stops looking for why the host refused every key', async () => {
        const observed = connectionTo({ reject: true, hold: 'diagnosis' });
        const removing = observed.connection.removeDaemon();
        await observed.at('diagnosis');
        observed.connection.close();
        await expectStopped(observed, removing, 'diagnosis');
        expect(await removing).toEqual(cancelled);
    });

    it.each(['version', 'config', 'script', 'hello'] as const)(
        'removes the daemon itself after ending an attempt to connect that had got to %s',
        async (stage) => {
            const observed = connectionTo({ hold: stage });
            const connecting = observed.connection.connect();
            await observed.at(stage);
            const removing = observed.connection.removeDaemon();
            expect(await removing).toEqual({ kind: 'removed', kept: [] });
            await expectStopped(observed, connecting, 'remove');
        },
    );
});
