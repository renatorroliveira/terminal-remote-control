import type { ErrorCode, ServerMessage, SessionInfo } from '@trc/protocol';
import type { ConnectionState, ConnectTarget, DaemonRemoval } from '../../shared/connection';
import { parseHostAddress } from '../../shared/host-address';
import { DEFAULT_INSTALL_ROOT, type DefaultShell, isInstallRoot, type KnownHost } from '../../shared/hosts';
import { type ClientRequest, HostRequestError } from '../connection/host-client';
import type { CommandDirection, CommandMove, CommandOutput } from '../terminal/command-navigator';
import type { FindResult } from '../terminal/find';
import type { TerminalLink } from '../terminal/hyperlinks';
import type { TerminalConnection } from '../terminal/terminal-view';
import type {
    AttachFailure,
    KnownHostStore,
    NewSessionOptions,
    TerminalHost,
    WorkspaceClient,
} from './workspace-controller';

/** A login bash session for tests. */
export function bashSession(id: string): SessionInfo {
    return {
        id,
        order: 0,
        state: 'running',
        profile: {
            id: 'login',
            name: 'bash',
            origin: 'login',
            kind: 'bash',
            path: '/bin/bash',
            args: [],
            login: true,
            env: {},
            integration: 'off',
        },
        size: { cols: 120, rows: 40 },
    };
}

/** A host client that records calls and lets a test push connection states. */
export class FakeWorkspaceClient implements WorkspaceClient {
    readonly calls: string[] = [];
    readonly #states = new Map<string, (state: ConnectionState) => void>();
    readonly #messages = new Map<string, (message: ServerMessage) => void>();
    readonly #sessions: readonly SessionInfo[];

    /** A client whose daemons list `sessions`. */
    constructor(sessions: readonly SessionInfo[] = []) {
        this.#sessions = sessions;
    }

    /** Pushes a connection state for a host. */
    push(hostId: string, state: ConnectionState): void {
        this.#states.get(hostId)?.(state);
    }

    /** Pushes a daemon message for a host. */
    message(hostId: string, message: ServerMessage): void {
        this.#messages.get(hostId)?.(message);
    }

    /** Records the connect. */
    connect(hostId: string, target: ConnectTarget): void {
        this.calls.push(`connect ${hostId} ${target.destination}`);
    }

    /** Records the retry. */
    retry(hostId: string): void {
        this.calls.push(`retry ${hostId}`);
    }

    /** Records that the host stops retrying. */
    stopRetrying(hostId: string): void {
        this.calls.push(`stop-retrying ${hostId}`);
    }

    /** Records the disconnect. */
    disconnect(hostId: string): void {
        this.calls.push(`disconnect ${hostId}`);
    }

    /** How the next daemon removal ends. */
    removal: DaemonRemoval = { kind: 'removed', kept: [] };

    /** Records the removal and closes the host's connection, as the connection host does. */
    removeDaemon(hostId: string): Promise<DaemonRemoval> {
        this.calls.push(`remove-daemon ${hostId}`);
        this.#states.get(hostId)?.({ status: 'closed' });
        return Promise.resolve(this.removal);
    }

    /** Records the accepted key. */
    acceptHostKey(hostId: string, fingerprint: string): void {
        this.calls.push(`accept ${hostId} ${fingerprint}`);
    }

    /** Records the rejected key. */
    rejectHostKey(hostId: string): void {
        this.calls.push(`reject ${hostId}`);
    }

    /** Keeps the host's state listener. */
    onState(hostId: string, listener: (state: ConnectionState) => void): () => void {
        this.#states.set(hostId, listener);
        return () => this.#states.delete(hostId);
    }

    /** Keeps the host's message listener. */
    onMessage(hostId: string, listener: (message: ServerMessage) => void): () => void {
        this.#messages.set(hostId, listener);
        return () => this.#messages.delete(hostId);
    }

    /** Every request but the session and profile lists, which each connection asks for, in order. */
    readonly requests: ClientRequest[] = [];

    /** Request types the daemon refuses, with the code it refuses them with. */
    readonly refused = new Map<ClientRequest['type'], ErrorCode | 'disconnected'>();

