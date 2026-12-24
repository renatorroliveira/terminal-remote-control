import {
    chmodSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { LogFields } from '../connection-host/logging/app-log';
import { JsonStore, replaceFile } from './json-store';

/** Windows has no POSIX modes; the user profile's ACL keeps these files private there (SEC-02, E6). */
const POSIX_MODES = process.platform !== 'win32';

const schema = z.strictObject({ width: z.number().int().min(0), collapsed: z.boolean() });
const defaults = { width: 280, collapsed: false };

function fresh(): string {
    return join(mkdtempSync(join(tmpdir(), 'trc-store-')), 'state', 'ui.json');
}

describe('replaceFile (P-95)', () => {
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });

    it('retries while the file is in use, then succeeds', async () => {
        let calls = 0;
        const rename = async (): Promise<void> => {
            calls += 1;
            if (calls < 3) {
                throw busy;
            }
        };
        await replaceFile('a', 'b', { rename, pause: async () => undefined, platform: 'win32' });
        expect(calls).toBe(3);
    });

    it('gives up after a second, and at once on any other error', async () => {
        let calls = 0;
        const always = async (): Promise<void> => {
            calls += 1;
            throw busy;
        };
        const windows = { rename: always, pause: async () => undefined, platform: 'win32' } as const;
        await expect(replaceFile('a', 'b', windows)).rejects.toBe(busy);
        expect(calls).toBe(10);
        const missing = Object.assign(new Error('gone'), { code: 'ENOENT' });
        const gone = async (): Promise<void> => Promise.reject(missing);
        await expect(replaceFile('a', 'b', { ...windows, rename: gone })).rejects.toBe(missing);
    });

    it('fails at once elsewhere, where a refused rename is a lasting permission error', async () => {
        let calls = 0;
        const refused = async (): Promise<void> => {
            calls += 1;
            throw Object.assign(new Error('denied'), { code: 'EACCES' });
        };
        await expect(replaceFile('a', 'b', { rename: refused, platform: 'linux' })).rejects.toThrow('denied');
        expect(calls).toBe(1);
    });
});

describe('JsonStore (P-18)', () => {
    it('returns the defaults when nothing is stored', async () => {
        expect(await new JsonStore(fresh(), schema, defaults).read()).toEqual(defaults);
    });

    it('writes atomically to a 0600 file in a 0700 directory and reads it back', async () => {
        const file = fresh();
        const store = new JsonStore(file, schema, defaults);
        await store.write({ width: 320, collapsed: true });
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ width: 320, collapsed: true });
        if (POSIX_MODES) {
            expect(statSync(file).mode & 0o777).toBe(0o600);
            expect(statSync(join(file, '..')).mode & 0o777).toBe(0o700);
        }
        expect(await new JsonStore(file, schema, defaults).read()).toEqual({ width: 320, collapsed: true });
    });

    it('falls back to the defaults for a corrupt or invalid file', async () => {
        const file = fresh();
        const store = new JsonStore(file, schema, defaults);
        await store.write(defaults);
        writeFileSync(file, '{"width": -5, "collapsed": "yes"}');
        expect(await store.read()).toEqual(defaults);
        writeFileSync(file, '{not json');
        expect(await store.read()).toEqual(defaults);
    });

    it('refuses to write a value the schema rejects', async () => {
        const store = new JsonStore(fresh(), schema, defaults);
        await expect(store.write({ width: -1, collapsed: false })).rejects.toThrow();
        await expect(store.update(() => ({ value: { width: -1, collapsed: false }, result: 0 }))).rejects.toThrow();
    });

    it('writes nothing for a change that keeps the value, and answers with the change’s result', async () => {
        const file = fresh();
        const store = new JsonStore(file, schema, defaults);
        expect(await store.update((value) => ({ value, result: value.width }))).toBe(280);
        expect(existsSync(file)).toBe(false);
        expect(await store.update((value) => ({ value: { ...value, width: 300 }, result: 'done' }))).toBe('done');
        expect(await store.read()).toEqual({ width: 300, collapsed: false });
    });

    it('leaves no temporary file behind when the rename fails', async () => {
        const file = fresh();
        mkdirSync(join(file, 'in-the-way'), { recursive: true });
        await expect(new JsonStore(file, schema, defaults).write(defaults)).rejects.toThrow();
        expect(readdirSync(dirname(file))).toEqual([basename(file)]);
    });
});

