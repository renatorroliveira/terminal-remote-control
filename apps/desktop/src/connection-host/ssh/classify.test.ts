import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AuthProbes } from './classify';
import { classifyFailure, diagnoseAuthentication } from './classify';
import type { EffectiveConfig } from './client-checks';

const corpus = resolve(import.meta.dirname, '../../../../../docs/spikes/s4');

function stderrOf(name: string): string[] {
    const text = readFileSync(join(corpus, `${name}.txt`), 'utf8');
    return text
        .slice(text.indexOf('stderr:\n') + 'stderr:\n'.length)
        .split('\n')
        .filter((line) => line !== '');
}

const direct: EffectiveConfig = {
    user: 'tester',
    hostname: '127.0.0.1',
    port: 2221,
    identityFiles: [],
    certificateFiles: [],
    knownHostsFiles: [],
    hashKnownHosts: false,
    hostKeyAlias: undefined,
    proxyJump: undefined,
    proxyCommand: undefined,
};

describe('classifyFailure on the S4 corpus (US-1.3.1)', () => {
    it('recognizes an unknown host key and keeps the presented key', () => {
        const failure = classifyFailure(stderrOf('hostkey-unknown'), 'n0nce', direct);
        expect(failure).toMatchObject({
            kind: 'host-key-unknown',
            key: { host: '[127.0.0.1]:2221', type: 'ssh-ed25519' },
        });
    });

    it('picks the jump host key or the target key, whichever ssh named', () => {
        const jump = { ...direct, hostname: 'behind', port: 22, proxyJump: 'trc-jump' };
        expect(classifyFailure(stderrOf('jump-hostkey-unknown-jump'), 'n0nce', jump)).toMatchObject({
            kind: 'host-key-unknown',
            key: { host: '[127.0.0.1]:2225' },
        });
        expect(classifyFailure(stderrOf('jump-hostkey-unknown-target'), 'n0nce', jump)).toMatchObject({
            kind: 'host-key-unknown',
            key: { host: 'behind' },
        });
    });

    it('refuses a changed host key', () => {
        expect(classifyFailure(stderrOf('hostkey-changed'), 'n0nce', direct)).toMatchObject({
            kind: 'host-key-changed',
            host: '[127.0.0.1]:2221',
        });
    });

    it('defers authentication failures to the probes', () => {
        for (const name of ['key-rejected', 'cert-expired', 'no-agent-passphrase-key', 'agent-empty-passphrase-key']) {
            expect(classifyFailure(stderrOf(name), 'n0nce', direct)).toMatchObject({ kind: 'authentication' });
        }
    });
});

describe('classifyFailure: whose host key it is (US-1.2.1, US-1.2.2)', () => {
    const behind = { ...direct, hostname: 'behind', port: 22, proxyJump: 'trc-jump' };

    /** What ssh prints about the key `host` presented, after the helper's line. */
    function presented(host: string, problem: 'unknown' | 'changed'): string[] {
        const line =
            problem === 'unknown'
                ? `No ED25519 host key is known for ${host} and you have requested strict checking.`
                : `Host key for ${host} has changed and you have requested strict checking.`;
        return [`n0nce HOSTKEY ${host} ssh-ed25519 AAAA SHA256:x`, line];
    }

    /** Whether the key is a jump host's, by an unknown and by a changed one, which must agree. */
    function isJump(host: string, config: EffectiveConfig): boolean {
        const unknown = classifyFailure(presented(host, 'unknown'), 'n0nce', config);
        const changed = classifyFailure(presented(host, 'changed'), 'n0nce', config);
        const flags = [
            unknown.kind === 'host-key-unknown' ? unknown.key.jump : 'other',
            changed.kind === 'host-key-changed' ? changed.jump : 'other',
        ];
        expect(flags[0]).toBe(flags[1]);
        return flags[0] === true;
    }

    it('tells a jump host’s key from the target’s behind it, as ssh printed them', () => {
        const jump = classifyFailure(stderrOf('jump-hostkey-unknown-jump'), 'n0nce', behind);
        expect(jump).toMatchObject({ kind: 'host-key-unknown', key: { host: '[127.0.0.1]:2225', jump: true } });
        const target = classifyFailure(stderrOf('jump-hostkey-unknown-target'), 'n0nce', behind);
        expect(target.kind === 'host-key-unknown' && target.key).not.toHaveProperty('jump');
    });

    it('knows the target by the name ssh looks its key up by', () => {
        expect(isJump('behind', behind)).toBe(false);
        expect(isJump('Behind', behind)).toBe(false);
        expect(isJump('[behind]:2222', { ...behind, port: 2222 })).toBe(false);
        expect(isJump('its-key', { ...behind, port: 2222, hostKeyAlias: 'Its-Key' })).toBe(false);
        expect(isJump('behind', { ...behind, hostKeyAlias: 'its-key' })).toBe(true);
        expect(isJump('[behind]:2225', behind)).toBe(true);
    });

    it('counts a host a ProxyCommand goes through', () => {
        expect(isJump('bastion', { ...direct, proxyCommand: 'ssh -W %h:%p bastion' })).toBe(true);
        expect(isJump('[127.0.0.1]:2221', { ...direct, proxyCommand: 'nc %h %p' })).toBe(false);
    });

    it('claims no jump host where there is none, or where the names cannot be compared', () => {
        expect(isJump('devbox', direct)).toBe(false);
        expect(isJump('devbox', { ...behind, hostname: '' })).toBe(false);
        const long = `${'a'.repeat(210)}.example`;
        const cut = [`Host key for ${long.slice(0, 200)} has changed and you have requested strict checking.`];
        const failure = classifyFailure(cut, 'n0nce', { ...behind, hostname: long });
        expect(failure).toMatchObject({ kind: 'host-key-changed' });
        expect(failure).not.toHaveProperty('jump');
    });
});

