import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, join, parse } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { z } from 'zod';
import type { AppLogger, LogFields } from '../connection-host/logging/app-log';

/** How a failed replacement is retried: up to 1 s in all (P-95). */
const REPLACE_ATTEMPTS = 10;
const REPLACE_PAUSE_MS = 100;
/** The errors Windows gives a rename while another process, such as an antivirus or the indexer, holds the file. */
const SHARING_ERRORS: ReadonlySet<string> = new Set(['EPERM', 'EACCES', 'EBUSY']);

/** How {@link replaceFile} renames and waits, and on which platform; the real ones unless a test says otherwise. */
export interface ReplaceOptions {
    readonly rename?: (from: string, to: string) => Promise<void>;
    readonly pause?: (ms: number) => Promise<unknown>;
    readonly platform?: NodeJS.Platform;
}

/**
 * Renames `from` over `to`, retrying on Windows for up to 1 s when it reports the file in use, as an antivirus or the
 * indexer can hold the old file for a moment (P-95); any other error, or the last one, is thrown.
 */
export async function replaceFile(
    from: string,
    to: string,
    { rename: rename_ = rename, pause = sleep, platform = process.platform }: ReplaceOptions = {},
): Promise<void> {
    const attempts = platform === 'win32' ? REPLACE_ATTEMPTS : 1;
    for (let attempt = 1; ; attempt += 1) {
        try {
            await rename_(from, to);
            return;
        } catch (error) {
            const code = (error as { code?: unknown }).code;
            if (attempt >= attempts || typeof code !== 'string' || !SHARING_ERRORS.has(code)) {
                throw error;
            }
            await pause(REPLACE_PAUSE_MS);
        }
    }
}

/** How a store treats a file it cannot use in full, and where it says so. */
export interface JsonStoreOptions<T> {
    /** Reads what it can of a file the store's own schema refuses, such as every host but the mistyped one. */
    readonly salvage?: z.ZodType<T>;
    /** Gets the file's name and the kind of problem, never what the file holds (SEC-08). */
    readonly log?: AppLogger | undefined;
}

/** What a change makes of a stored value, and what it answers its caller. */
export interface Change<T, R> {
    readonly value: T;
    readonly result: R;
}

/** What a store found: nothing, a file it could not read, or one it read in full or in part. */
type Found<T> =
    | { readonly kind: 'missing' }
    | { readonly kind: 'unreadable'; readonly code: string }
    | { readonly kind: 'usable'; readonly value: T }
    | { readonly kind: 'damaged'; readonly value: T; readonly bytes: Buffer; readonly problem: string };

/** What some Windows editors start a UTF-8 file with, and JSON does not allow. */
const BYTE_ORDER_MARK = /^\ufeff/;
/** How many damaged versions of a file are kept, so a file damaged again and again cannot fill the folder. */
const KEPT_ASIDE = 5;

/**
 * One JSON file of app state (P-18): read and validated with zod, and written atomically (temporary file, fsync,
 * rename) with mode 0600 in a 0700 directory. Only a missing file counts as empty: a file it can use in part or not at
 * all is copied aside before a change replaces it, and one it cannot read is never replaced, so no mistyped or
 * locked file costs the user what it held. Fields it does not know, such as a later version's, go with the next change.
 */
export class JsonStore<T> {
    readonly #file: string;
    readonly #schema: z.ZodType<T>;
    readonly #defaults: T;
    readonly #salvage: z.ZodType<T> | undefined;
    readonly #log: AppLogger | undefined;
    /** The problem last logged, so reading the same file again says nothing new. */
    #logged: string | undefined;

    /** A store for `file`, validated by `schema`. */
    constructor(file: string, schema: z.ZodType<T>, defaults: T, { salvage, log }: JsonStoreOptions<T> = {}) {
        this.#file = file;
        this.#schema = schema;
        this.#defaults = defaults;
        this.#salvage = salvage;
        this.#log = log;
    }

    /** The stored value, what can be used of a damaged one, or the defaults when there is none. */
    async read(): Promise<T> {
        const found = await this.#find();
        return 'value' in found ? found.value : this.#defaults;
    }