/** A store over `text`, what it logs, and the folder it is in. */
function damaged(text: string) {
    const file = fresh();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    const lines: unknown[] = [];
    const log = (event: string, fields?: LogFields): number => lines.push({ event, ...fields });
    const store = new JsonStore(file, schema, defaults, { log: { info: log, warn: log, error: log } });
    const widen = (width: number): Promise<void> =>
        store.update((value) => ({ value: { ...value, width }, result: undefined }));
    return { file, store, widen, lines };
}

/** The copies kept beside `file`, by number. */
function copies(file: string): readonly string[] {
    const names = readdirSync(dirname(file)).filter((name) => name !== basename(file));
    return names.toSorted().map((name) => `${name}: ${readFileSync(join(dirname(file), name), 'utf8')}`);
}

describe('JsonStore: files it cannot use (P-18, SEC-08)', () => {
    it('reads a file that a Windows editor saved with a byte order mark', async () => {
        const { store, lines } = damaged('\ufeff{"width": 7, "collapsed": true}');
        expect(await store.read()).toEqual({ width: 7, collapsed: true });
        expect(lines).toEqual([]);
    });

    it('keeps each damaged version once, five at most, the first ones for good', async () => {
        const { file, widen } = damaged('{ 1');
        await widen(1);
        for (const text of ['{ 1', '{ 2', '{ 3', '{ 4', '{ 5', '{ 2', '{ 6', '{ 7']) {
            writeFileSync(file, text);
            await widen(2);
        }
        expect(copies(file)).toEqual([
            'ui.unusable-1.json: { 1',
            'ui.unusable-2.json: { 2',
            'ui.unusable-3.json: { 3',
            'ui.unusable-4.json: { 4',
            'ui.unusable-5.json: { 7',
        ]);
        if (POSIX_MODES) {
            expect(statSync(join(dirname(file), 'ui.unusable-1.json')).mode & 0o777).toBe(0o600);
        }
    });

    it('leaves the damaged file when it cannot be kept aside', async () => {
        const { file, widen } = damaged('{ 1');
        mkdirSync(join(dirname(file), 'ui.unusable-1.json'));
        await expect(widen(1)).rejects.toThrow();
        expect(readFileSync(file, 'utf8')).toBe('{ 1');
    });

    it('logs the file’s name and problem once, and never what it holds', async () => {
        const { file, store, widen, lines } = damaged('{"width": "secret-host"');
        await store.read();
        await store.read();
        await widen(1);
        expect(lines).toEqual([
            { event: 'state-file-damaged', file: 'ui.json', problem: 'not-json' },
            { event: 'state-file-kept-aside', file: 'ui.json', copy: 'ui.unusable-1.json' },
        ]);
        writeFileSync(file, '{"width": "secret-host"}');
        await store.read();
        expect(lines.at(-1)).toEqual({ event: 'state-file-damaged', file: 'ui.json', problem: 'invalid' });
        expect(JSON.stringify(lines)).not.toContain('secret-host');
    });

    it('reads and changes a damaged file even when the log cannot be written, as on a full disk', async () => {
        const { file } = damaged('{ 1');
        const full = (): never => {
            throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
        };
        const store = new JsonStore(file, schema, defaults, { log: { info: full, warn: full, error: full } });
        expect(await store.read()).toEqual(defaults);
        await store.update((value) => ({ value: { ...value, width: 1 }, result: undefined }));
        expect((await store.read()).width).toBe(1);
    });

    it.runIf(POSIX_MODES && process.getuid?.() !== 0)('says that a file cannot be read, and why', async () => {
        const { file, store, widen, lines } = damaged('{"width": 5, "collapsed": true}');
        chmodSync(file, 0o000);
        expect(await store.read()).toEqual(defaults);
        await expect(widen(1)).rejects.toThrow(/ui\.json exists but cannot be read \(EACCES\)/);
        expect(lines).toEqual([{ event: 'state-file-unreadable', file: 'ui.json', problem: 'EACCES' }]);
        chmodSync(file, 0o600);
        expect(await store.read()).toEqual({ width: 5, collapsed: true });
    });
});
