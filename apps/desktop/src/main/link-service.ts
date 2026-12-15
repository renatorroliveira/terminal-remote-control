import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
    type LinkCheck,
    linkOrigin,
    MAX_LINK_LENGTH,
    matchesPrefix,
    normalizeLink,
    reachesNetworkShare,
    runsWhenOpened,
} from '../shared/links';
import { JsonStore } from './json-store';

/** Opens a URL in the app the OS assigns to its scheme, as `shell.openExternal` does. */
export type OpenExternal = (url: string) => Promise<void>;

/** What the service does with a file a link names, rather than opening it, when opening would run it. */
export interface FileActions {
    /** Shows the file selected in its folder, as `shell.showItemInFolder` does, without opening it. */
    readonly reveal: (path: string) => void;
    /** Whether the file is a program by its mode, which macOS runs in Terminal when it is opened. */
    readonly isExecutable: (path: string) => Promise<boolean>;
}

/** Whether a regular file has an execute bit set; a missing file is not. */
export async function hasExecuteBit(path: string): Promise<boolean> {
    try {
        const found = await stat(path);
        return found.isFile() && (found.mode & 0o111) !== 0;
    } catch {
        return false;
    }
}

const PREFIXES: z.ZodType<readonly string[]> = z
    .array(z.unknown())
    .transform((items) =>
        items.filter((item): item is string => typeof item === 'string' && item.length <= MAX_LINK_LENGTH),
    );

/**
 * Opens links from the terminal (US-1.12.3, US-1.12.4). A link opens without asking only when it starts with a
 * prefix in `accept_urls.json` in the TRC home; otherwise the renderer confirms it first, and the confirmation can
 * trust the link's origin. Targets the app must never open are refused (SEC-06), and on Windows network shares too
 * (P-106). A `file:` link to a program, a script, a shortcut or an installer, which opening would run, shows the file
 * in its folder instead (SEC-06, P-113).
 */
export class LinkService {
    readonly #store: JsonStore<readonly string[]>;
    readonly #openExternal: OpenExternal;
    readonly #platform: NodeJS.Platform;
    readonly #files: FileActions;
    #last: Promise<unknown> = Promise.resolve();

    /** Links trusted in `home`'s `accept_urls.json`, opened with `openExternal` on `platform`, or by `files`. */
    constructor(home: string, openExternal: OpenExternal, platform: NodeJS.Platform, files: FileActions) {
        this.#store = new JsonStore(join(home, 'accept_urls.json'), PREFIXES, []);
        this.#openExternal = openExternal;
        this.#platform = platform;
        this.#files = files;
    }

    /** The link as it would open, its origin and whether it is trusted; undefined for a target never opened. */
    async check(target: string): Promise<LinkCheck | undefined> {
        const link = this.#opens(target);
        if (link === undefined) {
            return undefined;
        }
        const prefixes = await this.#store.read();
        return {
            target: link,
            origin: linkOrigin(link),
            trusted: prefixes.some((prefix) => matchesPrefix(link, prefix)),
        };
    }

    /** Opens a link the user confirmed or trusts, first trusting its origin when `trustOrigin` is set. */
    async open(target: string, trustOrigin: boolean): Promise<void> {
        const link = this.#opens(target);
        if (link === undefined) {
            return;
        }
        const origin = linkOrigin(link);
        if (trustOrigin && origin !== undefined) {
            await this.#trust(origin);
        }
        const runnable = await this.#runnableFile(link);
        if (runnable !== undefined) {
            this.#files.reveal(runnable);
            return;
        }
        await this.#openExternal(link);
    }

    /** The path of the file a `file:` link names when opening it would run it, or undefined. */
    async #runnableFile(link: string): Promise<string | undefined> {
        if (!link.startsWith('file:')) {
            return undefined;
        }
        const path = fileURLToPath(link, { windows: this.#platform === 'win32' });
        const runs =
            runsWhenOpened(path, this.#platform) ||
            (this.#platform !== 'win32' && (await this.#files.isExecutable(path)));
        return runs ? path : undefined;
    }

    #opens(target: string): string | undefined {
        const link = normalizeLink(target);
        return link !== undefined && this.#platform === 'win32' && reachesNetworkShare(link) ? undefined : link;
    }

    #trust(prefix: string): Promise<void> {
        const next = this.#last.then(async () => {
            const prefixes = await this.#store.read();
            if (!prefixes.includes(prefix)) {
                await this.#store.write([...prefixes, prefix]);
            }
        });
        this.#last = next.catch(() => undefined);
        return next;
    }
}
