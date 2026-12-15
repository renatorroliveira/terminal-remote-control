import { describe, expect, it } from 'vitest';
import { buildBootstrapScript } from './script';

describe('buildBootstrapScript', () => {
    it('prepends the nonce and the install root as quoted assignments', () => {
        const script = buildBootstrapScript('main\n', { nonce: 'a1b2', root: '~/.trc' });
        expect(script).toBe("TRC_NONCE='a1b2'\nTRC_ROOT='~/.trc'\nmain\n");
    });

    it('quotes single quotes and spaces in the root', () => {
        const script = buildBootstrapScript('main\n', { nonce: 'ab', root: "/var/tmp/it's here" });
        expect(script).toContain("TRC_ROOT='/var/tmp/it'\\''s here'\n");
    });

    it.each(['relative/path', '/a\nb', '/a\0b', '~user/x', ''])('refuses the root %j', (root) => {
        expect(() => buildBootstrapScript('main\n', { nonce: 'ab', root })).toThrow(/install location/);
    });

    it('sends This computer on Windows only the parameters, with a Windows path (US-6.2, P-101)', () => {
        const root = "C:\\Users\\O'Brien\\.trc";
        const script = buildBootstrapScript('', { nonce: 'ab', root, windows: true });
        expect(script).toBe("TRC_NONCE='ab'\nTRC_ROOT='C:\\Users\\O'\\''Brien\\.trc'\n");
        expect(() => buildBootstrapScript('', { nonce: 'ab', root })).toThrow(/install location/);
    });

    it.each(['relative\\path', 'C:\\', 'C:relative', '\\\\server\\share', 'C:\\a"b', ''])(
        'refuses the Windows root %j',
        (root) => {
            expect(() => buildBootstrapScript('', { nonce: 'ab', root, windows: true })).toThrow(/install location/);
        },
    );

    it('refuses a nonce that is not hexadecimal', () => {
        expect(() => buildBootstrapScript('main\n', { nonce: "x'; rm", root: '~/.trc' })).toThrow(/nonce/);
    });
});