    /**
     * Replaces the stored value with what `change` makes of it, keeping a damaged file aside first, and resolves with the
     * change's result; a change that gives back the value it got writes nothing. Rejects, and leaves the file, when it
     * exists but cannot be read.
     */
    async update<R>(change: (value: T) => Change<T, R>): Promise<R> {
        const found = await this.#find();
        if (found.kind === 'unreadable') {
            throw new Error(`${basename(this.#file)} exists but cannot be read (${found.code}), so it stays as it is`);
        }
        const before = 'value' in found ? found.value : this.#defaults;
        const { value, result } = change(before);
        if (value !== before) {
            const text = this.#serialize(value);
            if (found.kind === 'damaged') {
                await this.#keepAside(found.bytes);
            }
            await replaceContents(this.#file, text);
        }
        return result;
    }

    /** Replaces the stored value whatever the file holds now, for a cache that can be made again. */
    async write(value: T): Promise<void> {
        await replaceContents(this.#file, this.#serialize(value));
    }

    #serialize(value: T): string {
        return `${JSON.stringify(this.#schema.parse(value), null, 4)}\n`;
    }

    async #find(): Promise<Found<T>> {
        const found = await this.#load();
        this.#report(found);
        return found;
    }

    async #load(): Promise<Found<T>> {
        let bytes: Buffer;
        try {
            bytes = await readFile(this.#file);
        } catch (error) {
            const code = String((error as { code?: unknown }).code);
            return code === 'ENOENT' ? { kind: 'missing' } : { kind: 'unreadable', code };
        }
        let json: unknown;
        try {
            json = JSON.parse(bytes.toString('utf8').replace(BYTE_ORDER_MARK, ''));
        } catch {
            return { kind: 'damaged', value: this.#defaults, bytes, problem: 'not-json' };
        }
        const parsed = this.#schema.safeParse(json);
        if (parsed.success) {
            return { kind: 'usable', value: parsed.data };
        }
        const salvaged = this.#salvage?.safeParse(json);
        return salvaged?.success === true
            ? { kind: 'damaged', value: salvaged.data, bytes, problem: 'partly-invalid' }
            : { kind: 'damaged', value: this.#defaults, bytes, problem: 'invalid' };
    }

    /** Logs a file that cannot be used in full, once until that changes, by its name alone (SEC-08). */
    #report(found: Found<T>): void {
        const problem = 'problem' in found ? found.problem : 'code' in found ? found.code : undefined;
        if (problem !== undefined && problem !== this.#logged) {
            this.#warn(`state-file-${found.kind}`, { problem });
        }
        this.#logged = problem;
    }

    /** Logs a line about the file; a log that cannot be written must not keep the app from its state. */
    #warn(event: string, fields: LogFields): void {
        try {
            this.#log?.warn(event, { file: basename(this.#file), ...fields });
        } catch {}
    }

    /**
     * Copies a damaged file to `<name>.unusable-<n>.json` beside it, unless a copy holds the same already; with every
     * number taken, the last copy gives way, so the first loss is always kept.
     */
    async #keepAside(bytes: Buffer): Promise<void> {
        const { dir, name, ext } = parse(this.#file);
        for (let number = 1; number <= KEPT_ASIDE; number += 1) {
            const copy = join(dir, `${name}.unusable-${number}${ext}`);
            const kept = await readFile(copy).catch(ignoreMissing);
            if (kept?.equals(bytes) === true) {
                return;
            }
            if (kept === undefined || number === KEPT_ASIDE) {
                await replaceContents(copy, bytes);
                this.#warn('state-file-kept-aside', { copy: basename(copy) });
                return;
            }
        }
    }
}

/** Replaces `file` atomically, readable only by the user, and makes that last through a power loss. */
async function replaceContents(file: string, contents: string | Buffer): Promise<void> {
    const dir = dirname(file);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
    const handle = await open(temporary, 'wx', 0o600);
    try {
        await handle.writeFile(contents);
        await handle.sync();
    } finally {
        await handle.close();
    }
    await replaceFile(temporary, file).catch(async (error: unknown) => {
        await rm(temporary, { force: true }).catch(() => undefined);
        throw error;
    });
    // Windows refuses to flush a directory handle (EPERM); NTFS's metadata journal keeps the rename consistent.
    if (process.platform !== 'win32') {
        const directory = await open(dir, 'r');
        await directory.sync().finally(() => directory.close());
    }
}

function ignoreMissing(error: unknown): undefined {
    if ((error as { code?: unknown }).code !== 'ENOENT') {
        throw error;
    }
}

/** The `items` that `schema` takes, for a store's `salvage`. */
export function usable<T>(schema: z.ZodType<T>, items: readonly unknown[]): T[] {
    return items.flatMap((item) => {
        const parsed = schema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
    });
}
