import type { ClientMessage, ServerMessage } from '@trc/protocol';
import type { ConnectionState, ConnectTarget, DaemonRemoval, HostEvent, HostRequest } from '../../shared/connection';
import { type EnableOptions, Reconnector } from '../connection/reconnector';
import type { AppLogger } from '../logging/app-log';
import { OutputBatcher } from './output-batcher';
import { parseHostRequest, requestProblem } from './requests';

/** What a host connection reports. */
export interface ConnectionListener {
    state(state: ConnectionState): void;
    message(message: ServerMessage): void;
    output(stream: number, data: Uint8Array): void;
}

/** The host connection operations the router uses. Each returns `false` when the connection cannot take it. */
export interface HostConnectionLike {
    /** The current lifecycle state. */
    readonly state: ConnectionState;
    connect(): Promise<void>;
    send(message: ClientMessage): boolean;
    input(stream: number, data: Uint8Array): boolean;
    credit(stream: number, bytes: number): boolean;
    acceptHostKey(fingerprint: string): Promise<void>;
    rejectHostKey(): void;
    /** Pings now with a short timeout, so a connection a wake or network change broke is noticed at once. */
    checkAlive(): void;
    close(): void;
    /**
     * Has a connected daemon stop every session, with `graceMs` between the stop signals, then ends the connection
     * and removes the daemon from the host over a new one (US-3.3.3).
     */
    removeDaemon(graceMs?: number): Promise<DaemonRemoval>;
}

/** Creates the connection for a host. */
export type CreateConnection = (
    hostId: string,
    target: ConnectTarget,
    listener: ConnectionListener,
) => HostConnectionLike;

/** One host's connection, where it leads, and what reconnects it. */
interface HostRoute {
    readonly connection: HostConnectionLike;
    readonly target: ConnectTarget;
    readonly reconnector: Reconnector;
    /** Whether a daemon answered there, so the host's sessions are that daemon's. */
    answered: boolean;
}

/**
 * Routes validated renderer requests to one connection per host, and posts connection events back: states and
 * control messages at once, terminal output batched, with output always flushed before a control message. Each host
 * the user or the launch connected reconnects by itself after a loss (US-2.2.2), until the user disconnects or stops
 * retrying.
 */
export class ConnectionRouter {
    readonly #post: (event: HostEvent) => void;
    readonly #create: CreateConnection;
    readonly #log: AppLogger;
    readonly #localRoot: string | undefined;
    readonly #hosts = new Map<string, HostRoute>();
    readonly #batcher: OutputBatcher;

    /**
     * Creates a router posting with `post` and making connections with `create`; `localRoot` is This computer's
     * install location, the one local target it takes (US-4.2.4).
     */
    constructor(
        post: (event: HostEvent) => void,
        create: CreateConnection,
        log: AppLogger,
        localRoot: string | undefined,
    ) {
        this.#post = post;
        this.#create = create;
        this.#log = log;
        this.#localRoot = localRoot;
        this.#batcher = new OutputBatcher((hostId, stream, data) => post({ type: 'output', hostId, stream, data }));
    }

    /** After a wake or a network change: reconnects every waiting host now and checks every connected one (US-2.2.2). */
    retryAll(): void {
        for (const { connection, reconnector } of this.#hosts.values()) {
            reconnector.retryNow();
            if (connection.state.status === 'connected') {
                connection.checkAlive();
            }
        }
    }

