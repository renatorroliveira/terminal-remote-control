import { join } from 'node:path';
import { z } from 'zod';
import {
    type LinkCheck,
    linkOrigin,
    MAX_LINK_LENGTH,
    matchesPrefix,
    normalizeLink,
    reachesNetworkShare,
} from '../shared/links';
import { fileLinkAction, type InspectPath } from './file-links';
import { JsonStore } from './json-store';

/** Opens a URL in the app the OS assigns to its scheme, as `shell.openExternal` does. */
export type OpenExternal = (url: string) => Promise<void>;

/** How the service reaches the files `file:` links name. */
export interface FileActions {
    /** Shows the file selected in its folder, as `shell.showItemInFolder` does, without opening it. */
    readonly reveal: (path: string) => void;
    /** Finds what a path leads to, following links. */
    readonly inspect: InspectPath;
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
 * (P-106). A `file:` link opens only a document type or a plain folder; anything else, which opening might run, is
 * shown in its folder instead (SEC-06, P-113).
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
        if (!link.startsWith('file:')) {
            await this.#openExternal(link);
            return;
        }
        const action = await fileLinkAction(link, this.#platform, this.#files.inspect);
        if (action.kind === 'open') {
            await this.#openExternal(action.url);
        } else if (action.kind === 'reveal') {
            this.#files.reveal(action.path);
        }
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
