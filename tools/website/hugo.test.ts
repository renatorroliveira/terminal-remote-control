import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { HUGO_ARCHIVES, HUGO_VERSION, hugoFolder, verifyArchive } from './hugo';

describe('the pinned Hugo (P-152)', () => {
    it('has an archive of the pinned version, with its hash, for every system the site is built on', () => {
        for (const { file, sha256 } of Object.values(HUGO_ARCHIVES)) {
            expect(file).toContain(`hugo_${HUGO_VERSION}_`);
            expect(sha256).toMatch(/^[0-9a-f]{64}$/);
        }
    });

    it('refuses an archive with another hash', () => {
        const bytes = Buffer.from('hugo');
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        expect(() => verifyArchive(bytes, { file: 'hugo.tar.gz', sha256 })).not.toThrow();
        expect(() => verifyArchive(Buffer.from('other'), { file: 'hugo.tar.gz', sha256 })).toThrow(/has SHA-256/);
    });

    it('keeps each version and system apart in the cache', () => {
        expect(hugoFolder({ TRC_CACHE_DIR: 'cache' })).toContain(`${HUGO_VERSION}-${process.platform}-${process.arch}`);
    });
});
