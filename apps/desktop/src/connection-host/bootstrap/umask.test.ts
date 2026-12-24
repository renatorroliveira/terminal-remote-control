import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runBootstrap } from './driver';
import { buildBootstrapScript } from './script';

const template = readFileSync(resolve(import.meta.dirname, '../../../resources/bin/bootstrap.sh'), 'utf8');

/** A daemon as far as the script goes: it reports its own checksum, and its bridge writes down the umask it got. */
const DAEMON = Buffer.from(
    `#!/bin/sh
[ "$1" != bridge ] || { umask >"$0.umask.tmp"; exec mv "$0.umask.tmp" "$0.umask"; }
echo "trcd 9.9.9 $({ sha256sum "$0" || shasum -a 256 "$0"; } 2>/dev/null | cut -c1-64)"
`,
);

let scratch = '';

afterEach(() => rmSync(scratch, { recursive: true, force: true }));

describe.skipIf(process.platform === 'win32')('the umask sessions get (US-1.11)', () => {
    it.each(['0022', '0002', '0077'])(
        'is the login’s own, %s, while what TRC installs stays private',
        async (umask) => {
            scratch = realpathSync(mkdtempSync(join(tmpdir(), 'trc-umask-')));
            const sha256 = createHash('sha256').update(DAEMON).digest('hex');
            const binary = { sha256, size: DAEMON.length };
            const shell = spawn('/bin/sh', ['-c', `umask ${umask}; exec /bin/sh -s`]);
            const outcome = await runBootstrap(
                { input: shell.stdin, output: shell.stdout },
                {
                    script: buildBootstrapScript(template, { nonce: 'abcd', root: join(scratch, 'root') }),
                    nonce: 'abcd',
                    manifest: {
                        version: '9.9.9',
                        binaries: { 'linux-x64': binary, 'linux-arm64': binary, 'darwin-universal': binary },
                    },
                    readBinary: async () => DAEMON,
                    onStep: () => undefined,
                },
            );
            expect(outcome).toMatchObject({ kind: 'running' });
            const versions = join(scratch, 'root/versions');
            const installed = join(versions, sha256, 'trcd');
            await vi.waitFor(() => expect(existsSync(`${installed}.umask`)).toBe(true));
            expect(readFileSync(`${installed}.umask`, 'utf8').trim()).toBe(umask);
            for (const path of [join(scratch, 'root'), versions, join(versions, sha256), installed]) {
                expect(statSync(path).mode & 0o777, path).toBe(0o700);
            }
            shell.kill();
        },
    );
});
