import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { testRuntimeSsh } from '../../../test/test-platform';
import { sshArguments, wrapperConfig } from './arguments';
import { knowsSessionOptions, parseSshVersion } from './client-checks';

const { ssh, helpers } = testRuntimeSsh();
const clientVersion = parseSshVersion(spawnSync(ssh, ['-V'], { encoding: 'utf8', windowsHide: true }).stderr);
const COMMAND = 'exec /bin/sh -s';
/** The settings that decide what runs on the host and whether ssh stays connected to the app. */
const SESSION_SETTINGS = /^(?:remotecommand|sessiontype|stdinnull|forkafterauthentication|requesttty) /;

/**
 * What the installed ssh makes of the app's own command line when `userConfig` stands in for `~/.ssh/config`: `-G`
 * prints the settings a connection would use, and refuses what a connection would refuse, without connecting.
 */
function effectiveSettings(userConfig: string): { readonly refusal: string; readonly settings: readonly string[] } {
    const folder = mkdtempSync(join(tmpdir(), 'trc-user-config-'));
    const wrapper = join(folder, 'wrapper.conf');
    const user = join(folder, 'config');
    writeFileSync(user, userConfig, { mode: 0o600 });
    writeFileSync(
        wrapper,
        wrapperConfig({ helpers, clientVersion, systemConfig: join(folder, 'none') }).replace(
            '~/.ssh/config',
            `"${user}"`,
        ),
        { mode: 0o600 },
    );
    const args = sshArguments({ wrapper, helpers, clientVersion, target: { destination: 'devbox' }, command: COMMAND });
    const ran = spawnSync(ssh, ['-G', ...args], { encoding: 'utf8', windowsHide: true });
    const settings = ran.stdout.split(/\r?\n/).filter((line) => SESSION_SETTINGS.test(line));
    return { refusal: ran.stderr.trim(), settings };
}

describe("a host whose SSH config changes what the user's own `ssh host` runs (US-1.1.2)", () => {
    it('takes the app’s command where the config names a RemoteCommand', () => {
        const { refusal, settings } = effectiveSettings('Host devbox\n    RemoteCommand tmux new -A -s main\n');
        expect(refusal).toBe('');
        expect(settings).toContain('requesttty false');
        expect(settings.filter((line) => line.startsWith('remotecommand '))).toEqual([]);
    });

    it.runIf(clientVersion !== undefined && knowsSessionOptions(clientVersion))(
        'keeps ssh in front, with a session on the app’s own input, where the config wants neither',
        () => {
            const { refusal, settings } = effectiveSettings(
                'Host devbox\n    SessionType none\n    StdinNull yes\n    ForkAfterAuthentication yes\n    RequestTTY force\n',
            );
            expect(refusal).toBe('');
            expect(settings.toSorted()).toEqual([
                'forkafterauthentication no',
                'requesttty false',
                'sessiontype default',
                'stdinnull no',
            ]);
        },
    );
});
