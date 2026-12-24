import { join } from 'node:path';
import { z } from 'zod';
import type { AppLogger } from '../connection-host/logging/app-log';
import { HOST_ID_PATTERN } from '../shared/hosts';
import { CACHE_LIMITS, type CachedSession, type SessionCache } from '../shared/session-cache';
import { JsonStore, usable } from './json-store';

interface SessionsFile {
    readonly hosts: SessionCache;
}

const TEXT = z.string().max(CACHE_LIMITS.text);

const SESSION_FIELDS = {
    id: z.string().regex(/^[0-9a-f]{16}$/),
    name: TEXT.exactOptional(),
    title: TEXT.exactOptional(),
    shell: TEXT,
    order: z.number().int().min(0).max(1_000_000),
    state: z.enum(['starting', 'running', 'exited', 'stopped', 'failedToStart', 'unspecified']),
    restoreSeen: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).exactOptional(),
} as const;
const HOST_ID = z.string().regex(HOST_ID_PATTERN);
const SESSION_SCHEMA: z.ZodType<CachedSession> = z.strictObject(SESSION_FIELDS);

/** What `sessions.json` may hold: for each known host, what its session list showed (P-30, SEC-05.1). */
export const SESSION_CACHE_SCHEMA: z.ZodType<SessionCache> = z
    .record(HOST_ID, z.array(SESSION_SCHEMA).max(CACHE_LIMITS.sessionsPerHost))
    .refine((hosts) => Object.keys(hosts).length <= CACHE_LIMITS.hosts, 'too many hosts')
    .refine((hosts) => sessionCount(hosts) <= CACHE_LIMITS.sessions, 'too many sessions');

const FILE_SCHEMA: z.ZodType<SessionsFile> = z.strictObject({ hosts: SESSION_CACHE_SCHEMA });

/** Every session that can be shown, without the fields a later version keeps, so one bad entry hides no other. */
const SAVED_SESSION: z.ZodType<CachedSession> = z.object(SESSION_FIELDS);
const FILE_SALVAGE: z.ZodType<SessionsFile> = z.object({
    hosts: z
        .record(z.string(), z.unknown())
        .transform(usableHosts)
        .refine((hosts) => SESSION_CACHE_SCHEMA.safeParse(hosts).success),
});

/**
 * Each host's sessions as the app last listed them, kept in the TRC home's `sessions.json` (0600, written
 * atomically, read with zod) so they show at once at the next launch (US-2.3.2, P-30). The daemon stays the truth:
 * a host's own list replaces its cached one as soon as it connects, so no damaged file is kept aside.
 */
export class SessionCacheFile {
    readonly #store: JsonStore<SessionsFile>;
    #last: Promise<unknown> = Promise.resolve();

    /** The cache kept in `home`; a file it cannot use in full is logged in `log`. */
    constructor(home: string, log?: AppLogger) {
        const options = { salvage: FILE_SALVAGE, log };
        this.#store = new JsonStore(join(home, 'sessions.json'), FILE_SCHEMA, { hosts: {} }, options);
    }

    /** Every host's cached sessions; none when the file is missing or invalid. */
    async read(): Promise<SessionCache> {
        return (await this.#store.read()).hosts;
    }

    /** Replaces the cache, after any write still in progress. */
    write(hosts: SessionCache): Promise<void> {
        const next = this.#last.then(() => this.#store.write({ hosts }));
        this.#last = next.catch(() => undefined);
        return next;
    }
}

/** The hosts with at least one session that can be shown, each with those sessions. */
function usableHosts(hosts: Readonly<Record<string, unknown>>): SessionCache {
    const readable = Object.entries(hosts)
        .filter(([hostId]) => HOST_ID.safeParse(hostId).success)
        .map(([hostId, sessions]) => [hostId, usable(SAVED_SESSION, Array.isArray(sessions) ? sessions : [])] as const)
        .filter(([, sessions]) => sessions.length > 0);
    return Object.fromEntries(readable);
}

function sessionCount(hosts: SessionCache): number {
    return Object.values(hosts).reduce((count, sessions) => count + sessions.length, 0);
}
