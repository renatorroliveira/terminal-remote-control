import { PROTOCOL_VERSION } from '@trc/protocol';
import { createIntl } from 'react-intl';
import { describe, expect, it } from 'vitest';
import type { ConnectionFailure } from '../../shared/connection';
import { failureMessage } from './failure-messages';

const intl = createIntl({ locale: 'en', defaultLocale: 'en', messages: {} });

const FAILURES: readonly ConnectionFailure[] = [
    { kind: 'ssh-missing', details: '' },
    { kind: 'ssh-too-old', version: '8.1', details: '' },
    { kind: 'host-key-changed', host: 'devbox-1', details: '' },
    { kind: 'host-key-rejected', host: 'devbox-1', details: '' },
    { kind: 'host-key-not-kept', host: 'devbox-1', file: '~/.ssh/known_hosts', details: '' },
    ...(
        [
            'no-agent',
            'agent-empty',
            'passphrase-not-loaded',
            'pin-required',
            'certificate-expired',
            'key-rejected',
        ] as const
    ).map((cause): ConnectionFailure => ({ kind: 'authentication', cause, details: '' })),
    { kind: 'dns', host: 'devbox-1', details: '' },
    { kind: 'unreachable', host: 'devbox-1', port: 22, details: '' },
    { kind: 'timeout', host: 'devbox-1', port: 22, details: '' },
    ...(['dns', 'unreachable', 'timeout'] as const).map((cause): ConnectionFailure => ({
        kind: 'jump-failed',
        jump: 'bastion',
        cause,
        details: '',
    })),
    ...(['os', 'arch', 'checksum-tool'] as const).map((missing): ConnectionFailure => ({
        kind: 'unsupported',
        missing,
        os: 'FreeBSD',
        arch: 'riscv64',
        details: '',
    })),
    { kind: 'install', code: 'noexec', details: '' },
    { kind: 'install', code: 'root-unsafe', details: '' },
    { kind: 'install', code: 'upload', details: '' },
    { kind: 'incompatible', minProto: 3, maxProto: 4, details: '' },
    { kind: 'incompatible', minProto: 0, maxProto: 0, details: '' },
    { kind: 'other', details: '' },
];

describe('connection failure messages (US-1.3.1, WCAG 3.3.3)', () => {
    it.each(FAILURES.map((failure) => [JSON.stringify(failure), failure] as const))(
        'say what went wrong and how to fix it: %s',
        (_name, failure) => {
            const { problem, remedy } = failureMessage(intl, 'devbox-1', failure);
            expect(problem).toMatch(/\S/);
            expect(remedy).toMatch(/\S/);
            expect(`${problem} ${remedy}`).not.toMatch(/[{}]/);
            expect(problem).not.toBe(remedy);
        },
    );

    it('gives every cause its own message', () => {
        const problems = FAILURES.map((failure) => failureMessage(intl, 'devbox-1', failure).problem);
        expect(new Set(problems).size).toBe(FAILURES.length);
    });

    it('names the host and port of a timeout, and suggests the network or proxy', () => {
        const { problem, remedy } = failureMessage(intl, 'devbox-1', {
            kind: 'timeout',
            host: 'devbox-1',
            port: 22,
            details: '',
        });
        expect(problem).toBe('devbox-1 didn’t answer on port 22 within 15 seconds.');
        expect(remedy).toContain('VPN or proxy');
    });

    it('asks for an app update when the daemon is newer, and offers Upgrade daemon when it is older (US-2.5.4)', () => {
        const newer = failureMessage(intl, 'devbox-1', {
            kind: 'incompatible',
            minProto: PROTOCOL_VERSION + 1,
            maxProto: PROTOCOL_VERSION + 2,
            details: '',
        });
        expect(newer.remedy).toBe('Update the app, then connect again.');
        const older = failureMessage(intl, 'devbox-1', { kind: 'incompatible', minProto: 0, maxProto: 0, details: '' });
        expect(older.problem).toContain('an older daemon');
        expect(older.remedy).toContain('Upgrade daemon');
        expect(older.remedy).toContain('keep running');
    });

    it('tells a noexec home to move the install location (US-1.4.3)', () => {
        const { problem, remedy } = failureMessage(intl, 'devbox-1', { kind: 'install', code: 'noexec', details: '' });
        expect(problem).toContain('mounted noexec');
        expect(remedy).toContain('Choose another install location for devbox-1');
    });

    it('says when other users could change the install location, and how to choose a safe one (SEC-04.4)', () => {
        const failure: ConnectionFailure = { kind: 'install', code: 'root-unsafe', details: '' };
        const { problem, remedy } = failureMessage(intl, 'devbox-1', failure);
        expect(problem).toBe('Other users can change the install location on devbox-1, or a folder above it.');
        expect(remedy).toContain('only you can change');
        expect(remedy).toContain('chmod go-w');
    });
});

describe('host-key failure messages (US-1.2.2)', () => {
    it.each([
        ['host-key-changed', ' has changed.'],
        ['host-key-rejected', ''],
        ['host-key-not-kept', ''],
    ] as const)('names the machine whose key it is, not the host behind it: %s (US-1.2.2)', (kind, ending) => {
        const problem = (name: string, host: string, jump = {}): string => {
            const failure = { kind, host, ...jump, file: '~/.ssh/known_hosts', details: '' } as ConnectionFailure;
            return failureMessage(intl, name, failure).problem;
        };
        expect(problem('devbox', 'bastion', { jump: true })).toContain(
            `host key of bastion, the jump host on the way to devbox,${ending}`,
        );
        expect(problem('devbox', '10.0.0.5')).toContain(`host key of devbox (10.0.0.5)${ending}`);
        expect(problem('me@devbox:2222', '[devbox]:2222')).toContain(`host key of me@devbox:2222${ending}`);
    });

    it('sends the user to the jump host’s administrator when the jump host’s key changed (US-1.2.2)', () => {
        const failure: ConnectionFailure = {
            kind: 'host-key-changed',
            host: '[bastion]:2225',
            jump: true,
            details: '',
        };
        const { remedy } = failureMessage(intl, 'devbox', failure);
        expect(remedy).toContain('Ask the jump host’s administrator');
        expect(remedy).toContain('ssh-keygen -R [bastion]:2225');
    });
});
