import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { releaseAssets } from './assets.ts';
import { gentooDistfiles, manifestLine } from './gentoo.ts';

const EBUILD = join(import.meta.dirname, '../../packaging/gentoo/app-misc/trc-desktop-bin/trc-desktop-bin.ebuild');
/** What `b2sum` and `sha512sum` print for `abc`. */
const ABC_BLAKE2B =
    'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923';
const ABC_SHA512 =
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

describe('the Gentoo repository (P-134)', () => {
    it('lists each deb in the Manifest with its size and the hashes Portage checks', () => {
        expect(manifestLine('a.deb', Buffer.from('abc'))).toBe(
            `DIST a.deb 3 BLAKE2B ${ABC_BLAKE2B} SHA512 ${ABC_SHA512}`,
        );
    });

    it('downloads files the release publishes, by the names it gives them', () => {
        const names = [...readFileSync(EBUILD, 'utf8').matchAll(/\/(TRC-\S+\.deb)/g)].map(([, name = '']) => name);
        const wanted = gentooDistfiles('0.9.0');
        expect(names.map((name) => name.replaceAll(/\$\{PV\}/g, '0.9.0'))).toEqual(wanted);
        const missing = (files: readonly string[]): string => {
            try {
                return releaseAssets(files, '0.9.0').join(' ');
            } catch (error) {
                return String(error);
            }
        };
        for (const name of wanted) {
            expect(missing([])).toContain(name);
        }
    });
});
