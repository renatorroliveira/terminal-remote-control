import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { type ConnectionRuntime, HostConnection } from './host-connection';

/** The jump host's key, as the known-hosts helper reports it. */
const JUMP = '[bastion]:2225';
const KEY = 'AAAAC3NzaC1lZDI1NTE5AAAAIJfVkLClngKCR0n0tcsmJXUGFz+ByuFJYIbSGqPYIStS';

/**
 * A connection to devbox through a jump host, over a stand-in for ssh that never knows the jump host's key, or with
 * `changed`, knows another one.
 */
function behindJumpHost(changed = false) {
    const home = mkdtempSync(join(tmpdir(), 'trc-keys-'));
    const known = join(home, 'known_hosts');
    const problem = changed
        ? `Host key for ${JUMP} has changed and you have requested strict checking.`
        : `No ED25519 host key is known for ${JUMP} and you have requested strict checking.`;
    const script = [
        '#!/bin/sh',
        'case " $* " in',
        "    *' -V '*) echo 'OpenSSH_9.9p1' >&2 ;;",
        `    *' -G '*) printf 'hostname devbox\\nport 22\\nproxyjump bastion\\nuserknownhostsfile ${known}\\n' ;;`,
        `    *) printf '%s HOSTKEY ${JUMP} ssh-ed25519 ${KEY} SHA256:x\\n${problem}\\n' "$TRC_SSH_NONCE" >&2; exit 255 ;;`,
        'esac',
    ];
    writeFileSync(join(home, 'ssh'), `${script.join('\n')}\n`);
    chmodSync(join(home, 'ssh'), 0o755);
    const runtime: ConnectionRuntime = {
        ssh: join(home, 'ssh'),
        helpers: { askpass: '/x/askpass', knownHosts: '/x/known-hosts' },
        seam: undefined,
        env: { PATH: '/usr/bin:/bin' },
        runDir: join(home, 'run'),
        appVersion: '0.1.0',
        bootstrapTemplate: '',
        manifest: { version: '0.1.0', binaries: {} },
        readBinary: () => Promise.resolve(new Uint8Array(1)),
        log: { info: () => undefined, warn: () => undefined, error: () => undefined },
    };
    const target = { destination: 'devbox', installRoot: '~/.trc' };
    const listener = { state: () => undefined, message: () => undefined, output: () => undefined };
    const connection = new HostConnection(runtime, 'host-1', target, listener);
    onTestFinished(() => connection.close());
    return { connection, known };
}

/** The stand-in is a script; Windows runs none as a program. */
describe.runIf(process.platform !== 'win32')('the key of a jump host (US-1.2.1, US-1.2.2)', () => {
    it('is asked about as the jump host’s, and stays so once the user rejects it', async () => {
        const { connection } = behindJumpHost();
        await connection.connect();
        expect(connection.state).toMatchObject({ status: 'host-key', key: { host: JUMP, jump: true } });
        connection.rejectHostKey();
        expect(connection.state).toMatchObject({
            status: 'failed',
            failure: { kind: 'host-key-rejected', host: JUMP, jump: true },
        });
    });

    it('is still the jump host’s when known_hosts did not keep it', async () => {
        const { connection, known } = behindJumpHost();
        await connection.connect();
        const { state } = connection;
        await connection.acceptHostKey(state.status === 'host-key' ? state.key.fingerprint : '');
        expect(readFileSync(known, 'utf8')).toBe(`${JUMP} ssh-ed25519 ${KEY}\n`);
        expect(connection.state).toMatchObject({
            status: 'failed',
            failure: { kind: 'host-key-not-kept', host: JUMP, file: known, jump: true },
        });
    });

    it('is named as the jump host’s when it changed', async () => {
        const { connection } = behindJumpHost(true);
        await connection.connect();
        expect(connection.state).toMatchObject({
            status: 'failed',
            failure: { kind: 'host-key-changed', host: JUMP, jump: true },
        });
    });
});
