import { describe, expect, it } from 'vitest';
import { releaseAssets, sha256Sums } from './assets.ts';

describe('release assets', () => {
    const files = [
        'TRC-0.2.0-mac-arm64.dmg',
        'TRC-0.2.0-mac-arm64.dmg.blockmap',
        'TRC-0.2.0-mac-arm64.zip',
        'TRC-0.2.0-mac-x64.dmg',
        'TRC-0.2.0-mac-x64.zip',
        'TRC-0.1.0-mac-x64.zip',
        'TRC-0.2.0-win-arm64-setup.exe',
        'TRC-0.2.0-win-arm64-setup.exe.blockmap',
        'TRC-0.2.0-win-arm64.zip',
        'TRC-0.2.0-win-x64-setup.exe',
        'TRC-0.2.0-win-x64.zip',
        'terminal-remote-control-0.2.0-linux-x86_64.AppImage',
        'terminal-remote-control-0.2.0-linux-amd64.deb',
        'terminal-remote-control-0.2.0-linux-x86_64.rpm',
        'terminal-remote-control-0.2.0-linux-arm64.AppImage',
        'terminal-remote-control-0.2.0-linux-arm64.deb',
        'terminal-remote-control-0.2.0-linux-aarch64.rpm',
        'terminal-remote-control-0.2.0-man-pages.zip',
        'terminal-remote-control-0.2.0-user-guide.pdf',
        'builder-debug.yml',
    ];

    it('picks the macOS, Windows and Linux packages of both architectures, then the guide, in order (P-87, P-118, P-154)', () => {
        expect(releaseAssets(files, '0.2.0')).toEqual([
            'TRC-0.2.0-mac-arm64.dmg',
            'TRC-0.2.0-mac-arm64.zip',
            'TRC-0.2.0-mac-x64.dmg',
            'TRC-0.2.0-mac-x64.zip',
            'TRC-0.2.0-win-arm64-setup.exe',
            'TRC-0.2.0-win-arm64.zip',
            'TRC-0.2.0-win-x64-setup.exe',
            'TRC-0.2.0-win-x64.zip',
            'terminal-remote-control-0.2.0-linux-arm64.AppImage',
            'terminal-remote-control-0.2.0-linux-arm64.deb',
            'terminal-remote-control-0.2.0-linux-aarch64.rpm',
            'terminal-remote-control-0.2.0-linux-x86_64.AppImage',
            'terminal-remote-control-0.2.0-linux-amd64.deb',
            'terminal-remote-control-0.2.0-linux-x86_64.rpm',
            'terminal-remote-control-0.2.0-user-guide.pdf',
            'terminal-remote-control-0.2.0-man-pages.zip',
        ]);
    });

    it('fails when a package is missing, so a release never ships without one', () => {
        const withoutDmg = files.filter((file) => !file.includes('x64.dmg'));
        expect(() => releaseAssets(withoutDmg, '0.2.0')).toThrow(/TRC-0.2.0-mac-x64.dmg/);
        const withoutInstaller = files.filter((file) => file !== 'TRC-0.2.0-win-arm64-setup.exe');
        expect(() => releaseAssets(withoutInstaller, '0.2.0')).toThrow(/TRC-0.2.0-win-arm64-setup.exe/);
        const withoutRpm = files.filter((file) => !file.endsWith('aarch64.rpm'));
        expect(() => releaseAssets(withoutRpm, '0.2.0')).toThrow(/terminal-remote-control-0.2.0-linux-aarch64.rpm/);
        const withoutGuide = files.filter((file) => !file.endsWith('.pdf'));
        expect(() => releaseAssets(withoutGuide, '0.2.0')).toThrow(/terminal-remote-control-0.2.0-user-guide.pdf/);
    });

    it('lists the SHA-256 sums the way shasum -c reads them', () => {
        expect(
            sha256Sums([
                { name: 'a.zip', sha256: 'ab12' },
                { name: 'b.dmg', sha256: 'cd34' },
            ]),
        ).toBe('ab12  a.zip\ncd34  b.dmg\n');
    });
});
