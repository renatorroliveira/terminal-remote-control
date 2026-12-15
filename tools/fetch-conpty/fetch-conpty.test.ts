import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONPTY_FILES, CONPTY_PACKAGE, cacheFolder, fileProblems, packageUrl, sha256 } from './fetch-conpty.ts';

const BOOTSTRAP = resolve(import.meta.dirname, '../../crates/trcd/src/bootstrap.rs');

describe('the ConPTY pins (P-99)', () => {
    it('download the pinned version from NuGet into a cache folder of its own', () => {
        expect(packageUrl()).toBe(
            `https://api.nuget.org/v3-flatcontainer/microsoft.windows.console.conpty/${CONPTY_PACKAGE.version}/` +
                `microsoft.windows.console.conpty.${CONPTY_PACKAGE.version}.nupkg`,
        );
        expect(cacheFolder({ TRC_CACHE_DIR: 'C:\\cache' })).toBe(join('C:\\cache', 'conpty', CONPTY_PACKAGE.version));
    });

    it('are the hashes the daemon’s local bootstrap checks before it installs the files', () => {
        const source = readFileSync(BOOTSTRAP, 'utf8');
        for (const [arch, rustArch] of [
            ['x64', 'x86_64'],
            ['arm64', 'aarch64'],
        ] as const) {
            const pattern = new RegExp(`target_arch = "${rustArch}"\\)\\]\\s*pub const COMPANIONS[\\s\\S]*?\\n\\];`);
            const block = pattern.exec(source)?.[0].replace(/\s+/g, '');
            expect(block, rustArch).toBeDefined();
            for (const file of CONPTY_FILES[arch]) {
                expect(block).toContain(`("${file.name}","${file.sha256}"`);
            }
        }
    });

    it('find a missing file and a changed one', () => {
        const folder = mkdtempSync(join(tmpdir(), 'trc-conpty-'));
        const [dll, console] = CONPTY_FILES.x64;
        expect(fileProblems(folder, 'x64')).toHaveLength(2);
        for (const file of [dll, console]) {
            if (file !== undefined) {
                mkdirSync(dirname(join(folder, file.inPackage)), { recursive: true });
                writeFileSync(join(folder, file.inPackage), 'changed');
            }
        }
        expect(fileProblems(folder, 'x64')).toEqual(
            [dll, console].map(
                (file) => `${file?.inPackage} has SHA-256 ${sha256(Buffer.from('changed'))}, not ${file?.sha256}`,
            ),
        );
    });
});