    /** Answers the session list and profile requests, refuses the `refused` ones and acknowledges the rest. */
    request(_hostId: string, request: ClientRequest): Promise<ServerMessage> {
        const refusal = this.refused.get(request.type);
        if (refusal !== undefined) {
            return Promise.reject(new HostRequestError(refusal, `${request.type} refused`));
        }
        if (request.type === 'listSessions') {
            return Promise.resolve({ type: 'sessions', requestId: 1, sessions: [...this.#sessions] });
        }
        if (request.type === 'listProfiles') {
            const profiles = [bashSession('x').profile, { ...bashSession('x').profile, id: 'zsh', name: 'zsh' }];
            return Promise.resolve({ type: 'profiles', requestId: 1, profiles });
        }
        this.requests.push(request);
        return Promise.resolve({ type: 'done', requestId: 1 });
    }
}

/** A terminal area that records what it shows and creates the sessions it is given. */
export class FakeTerminalHost implements TerminalHost {
    /** Ignores the element the terminals would mount in. */
    attach(): void {
        return;
    }

    readonly shown: string[] = [];
    readonly closed: string[] = [];
    readonly #created: SessionInfo[];

    /** A terminal area whose `create` returns `created` in order. */
    constructor(created: readonly SessionInfo[] = []) {
        this.#created = [...created];
    }

    /** Records the shown session. */
    show(key: string): void {
        this.shown.push(key);
    }

    /** The options of every create, in order. */
    readonly options: (NewSessionOptions | undefined)[] = [];

    /** Returns the next prepared session. */
    create(_hostId: string, options?: NewSessionOptions): Promise<SessionInfo> {
        this.options.push(options);
        const next = this.#created.shift();
        return next === undefined ? Promise.reject(new Error('no session prepared')) : Promise.resolve(next);
    }

    /** Records the closed host. */
    closeHost(hostId: string): void {
        this.closed.push(hostId);
    }

    /** Records the closed session. */
    closeSession(key: string): void {
        this.closed.push(key);
    }

    /** Sessions whose info reached their terminal, latest last. */
    readonly updated: SessionInfo[] = [];

    /** Records the session's info. */
    updateSession(_key: string, session: SessionInfo): void {
        this.updated.push(session);
    }

    /** Whether Tab focus mode is on, and how often send-next-key was asked for. */
    tabFocusMode = false;
    nextKeys = 0;

    /** How often the app asked to focus the open terminal. */
    focused = 0;

    /** Counts the request, and reports that a terminal took focus once a session was shown. */
    focusOpen(): boolean {
        this.focused += 1;
        return this.shown.length > 0;
    }

    /** Records Tab focus mode. */
    setTabFocusMode(on: boolean): void {
        this.tabFocusMode = on;
    }

    /** Counts the request, when a session is shown. */
    sendNextKey(): boolean {
        this.nextKeys += this.shown.length > 0 ? 1 : 0;
        return this.shown.length > 0;
    }

    /** Never waits for a key. */
    passingNextKey(): boolean {
        return false;
    }

    /** The links the open terminal shows. */
    links: readonly TerminalLink[] = [];

    /** Returns the links set in {@link FakeTerminalHost.links}. */
    visibleLinks(): readonly TerminalLink[] {
        return this.links;
    }

    /** Hosts reported unreachable, and hosts whose terminals re-attached. */
    readonly unreachable = new Set<string>();
    readonly reattached: string[] = [];

    /** Records whether a host's terminals may send input. */
    setHostConnection(hostId: string, connection: TerminalConnection): void {
        if (connection === 'connected') {
            this.unreachable.delete(hostId);
        } else {
            this.unreachable.add(hostId);
        }
    }

    /** Whether the open terminal lacks rows a resync skipped, and how often the gap was filled. */
    gap = false;
    fills = 0;

    /** Says whether the open terminal lacks rows. */
    hasGap(): boolean {
        return this.gap;
    }

    /** Fills the gap. */
    fillGap(): Promise<void> {
        this.fills += 1;
        this.gap = false;
        return Promise.resolve();
    }

    /** Records the re-attach; every terminal attaches again. */
    reattachHost(hostId: string): Promise<readonly AttachFailure[]> {
        this.reattached.push(hostId);
        return Promise.resolve([]);
    }

    /** Whether review mode is open, and the searches asked for. */
    reviewOpen = false;
    readonly searches: string[] = [];
    /** How many matches the next search finds. */
    matches = 0;
    #index = -1;

    /** Toggles review mode when a session is shown. */
    toggleReview(): boolean {
        this.reviewOpen = this.shown.length > 0 && !this.reviewOpen;
        return this.shown.length > 0;
    }

    /** Records the search; a `(` query is an invalid expression. */
    find(query: string, options: { readonly regex: boolean }): FindResult | undefined {
        this.searches.push(query);
        if (this.shown.length === 0) {
            return undefined;
        }
        if (options.regex && query === '(') {
            return 'invalid';
        }
        this.#index = this.matches - 1;
        return { index: this.#index, count: this.matches };
    }

    /** Steps through the prepared matches. */
    findStep(direction: 'next' | 'previous'): FindResult | undefined {
        if (this.matches === 0) {
            return { index: -1, count: 0 };
        }
        this.#index = (this.#index + (direction === 'next' ? 1 : -1) + this.matches) % this.matches;
        return { index: this.#index, count: this.matches };
    }

    /** Records that the search ended. */
    endFind(): void {
        this.searches.push('<end>');
    }

    /** Where the next command move ends, while a session is shown. */
    move: CommandMove = { kind: 'unavailable', reason: 'none' };
    /** What the last command printed, while a session is shown. */
    output: CommandOutput = { kind: 'unavailable', reason: 'none' };
    /** The command moves asked for. */
    readonly commandSteps: CommandDirection[] = [];

    /** Records the move and returns the prepared one. */
    commandStep(direction: CommandDirection): CommandMove | undefined {
        this.commandSteps.push(direction);
        return this.shown.length > 0 ? this.move : undefined;
    }

    /** The prepared output. */
    lastCommandOutput(): CommandOutput | undefined {
        return this.shown.length > 0 ? this.output : undefined;
    }

    /** The prepared output, as selected. */
    selectLastCommandOutput(): CommandOutput | undefined {
        return this.lastCommandOutput();
    }

    /** The terminal text size, in percent. */
    zoom = 100;

    /** Records the text size. */
    setZoom(zoom: number): void {
        this.zoom = zoom;
    }

    /** Every paste, as session and text. */
    readonly pasted: (readonly [string, string])[] = [];

    /** Records the paste. */
    paste(key: string, text: string): void {
        this.pasted.push([key, text]);
    }
}

/** A known-host store in memory, numbering hosts `host-0`, `host-1`, ... */
export class FakeKnownHostStore implements KnownHostStore {
    readonly #hosts: KnownHost[];

    /** A store that already knows `known`. */
    constructor(known: readonly KnownHost[] = []) {
        this.#hosts = [...known];
    }

    /** The hosts added so far. */
    list(): Promise<readonly KnownHost[]> {
        return Promise.resolve([...this.#hosts]);
    }

    /** Adds a host, or rejects an address ssh could not use. */
    add(address: string): Promise<KnownHost> {
        const parsed = parseHostAddress(address);
        if (parsed === undefined) {
            return Promise.reject(new Error('not a host address'));
        }
        const host: KnownHost = {
            id: `host-${this.#hosts.length}`,
            address: parsed,
            installRoot: DEFAULT_INSTALL_ROOT,
        };
        this.#hosts.push(host);
        return Promise.resolve(host);
    }

    /** Offers what `suggested` holds. */
    suggested: readonly string[] = [];
    suggestions(): Promise<readonly string[]> {
        return Promise.resolve(this.suggested);
    }

    /** Forgets a host. */
    remove(id: string): Promise<void> {
        const index = this.#hosts.findIndex((host) => host.id === id);
        if (index >= 0) {
            this.#hosts.splice(index, 1);
        }
        return Promise.resolve();
    }

    /** Lets a host's programs write the clipboard, or stops them. */
    setClipboardWrites(id: string, allowed: boolean): Promise<KnownHost> {
        const index = this.#hosts.findIndex((host) => host.id === id);
        const found = this.#hosts[index];
        if (found === undefined) {
            return Promise.reject(new Error(`no host ${id}`));
        }
        const { allowClipboardWrites: _previous, ...host } = found;
        const changed = allowed ? { ...host, allowClipboardWrites: true } : host;
        this.#hosts[index] = changed;
        return Promise.resolve(changed);
    }

    /** Marks a host whose daemon was removed, or clears the mark. */
    setDaemonRemoved(id: string, removed: boolean): Promise<KnownHost> {
        const index = this.#hosts.findIndex((host) => host.id === id);
        const found = this.#hosts[index];
        if (found === undefined) {
            return Promise.reject(new Error(`no host ${id}`));
        }
        const { daemonRemoved: _previous, ...host } = found;
        const changed = removed ? { ...host, daemonRemoved: true } : host;
        this.#hosts[index] = changed;
        return Promise.resolve(changed);
    }

    /** Sets a host's default shell, or gives its login shell back. */
    setDefaultShell(id: string, shell: DefaultShell | undefined): Promise<KnownHost> {
        const index = this.#hosts.findIndex((host) => host.id === id);
        const found = this.#hosts[index];
        if (found === undefined) {
            return Promise.reject(new Error(`no host ${id}`));
        }
        const { defaultShell: _previous, ...host } = found;
        const changed = shell === undefined ? host : { ...host, defaultShell: shell };
        this.#hosts[index] = changed;
        return Promise.resolve(changed);
    }

    /** Starts a host's new shells with shell integration, or without it. */
    setShellIntegration(id: string, on: boolean): Promise<KnownHost> {
        const index = this.#hosts.findIndex((host) => host.id === id);
        const found = this.#hosts[index];
        if (found === undefined) {
            return Promise.reject(new Error(`no host ${id}`));
        }
        const { shellIntegrationOff: _previous, ...host } = found;
        const changed = on ? host : { ...host, shellIntegrationOff: true };
        this.#hosts[index] = changed;
        return Promise.resolve(changed);
    }

    setInstallRoot(id: string, installRoot: string): Promise<KnownHost> {
        const index = this.#hosts.findIndex((host) => host.id === id);
        const host = this.#hosts[index];
        if (host === undefined || !isInstallRoot(installRoot)) {
            return Promise.reject(new Error('not an install location'));
        }
        const moved = { ...host, installRoot };
        this.#hosts[index] = moved;
        return Promise.resolve(moved);
    }
}