describe('classifyFailure on the S4 corpus: network and fallbacks (US-1.3.1)', () => {
    it('tells DNS failures, refused connections and timeouts apart', () => {
        const dns = { ...direct, hostname: 'no-such-host.invalid', port: 22 };
        expect(classifyFailure(stderrOf('dns-failure'), 'n0nce', dns)).toMatchObject({
            kind: 'dns',
            host: 'no-such-host.invalid',
        });
        const refused = { ...direct, port: 2299 };
        expect(classifyFailure(stderrOf('host-unreachable'), 'n0nce', refused)).toMatchObject({
            kind: 'unreachable',
            host: '127.0.0.1',
            port: 2299,
        });
        const timeout = { ...direct, hostname: '10.255.255.1', port: 22 };
        expect(classifyFailure(stderrOf('timeout'), 'n0nce', timeout)).toMatchObject({
            kind: 'timeout',
            host: '10.255.255.1',
        });
    });

    it('blames the jump host when ssh names a host that is not the target', () => {
        const viaJump = { ...direct, hostname: 'behind', port: 22, proxyJump: 'trc-unreachable' };
        expect(classifyFailure(stderrOf('jump-failure'), 'n0nce', viaJump)).toMatchObject({
            kind: 'jump-failed',
            jump: 'trc-unreachable',
            cause: 'unreachable',
        });
    });

    it("reads Windows OpenSSH's refusal at the banner exchange, which names no host (S9)", () => {
        const refused = ['banner exchange: Connection to UNKNOWN port -1: Connection refused'];
        expect(classifyFailure(refused, 'n0nce', { ...direct, port: 2299 })).toMatchObject({
            kind: 'unreachable',
            host: '127.0.0.1',
            port: 2299,
        });
        const viaJump = { ...direct, hostname: 'behind', port: 22, proxyJump: 'trc-unreachable' };
        expect(
            classifyFailure([...refused, 'Connection closed by UNKNOWN port 65535'], 'n0nce', viaJump),
        ).toMatchObject({ kind: 'jump-failed', jump: 'trc-unreachable', cause: 'unreachable' });
    });

    it('keeps the shown details free of helper lines', () => {
        const failure = classifyFailure(stderrOf('key-rejected'), 'n0nce', direct);
        expect(failure.details).toBe('tester@127.0.0.1: Permission denied (publickey).');
    });

    it('falls back to a generic failure', () => {
        expect(
            classifyFailure(['kex_exchange_identification: Connection closed by remote host'], 'n0nce', direct),
        ).toMatchObject({
            kind: 'other',
        });
    });

    it('says so when ssh ended without a message, as when a busy server drops the connection', () => {
        expect(classifyFailure([], 'n0nce', direct)).toEqual({
            kind: 'other',
            details: 'ssh ended the connection without a message.',
        });
        expect(classifyFailure(['', '\r'], 'n0nce', direct).details).toBe(
            'ssh ended the connection without a message.',
        );
    });
});

function probes(overrides: Partial<AuthProbes>): AuthProbes {
    return {
        agent: async () => 'none',
        agentKeys: async () => [],
        identity: async () => ({ exists: true, encrypted: false, publicKey: 'ssh-ed25519 AAAA' }),
        certificateExpired: async () => false,
        ...overrides,
    };
}

describe('diagnoseAuthentication (US-1.3.1)', () => {
    const withKey = { ...direct, identityFiles: ['/k/id_ed25519'] };

    it('reports an expired certificate first', async () => {
        const config = { ...withKey, certificateFiles: ['/k/id-cert.pub'] };
        expect(await diagnoseAuthentication(config, probes({ certificateExpired: async () => true }))).toBe(
            'certificate-expired',
        );
    });

    it('reports a passphrase key that the agent does not hold, by agent state', async () => {
        const encrypted = probes({
            identity: async () => ({ exists: true, encrypted: true, publicKey: 'ssh-ed25519 PASS' }),
        });
        expect(await diagnoseAuthentication(withKey, encrypted)).toBe('no-agent');
        expect(await diagnoseAuthentication(withKey, { ...encrypted, agent: async () => 'empty' })).toBe('agent-empty');
        expect(await diagnoseAuthentication(withKey, { ...encrypted, agent: async () => 'windows-agent-off' })).toBe(
            'windows-agent-off',
        );
        const loadedOther = {
            ...encrypted,
            agent: async () => 'loaded' as const,
            agentKeys: async () => ['ssh-ed25519 OTHER'],
        };
        expect(await diagnoseAuthentication(withKey, loadedOther)).toBe('passphrase-not-loaded');
    });

    it('reports a security key that needs a PIN', async () => {
        const securityKey = probes({
            identity: async () => ({ exists: true, encrypted: false, publicKey: 'sk-ssh-ed25519@openssh.com AAAA' }),
        });
        expect(await diagnoseAuthentication(withKey, securityKey)).toBe('pin-required');
    });

    it('reports no usable key by agent state', async () => {
        const missing = probes({ identity: async () => ({ exists: false, encrypted: false, publicKey: undefined }) });
        expect(await diagnoseAuthentication(withKey, missing)).toBe('no-agent');
        expect(await diagnoseAuthentication(withKey, { ...missing, agent: async () => 'empty' })).toBe('agent-empty');
    });

    it('otherwise says the host rejected the key', async () => {
        expect(await diagnoseAuthentication(withKey, probes({}))).toBe('key-rejected');
        expect(await diagnoseAuthentication(direct, probes({ agent: async () => 'loaded' }))).toBe('key-rejected');
    });
});