    /** Handles one message from the renderer. */
    handle(raw: unknown): void {
        const request = parseHostRequest(raw, this.#localRoot);
        if (request === undefined) {
            this.#log.warn('invalid request', { ...requestKind(raw), problem: requestProblem(raw) });
            return;
        }
        this.#route(request);
    }

    #route(request: HostRequest): void {
        const existing = this.#hosts.get(request.hostId)?.connection;
        switch (request.type) {
            case 'connect':
                this.#connect(request.hostId, this.#connectionFor(request.hostId, request.target), {
                    restore: request.restore === true,
                });
                break;
            case 'send':
                this.#deliver(request.hostId, 'request', (connection) => connection.send(request.message));
                break;
            case 'input':
                this.#deliver(request.hostId, 'input', (connection) => connection.input(request.stream, request.data));
                break;
            case 'credit':
                this.#deliver(request.hostId, 'credit', (connection) =>
                    connection.credit(request.stream, request.bytes),
                );
                break;
            case 'accept-host-key':
                this.#accept(existing, request.hostId, request.fingerprint);
                break;
            case 'reject-host-key':
                existing?.rejectHostKey();
                break;
            case 'disconnect':
                this.#hosts.get(request.hostId)?.reconnector.disable();
                existing?.close();
                break;
            case 'stop-retrying':
                this.#stopRetrying(request.hostId, existing);
                break;
            case 'remove-daemon':
                this.#removeDaemon(
                    request.hostId,
                    this.#connectionToDaemon(request.hostId, request.target),
                    request.graceMs,
                );
                break;
        }
    }

    /**
     * Stops the host reconnecting first, as the daemon's core exits once its sessions are stopped, then removes the
     * daemon and reports how that went; the host stays disconnected.
     */
    #removeDaemon(hostId: string, connection: HostConnectionLike, graceMs: number | undefined): void {
        this.#hosts.get(hostId)?.reconnector.disable();
        void connection
            .removeDaemon(graceMs)
            .catch((error: unknown): DaemonRemoval => ({
                kind: 'failed',
                failure: { kind: 'other', details: error instanceof Error ? error.message : String(error) },
            }))
            .then((removal) => this.#post({ type: 'daemon-removed', hostId, removal }));
    }

    /** Connects, or retries at once when the host is waiting to reconnect; from now on it reconnects by itself. */
    #connect(hostId: string, connection: HostConnectionLike, options: EnableOptions = {}): void {
        const reconnector = this.#hosts.get(hostId)?.reconnector;
        reconnector?.enable(options);
        if (reconnector?.waiting === true) {
            reconnector.retryNow();
        } else {
            void connection.connect();
        }
    }

    #stopRetrying(hostId: string, connection: HostConnectionLike | undefined): void {
        const reconnector = this.#hosts.get(hostId)?.reconnector;
        if (connection === undefined || reconnector?.waiting !== true) {
            return;
        }
        reconnector.disable();
        this.#post({ type: 'state', hostId, state: connection.state });
    }

    #accept(connection: HostConnectionLike | undefined, hostId: string, fingerprint: string): void {
        connection?.acceptHostKey(fingerprint).catch((error: unknown) => {
            this.#log.error('host key not recorded', { hostId, error: String(error) });
        });
    }

    #deliver(
        hostId: string,
        what: 'request' | 'input' | 'credit',
        action: (connection: HostConnectionLike) => boolean,
    ): void {
        const connection = this.#hosts.get(hostId)?.connection;
        if (connection === undefined || !action(connection)) {
            this.#post({ type: 'refused', hostId, reason: 'not-connected', what });
        }
    }

    /**
     * The host's connection to `target`. A target that changed, as when the user moves the install location, takes
     * effect here (US-1.4.3): the new connection takes the old one's place unseen, since `closed` would drop the host's
     * sessions from the list. A live connection stays, with the sessions and the daemon it has, until it is closed.
     */
    #connectionFor(hostId: string, target: ConnectTarget): HostConnectionLike {
        const existing = this.#hosts.get(hostId);
        if (existing === undefined) {
            return this.#open(hostId, target, this.#createReconnector(hostId));
        }
        if (existing.connection.state.status === 'connected' || sameTarget(existing.target, target)) {
            return existing.connection;
        }
        const connection = this.#open(hostId, target, existing.reconnector);
        existing.connection.close();
        return connection;
    }

    /**
     * The connection to the daemon to remove: the one that has the host's sessions, even while the host reconnects to it
     * and the user has moved the location since, or else one at `target`.
     */
    #connectionToDaemon(hostId: string, target: ConnectTarget): HostConnectionLike {
        const existing = this.#hosts.get(hostId);
        return existing?.answered === true ? existing.connection : this.#connectionFor(hostId, target);
    }

    #createReconnector(hostId: string): Reconnector {
        return new Reconnector(
            () => void this.#hosts.get(hostId)?.connection.connect(),
            (state) => this.#post({ type: 'state', hostId, state }),
        );
    }

    /** Makes the host's connection, whose events count until another takes its place. */
    #open(hostId: string, target: ConnectTarget, reconnector: Reconnector): HostConnectionLike {
        const isCurrent = (): boolean => this.#hosts.get(hostId)?.connection === connection;
        const connection: HostConnectionLike = this.#create(hostId, target, {
            state: (state) => {
                if (isCurrent()) {
                    this.#onState(hostId, reconnector, state);
                }
            },
            message: (message) => {
                if (isCurrent()) {
                    this.#batcher.flushAll();
                    this.#post({ type: 'message', hostId, message });
                }
            },
            output: (stream, data) => {
                if (isCurrent()) {
                    this.#batcher.add(hostId, stream, data);
                }
            },
        });
        this.#hosts.set(hostId, { connection, target, reconnector, answered: false });
        return connection;
    }

    #onState(hostId: string, reconnector: Reconnector, state: ConnectionState): void {
        this.#batcher.flushAll();
        const route = this.#hosts.get(hostId);
        if (route !== undefined && state.status === 'connected') {
            route.answered = true;
        }
        if (!reconnector.retries(state)) {
            this.#post({ type: 'state', hostId, state });
        }
        reconnector.onState(state);
        if (state.status === 'closed') {
            reconnector.disable();
            this.#hosts.delete(hostId);
        }
    }
}

