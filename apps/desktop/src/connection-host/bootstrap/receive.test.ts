import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runBootstrap } from './driver';
import { buildBootstrapScript } from './script';

const template = readFileSync(resolve(import.meta.dirname, '../../../resources/bin/bootstrap.sh'), 'utf8');

/** A daemon as far as the script's self-test goes: it reports its own checksum. */
const DAEMON = Buffer.from(
    '#!/bin/sh\necho "trcd 9.9.9 $({ sha256sum "$0" || shasum -a 256 "$0"; } 2>/dev/null | cut -c1-64)"\n',
);
/** Apple's `head` refuses to read nothing, where GNU's and busybox's read nothing and succeed. */
const APPLE_HEAD = `#!/bin/sh
[ "$1 $2" != '-c 0' ] || { echo 'head: illegal byte count -- 0' >&2; exit 1; }
PATH=\${PATH#*:} exec head "$@"
`;
const NO_DD = '#!/bin/sh\nexit 1\n';

let scratch = '';

afterEach(() => rmSync(scratch, { recursive: true, force: true }));

describe.skipIf(process.platform === 'win32')('receiving the daemon (US-1.4.2, US-4.5.1)', () => {
    it('reads it with head on a Mac too, never with dd a byte at a time', async () => {
        scratch = realpathSync(mkdtempSync(join(tmpdir(), 'trc-receive-')));
        writeFileSync(join(scratch, 'head'), APPLE_HEAD, { mode: 0o700 });
        writeFileSync(join(scratch, 'dd'), NO_DD, { mode: 0o700 });
        const sha256 = createHash('sha256').update(DAEMON).digest('hex');
        const binary = { sha256, size: DAEMON.length };
        const shell = spawn('/bin/sh', ['-s'], {
            env: { ...process.env, PATH: `${scratch}${delimiter}${process.env['PATH']}` },
        });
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
        shell.kill();
        expect(outcome).toMatchObject({ kind: 'running', daemon: { sha256 } });
    });
});
