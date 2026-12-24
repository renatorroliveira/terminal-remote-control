import { describe, expect, it } from 'vitest';
import { type GitHubRelease, releaseData } from './release-data';

const HASH = 'a'.repeat(64);
const RELEASE: GitHubRelease = {
    tag_name: 'v0.11.0',
    published_at: '2027-01-02T03:04:05Z',
    html_url: 'https://github.example/releases/tag/v0.11.0',
    draft: false,
    assets: [
        { name: 'SHA256SUMS.txt', size: 90, browser_download_url: 'https://github.example/SHA256SUMS.txt' },
        { name: 'app.dmg', size: 5, browser_download_url: 'https://github.example/app.dmg', digest: `sha256:${HASH}` },
    ],
};

describe('releaseData: what the Downloads page shows (US-8.1.1)', () => {
    it('gives the version, the day and each file with the checksum the release published', () => {
        expect(releaseData(RELEASE, `${HASH}  app.dmg\n`)).toEqual({
            version: '0.11.0',
            date: '2027-01-02',
            url: 'https://github.example/releases/tag/v0.11.0',
            assets: [
                { name: 'SHA256SUMS.txt', size: 90, url: 'https://github.example/SHA256SUMS.txt' },
                { name: 'app.dmg', size: 5, url: 'https://github.example/app.dmg', sha256: HASH },
            ],
        });
    });

    it('refuses a file without a checksum, and one whose digest on GitHub differs', () => {
        expect(() => releaseData(RELEASE, '')).toThrow(/no checksum for app.dmg/);
        expect(() => releaseData(RELEASE, `${'b'.repeat(64)}  app.dmg\n`)).toThrow(/has the digest/);
    });
});
