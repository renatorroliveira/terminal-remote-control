import type { KeyHost } from '../../shared/connection';
import { parseHostAddress } from '../../shared/host-address';

/** Whose key it is, for the texts that name its machine (US-1.2.1, US-1.2.2). */
export type KeyOwner = 'host' | 'alias' | 'jump';

const DEFAULT_PORT = 22;

/**
 * Whose key ssh was presented, on the way to the host the app names `name`: the host's own, which `name` names
 * already; the host's under the name ssh has for it, as for an alias of the SSH configuration; or a jump host's. The
 * user compares the fingerprint with that machine's, so the texts must name it and no other.
 */
export function keyOwner(name: string, key: KeyHost): KeyOwner {
    if (key.jump === true) {
        return 'jump';
    }
    return knownHostsName(name) === key.host.toLowerCase() ? 'host' : 'alias';
}

/** A host as the user typed it, in known_hosts form: without the user, and with a port only when it isn't 22. */
function knownHostsName(name: string): string {
    const { destination, port = DEFAULT_PORT } = parseHostAddress(name) ?? { destination: name };
    const host = destination.slice(destination.lastIndexOf('@') + 1).toLowerCase();
    return port === DEFAULT_PORT ? host : `[${host}]:${port}`;
}