function sameTarget(one: ConnectTarget, other: ConnectTarget): boolean {
    return (
        one.destination === other.destination &&
        one.port === other.port &&
        one.installRoot === other.installRoot &&
        one.local === other.local
    );
}

const CLIENT_MESSAGE_KINDS = {
    hello: true,
    ping: true,
    listSessions: true,
    listProfiles: true,
    create: true,
    rename: true,
    reorder: true,
    stop: true,
    restart: true,
    close: true,
    attach: true,
    refresh: true,
    detach: true,
    setSessionOptions: true,
    clearScrollback: true,
    restartDaemon: true,
    removeDaemon: true,
    resize: true,
} as const satisfies Record<ClientMessage['type'], true>;
const CLIENT_MESSAGE_TYPES: ReadonlySet<string> = new Set(Object.keys(CLIENT_MESSAGE_KINDS));

const REQUEST_TYPES: ReadonlySet<string> = new Set<HostRequest['type']>([
    'connect',
    'send',
    'input',
    'credit',
    'accept-host-key',
    'reject-host-key',
    'disconnect',
    'stop-retrying',
    'remove-daemon',
]);

/**
 * What kind of request a malformed one claimed to be, and for `send` which message, named only from the known kinds,
 * so a log line never holds what the renderer sent.
 */
function requestKind(raw: unknown): { readonly request: string; readonly message: string | undefined } {
    const type = typeOf(raw);
    const request = type !== undefined && REQUEST_TYPES.has(type) ? type : 'other';
    if (request !== 'send') {
        return { request, message: undefined };
    }
    const message = typeOf((raw as { readonly message?: unknown }).message);
    return { request, message: message !== undefined && CLIENT_MESSAGE_TYPES.has(message) ? message : 'other' };
}

function typeOf(value: unknown): string | undefined {
    if (typeof value !== 'object' || value === null || !('type' in value)) {
        return undefined;
    }
    return typeof value.type === 'string' ? value.type : undefined;
}
