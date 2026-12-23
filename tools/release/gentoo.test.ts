import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { releaseAssets } from './assets.ts';
import { gentooDistfiles, manifestLine, updateOverlay } from './gentoo.ts';

const PACKAGE = 'gui-terms/terminal-remote-control';
const EBUILD = join(import.meta.dirname, '../../packaging/gentoo', PACKAGE, 'terminal-remote-control.ebuild');
/** What `b2sum` and `sha512sum` print for `abc`. */
const ABC_BLAKE2B =
    'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923';
const ABC_SHA512 =
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

/** The Manifest of an overlay that offers `versions`, whose debs hold their version. */
function manifestOf(versions: readonly string[]): string {
    const lines = versions.flatMap((version) =>
        gentooDistfiles(version).map((name) => manifestLine(name, Buffer.from(version))),
    );
    return `${lines.join('\n')}\n`;
}

describe('the Gentoo overlay (P-149)', () => {
    let scratch = '';
    let overlay = '';

    /** Releases `version` into the overlay, its debs holding their version. */
    function release(version: string): void {
        const packages = join(scratch, `packages-${version}`);
        mkdirSync(packages, { recursive: true });
        for (const name of gentooDistfiles(version)) {
            writeFileSync(join(packages, name), version);
        }
        updateOverlay(version, packages, overlay);
    }

    const ebuilds = (): readonly string[] =>
        readdirSync(join(overlay, PACKAGE))
            .filter((name) => name.endsWith('.ebuild'))
            .sort();
    const manifest = (): string => readFileSync(join(overlay, PACKAGE, 'Manifest'), 'utf8');

    beforeEach(() => {
        scratch = mkdtempSync(join(tmpdir(), 'trc-gentoo-test-'));
        overlay = join(scratch, 'overlay');
        mkdirSync(join(overlay, '.git'), { recursive: true });
        writeFileSync(join(overlay, '.git/HEAD'), 'ref: refs/heads/main\n');
    });

    afterEach(() => {
        rmSync(scratch, { recursive: true, force: true });
    });

    it('lists each deb in the Manifest with its size and the hashes Portage checks', () => {
        expect(manifestLine('a.deb', Buffer.from('abc'))).toBe(
            `DIST a.deb 3 BLAKE2B ${ABC_BLAKE2B} SHA512 ${ABC_SHA512}`,
        );
    });

    it('fills an empty overlay with the package, named for its version, and what makes it a repository', () => {
        release('0.10.0');
        expect(ebuilds()).toEqual(['terminal-remote-control-0.10.0.ebuild']);
        expect(manifest()).toBe(manifestOf(['0.10.0']));
        expect(readFileSync(join(overlay, 'profiles/repo_name'), 'utf8')).toBe('terminal-remote-control-overlay\n');
        for (const file of ['metadata/layout.conf', 'README.md', 'LICENSE', `${PACKAGE}/metadata.xml`]) {
            expect(existsSync(join(overlay, file)), file).toBe(true);
        }
        expect(readFileSync(join(overlay, '.git/HEAD'), 'utf8')).toBe('ref: refs/heads/main\n');
    });

    it('keeps the newest two versions, by number, and the hashes of their debs alone', () => {
        for (const version of ['0.9.2', '0.10.0', '0.10.1']) {
            release(version);
        }
        expect(ebuilds()).toEqual(['terminal-remote-control-0.10.0.ebuild', 'terminal-remote-control-0.10.1.ebuild']);
        expect(manifest()).toBe(manifestOf(['0.10.0', '0.10.1']));
    });

    it('changes nothing when a release runs again', () => {
        release('0.10.0');
        release('0.10.1');
        const before = [ebuilds(), manifest()];
        release('0.10.1');
        expect([ebuilds(), manifest()]).toEqual(before);
    });

    it('refuses a version Portage or the release would name differently', () => {
        expect(() => release('0.11.0-dev')).toThrow(/not a release version/);
    });

    it('downloads files the release publishes, by the names it gives them', () => {
        const names = [...readFileSync(EBUILD, 'utf8').matchAll(/\/(\$\{P\}\S+\.deb)/g)].map(([, name = '']) => name);
        const wanted = gentooDistfiles('0.10.0');
        expect(names.map((name) => name.replace('${P}', 'terminal-remote-control-0.10.0'))).toEqual(wanted);
        const missing = (files: readonly string[]): string => {
            try {
                return releaseAssets(files, '0.10.0').join(' ');
            } catch (error) {
                return String(error);
            }
        };
        for (const name of wanted) {
            expect(missing([])).toContain(name);
        }
    });
});
