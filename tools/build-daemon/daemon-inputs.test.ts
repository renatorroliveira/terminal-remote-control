import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { changedSince, daemonInputs } from './daemon-inputs.ts';

/** A repository with one crate's sources, test and manifest, and the workspace's lock file and libghostty-vt pin. */
const FILES = [
    'crates/trcd/src/main.rs',
    'crates/trcd/shell-integration/powershell/trc.ps1',
    'crates/trcd/build.rs',
    'crates/trcd/Cargo.toml',
    'crates/trcd/tests/windows.rs',
    'crates/trcd/tests/fixtures/output.bin',
    'Cargo.toml',
    'Cargo.lock',
    'tools/libghostty.manifest',
];
const BUILT_AT = Date.UTC(2026, 11, 18, 12);

const roots: string[] = [];

/** A scratch repository holding `FILES`, each last changed an hour before the daemon was built. */
function repository(): string {
    const root = mkdtempSync(join(tmpdir(), 'trc-daemon-inputs-'));
    roots.push(root);
    for (const file of FILES) {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), '');
        touch(root, file, BUILT_AT - 3_600_000);
    }
    return root;
}

function touch(root: string, file: string, at: number): void {
    utimesSync(join(root, file), new Date(at), new Date(at));
}

afterEach(() => {
    for (const root of roots.splice(0)) {
        rmSync(root, { recursive: true, force: true });
    }
});

describe('daemonInputs (US-6.2, US-6.3)', () => {
    it("takes each crate's sources, build script, scripts and manifest, and the workspace's, but no test", () => {
        const root = repository();
        const inputs = daemonInputs(root).map((file) => file.slice(root.length + 1).replaceAll('\\', '/'));
        expect([...inputs].sort()).toEqual(
            [
                'crates/trcd/src/main.rs',
                'crates/trcd/shell-integration/powershell/trc.ps1',
                'crates/trcd/build.rs',
                'crates/trcd/Cargo.toml',
                'Cargo.toml',
                'Cargo.lock',
                'tools/libghostty.manifest',
            ].sort(),
        );
    });
});

describe('changedSince', () => {
    it('names an input changed after the build, and ignores a test changed after it', () => {
        const root = repository();
        touch(root, 'crates/trcd/tests/windows.rs', BUILT_AT + 60_000);
        expect(changedSince(daemonInputs(root), BUILT_AT)).toBeUndefined();
        touch(root, 'crates/trcd/shell-integration/powershell/trc.ps1', BUILT_AT + 60_000);
        expect(changedSince(daemonInputs(root), BUILT_AT)).toBe(
            join(root, 'crates/trcd/shell-integration/powershell/trc.ps1'),
        );
    });

    it('counts a file gone by the time it is read as unchanged', () => {
        expect(changedSince([join(tmpdir(), 'trc-no-such-input')], BUILT_AT)).toBeUndefined();
    });
});
