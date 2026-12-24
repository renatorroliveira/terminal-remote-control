import type {
    CreateSessionSpec,
    SessionActivity,
    SessionChange,
    SessionInfo,
    SessionOptions,
    ShellProfile,
} from '@trc/protocol';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ConnectionState, DaemonRemoval } from '../../shared/connection';
import type { TrcBridge } from '../../shared/contract';
import { connectTarget, type DefaultShell, type KnownHost } from '../../shared/hosts';
import type { CachedSession, SessionCache } from '../../shared/session-cache';
import type { Settings } from '../../shared/settings';
import { type ClientRequest, type HostClient, HostRequestError } from '../connection/host-client';
import type { TerminalConnection } from '../terminal/terminal-view';
import {
    cachedSessions,
    restoredSession,
    type SessionCacheStore,
    seenRestores,
    watchSessionCache,
} from './session-cache';
import {
    commandFinishedUnseen,
    daemonActionChanged,
    EMPTY_WORKSPACE,
    type FailedAction,
    failureAcknowledged,
    type HostEntry,
    hostAdded,
    hostGroups,
    hostRemoved,
    hostRestored,
    hostStateChanged,
    hostToggled,
    hostUpdated,
    isConnected,
    profilesListed,
    restoresSeen,
    type SessionKey,
    sessionActivity,
    sessionBell,
    sessionChanged,
    sessionEndedUnseen,
    sessionKey,
    sessionOpened,
    sessionsListed,
    type Workspace,
} from './workspace-model';

export type { SessionCacheStore } from './session-cache';
export type { SessionKey } from './workspace-model';

/** The host client operations the workspace uses. */
export type WorkspaceClient = Pick<
    HostClient,
    | 'connect'
    | 'disconnect'
    | 'stopRetrying'
    | 'acceptHostKey'
    | 'rejectHostKey'
    | 'onState'
    | 'onMessage'
    | 'request'
    | 'removeDaemon'
>;

/** Where known hosts are kept: the main process's `hosts.json` (P-18). */
export type KnownHostStore = TrcBridge['hosts'];

/** Where sessions are shown: one terminal per session, kept alive while hidden. */
export interface TerminalHost {
    /** Shows a session's terminal and focuses it, attaching it the first time. */
    show(key: SessionKey, hostId: string, session: SessionInfo): void;
    /** Creates a session on a host at the terminal area's size, with the options given. */
    create(hostId: string, options?: NewSessionOptions): Promise<SessionInfo>;
    /** Lets a host's terminals send input, or refuses it while the host is disconnected or reconnecting (US-1.14.2). */
    setHostConnection(hostId: string, connection: TerminalConnection): void;
    /**
     * Attaches a reconnected host's terminals to their sessions again; each takes input once attached, and the
     * sessions that could not attach are returned with why, their terminals removed (US-1.14.2, US-1.14.3).
     */
    reattachHost(hostId: string): Promise<readonly AttachFailure[]>;
    /** Removes the terminals of a host whose connection closed. */
    closeHost(hostId: string): void;
    /** Removes the terminal of a session the daemon closed. */
    closeSession(key: SessionKey): void;
    /** Takes a session's info as the daemon lists or changes it, such as its PTY size (US-2.6.2, US-2.6.3). */
    updateSession(key: SessionKey, session: SessionInfo): void;
}

/** A terminal that could not attach to its session, and why; its terminal is removed (US-1.14.2, US-1.14.3). */
export interface AttachFailure {
    readonly key: SessionKey;
    readonly error: unknown;
}

/** The settings that change how sessions start, stop and end (US-1.7.1, US-1.10.2, US-1.10.7). */
export type SessionPreferences = Pick<Settings, 'autoClose' | 'stopGraceSeconds' | 'newSessionFolder'>;

/** What a workspace may use beyond the host client, the terminals and the known hosts. */
export interface WorkspaceOptions {
    /** The settings that change how sessions start, stop and end. */
    readonly preferences?: () => SessionPreferences;
    /** Where each host's sessions are cached for the next launch (P-30). */
    readonly cache?: SessionCacheStore;
    /**
     * Asks the user before the first session on a host that ends its sessions when the last connection closes;
     * resolves true to create it (US-2.4.4). Without it, sessions are created without asking.
     */
    readonly confirmSessionsEndAtLogout?: (hostId: string) => Promise<boolean>;
    /** This computer's name in the sidebar and wherever a host is named (US-4.2.1). */
    readonly localName?: string;
}

/** How many sessions run, on how many connected hosts, and which hosts with running sessions are not connected. */
export interface RunningSessions {
    readonly sessions: number;
    readonly hosts: number;
    /** The names of hosts that are not connected but had running sessions when last listed. */
    readonly unreachable: readonly string[];
    /** The names of the other hosts that are not connected, when there are any: what runs there, TRC can't tell. */
    readonly unlisted?: readonly string[];
}

/** What a new session may set beyond its size (US-1.7.2). */
export type NewSessionOptions = Partial<
    Pick<CreateSessionSpec, 'profileId' | 'cwd' | 'cwdReported' | 'name' | 'env' | 'options'>
>;

/** What pressing a host's connection button does now. */
export type ConnectionAction = 'connect' | 'disconnect' | 'cancel' | 'review-key' | 'retry';

/**
 * Keeps the workspace read model current from the connection host, and carries out what the sidebar asks: add,
 * connect and disconnect hosts, open and create sessions, collapse host groups (US-1.1, US-1.6, US-1.7, US-1.8). A
 * session whose program exits with code 0 is closed; one that failed stays, showing why (US-1.10.7).
 */
export class WorkspaceController {
    /** The read model the UI subscribes to. */
    readonly store: StoreApi<Workspace>;
    readonly #client: WorkspaceClient;
    readonly #terminals: TerminalHost;
    readonly #hosts: KnownHostStore;
    readonly #preferences: (() => SessionPreferences) | undefined;
    /** Hosts the app is connecting on its own, whose failures raise no dialog. */
    readonly #automatic = new Set<string>();
    /** Connection tests waiting for their host to connect or fail (US-1.1.5). */
    readonly #tests = new Map<string, (passed: boolean) => void>();
    /** Hosts the user forgot, whose late state changes are ignored. */
    readonly #forgotten = new Set<string>();
    /** Stops following each host's connection states and daemon messages. */
    readonly #unfollow = new Map<string, () => void>();
    readonly #cache: SessionCacheStore | undefined;
    readonly #confirmEndsAtLogout: ((hostId: string) => Promise<boolean>) | undefined;
    readonly #localName: string | undefined;
    #stopCache: () => void = () => undefined;
    /** The host a session was last opened or created on (US-1.7.1). */
    #lastHost: string | undefined;
    /** Told whenever a session opens, by any path. */
    readonly #openedListeners = new Set<(key: SessionKey) => void>();
    readonly #activityListeners = new Set<(key: SessionKey, activity: SessionActivity) => void>();

    /**
     * Creates an empty workspace; without `options.preferences`, the daemon's defaults and auto-close apply, and
     * without `options.cache`, no session shows before its host connects.
     */
    constructor(
        client: WorkspaceClient,
        terminals: TerminalHost,
        hosts: KnownHostStore,
        options: WorkspaceOptions = {},
    ) {
        this.#client = client;
        this.#terminals = terminals;
        this.#hosts = hosts;
        this.#preferences = options.preferences;
        this.#cache = options.cache;
        this.#confirmEndsAtLogout = options.confirmSessionsEndAtLogout;
        this.#localName = options.localName;
        this.store = createStore<Workspace>(() => EMPTY_WORKSPACE);
    }

    /**
     * Loads the known hosts, none of them connected yet, each with the sessions cached at the last run, shown as
     * Reconnecting (US-2.3.2); from then on the cache follows the session list.
     */
    async load(): Promise<void> {
        const none: SessionCache = {};
        const [hosts, cached] = await Promise.all([
            this.#hosts.list(),
            this.#cache?.load().catch(() => none) ?? Promise.resolve(none),
        ]);
        for (const host of hosts) {
            this.#add(host);
            this.#restore(host.id, cached[host.id] ?? []);
        }
        if (this.#cache !== undefined) {
            this.#stopCache();
            this.#stopCache = watchSessionCache(this.store, this.#cache, cachedSessions(this.store.getState()));
        }
    }

    /** Adds a host from what the user typed; rejects an address ssh could not use (US-1.1.1). */
    async addHost(address: string): Promise<KnownHost> {
        const host = await this.#hosts.add(address);
        this.#add(host);
        return host;
    }

    /** What pressing the host's connection button does in its current state. */
    connectionAction(host: HostEntry): ConnectionAction {
        switch (host.state.status) {
            case 'connected':
                return 'disconnect';
            case 'connecting':
                return 'cancel';
            case 'host-key':
                return 'review-key';
            case 'reconnecting':
                return 'retry';
            default:
                return 'connect';
        }
    }

    /**
     * Connects every host that is not connected or connecting, as at launch, to restore it: a failure the network may
     * fix retries as after a loss, and none raises a dialog (US-2.3.3).
     */
    connectAll(): void {
        for (const host of this.store.getState().hosts) {
            if (this.connectionAction(host) === 'connect' && host.daemonRemoved !== true) {
                this.#automatic.add(host.id);
                this.#client.connect(host.id, connectTarget(host), { restore: true });
            }
        }
    }

    /**
     * Connects a disconnected host, retries a reconnecting one now (US-2.2.3), or disconnects or cancels a connected
     * or connecting one.
     */
    toggleConnection(hostId: string): void {
        const host = this.#host(hostId);
        if (host === undefined) {
            return;
        }
        const action = this.connectionAction(host);
        if (action === 'retry') {
            // To a host that waits, a connect means "now", and it carries where the user moved the install to (US-1.4.3).
            this.#client.connect(host.id, connectTarget(host));
            return;
        }
        this.#automatic.delete(hostId);
        if (action === 'connect') {
            this.#connectRemoved(host);
            this.#client.connect(host.id, connectTarget(host));
        } else if (action !== 'review-key') {
            this.#client.disconnect(host.id);
        }
    }

    /**
     * Restarts a connected host's daemon: the core ends, its sessions keep running, and the host reconnects by itself
     * to a new core that adopts them (US-3.3.2). Resolves with whether the daemon took the request.
     */
    async restartDaemon(hostId: string): Promise<boolean> {
        this.#update((workspace) => daemonActionChanged(workspace, hostId, 'restarting'));
        const restarted = await this.#attempt('restartDaemon', hostId, () =>
            this.#client.request(hostId, { type: 'restartDaemon' }),
        );
        if (!restarted) {
            this.#update((workspace) => daemonActionChanged(workspace, hostId, undefined));
        }
        return restarted;
    }

    /**
     * Removes a host's daemon (US-3.3.3, P-45, P-46): the connection host has a connected daemon from protocol 3 on
     * stop every session with the stop grace period and delete their data; then the connection closes and the
     * bootstrap's `REMOVE` step ends what is left and deletes what TRC wrote. The host stays, marked Daemon removed, and is not connected again
     * until the user connects it. Resolves with what the install location kept, or why the removal failed.
     */
    async removeDaemon(hostId: string): Promise<DaemonRemoval | undefined> {
        const host = this.#host(hostId);
        if (host === undefined) {
            return undefined;
        }
        this.#update((workspace) => daemonActionChanged(workspace, hostId, 'removing'));
        const grace = this.#preferences?.().stopGraceSeconds;
        const target = connectTarget(host);
        const removal = await this.#client.removeDaemon(
            hostId,
            target,
            grace === undefined ? undefined : grace * 1_000,
        );
        if (removal.kind === 'removed') {
            await this.#markRemoved(hostId, true);
        }
        this.#update((workspace) => daemonActionChanged(workspace, hostId, undefined));
        return removal;
    }

    /** Connects again, so the bootstrap installs the bundled daemon and its bridge replaces an older core (US-3.3.2). */
    upgradeDaemon(hostId: string): void {
        const host = this.#host(hostId);
        if (host === undefined) {
            return;
        }
        this.#automatic.delete(hostId);
        this.#client.disconnect(hostId);
        this.#client.connect(hostId, connectTarget(host));
    }

    /** Stops a reconnecting host retrying by itself; it shows its last state until the user connects it (US-2.2.3). */
    stopRetrying(hostId: string): void {
        if (this.#host(hostId)?.state.status === 'reconnecting') {
            this.#client.stopRetrying(hostId);
        }
    }

    /** Addresses Add host offers: recent ones, then the user's SSH configuration (US-1.1.1). */
    suggestions(): Promise<readonly string[]> {
        return this.#hosts.suggestions();
    }

    /**
     * Forgets a host: closes its connection and drops it and its sessions from the app (A11Y-11.9). A host
     * `hosts.json` could not forget stays as it was, and the failure is reported by its name.
     */
    async forgetHost(hostId: string): Promise<void> {
        if (this.#host(hostId) === undefined) {
            return;
        }
        try {
            await this.#hosts.remove(hostId);
        } catch (error) {
            this.#failed('forget', hostId, error);
            return;
        }
        this.#drop(hostId);
    }

    /**
     * Reports a session shown for the first time whose terminal could not attach, and leaves nothing open in its
     * place (US-1.14.2, WCAG 3.3.1).
     */
    attachFailed(key: SessionKey, error: unknown): void {
        const hostId = this.#find(key)?.hostId ?? hostIdOf(key);
        this.#closeOpen([key]);
        this.#failed('open', hostId, error);
    }

    /** Moves a host's install location; the next connection uses it (US-1.4.3). */
    async moveInstallRoot(hostId: string, installRoot: string): Promise<void> {
        const moved = await this.#hosts.setInstallRoot(hostId, installRoot);
        this.#update((workspace) => hostUpdated(workspace, moved));
    }

    /** Lets a host's programs write the clipboard with OSC 52, or stops them (SEC-06.1); a refused save is reported. */
    async setClipboardWrites(hostId: string, allowed: boolean): Promise<void> {
        await this.#attempt('clipboard', hostId, async () => {
            const changed = await this.#hosts.setClipboardWrites(hostId, allowed);
            this.#update((workspace) => hostUpdated(workspace, changed));
        });
    }

    /**
     * Starts a host's new shells with TRC's shell integration, or without it (US-5.1.3), and tells each of its
     * sessions, whose next shell follows; a refused save is reported.
     */
    async setShellIntegration(hostId: string, on: boolean): Promise<void> {
        await this.#attempt('shellIntegration', hostId, async () => {
            const changed = await this.#hosts.setShellIntegration(hostId, on);
            this.#update((workspace) => hostUpdated(workspace, changed));
        });
        for (const session of this.store.getState().sessions.get(hostId) ?? []) {
            if (session.options !== undefined) {
                await this.setSessionOptions(sessionKey(hostId, session.id), { ...session.options, integration: on });
            }
        }
    }

    /**
     * Sets the shell that new sessions on a host start in when none is chosen, or gives its login shell back
     * (US-7.3.3); a refused save is reported.
     */
    async setDefaultShell(hostId: string, shell: DefaultShell | undefined): Promise<void> {
        await this.#attempt('defaultShell', hostId, async () => {
            const changed = await this.#hosts.setDefaultShell(hostId, shell);
            this.#update((workspace) => hostUpdated(workspace, changed));
        });
    }

    /**
     * Tests a host's connection (US-1.1.5): true at once when it is connected; otherwise it connects, and resolves
     * true and disconnects again once connected, or false when the connection fails, which the failure dialog
     * explains.
     */
    testConnection(hostId: string): Promise<boolean> {
        const host = this.#host(hostId);
        if (host === undefined || this.connectionAction(host) !== 'connect') {
            return Promise.resolve(host !== undefined && isConnected(host));
        }
        const result = new Promise<boolean>((resolve) => this.#tests.set(hostId, resolve));
        this.toggleConnection(hostId);
        return result;
    }

    /** Trusts the host key the user confirmed (US-1.2). */
    acceptHostKey(hostId: string, fingerprint: string): void {
        this.#client.acceptHostKey(hostId, fingerprint);
    }

    /** Refuses the presented host key. */
    rejectHostKey(hostId: string): void {
        this.#client.rejectHostKey(hostId);
    }

    /** Closes the failure notice the user has read. */
    acknowledgeFailure(): void {
        this.#update(failureAcknowledged);
    }

    /** Shows a session in the terminal area and moves focus to it (US-1.8.1, US-1.8.3). */
    open(key: SessionKey): void {
        const found = this.#find(key);
        if (found === undefined) {
            return;
        }
        this.#lastHost = found.hostId;
        this.#update((workspace) => sessionOpened(workspace, key));
        this.#terminals.show(key, found.hostId, found.session);
        for (const listener of this.#openedListeners) {
            listener(key);
        }
    }

    /** Calls `listener` each time a session opens, from the tree, a command or a new session; returns the stop. */
    whenOpened(listener: (key: SessionKey) => void): () => void {
        this.#openedListeners.add(listener);
        return () => this.#openedListeners.delete(listener);
    }

    /**
     * Calls `listener` with each bell and finished command a daemon reports, for sessions open or not (US-5.3,
     * protocol 4); returns the stop.
     */
    onSessionActivity(listener: (key: SessionKey, activity: SessionActivity) => void): () => void {
        this.#activityListeners.add(listener);
        return () => this.#activityListeners.delete(listener);
    }

    /** Records a session's bell, which badges it unless it is open (A11Y-08.2). */
    recordBell(key: SessionKey): void {
        this.#badge(sessionBell, key);
    }

    /** Records that a session's process ended, which badges it unless it is open (US-5.3.2). */
    recordEnded(key: SessionKey): void {
        this.#badge(sessionEndedUnseen, key);
    }

    /** Records that a long command finished in a session, which badges it unless it is open (US-5.3.2). */
    recordFinished(key: SessionKey): void {
        this.#badge(commandFinishedUnseen, key);
    }

    /** Notes output in a session, which has unread output unless it is open (US-1.8.3). */
    recordActivity(key: SessionKey): void {
        const before = this.store.getState();
        const after = sessionActivity(before, key);
        if (after !== before) {
            this.store.setState(after, true);
        }
    }

    /** Opens the session `step` places after the open one in list order, wrapping around (US-1.8.2). */
    openNext(step: 1 | -1): void {
        const keys = hostGroups(this.store.getState()).flatMap((group) => group.sessions.map((item) => item.key));
        if (keys.length === 0) {
            return;
        }
        const current = keys.indexOf(this.store.getState().open ?? '');
        const next = current === -1 ? (step === 1 ? 0 : keys.length - 1) : (current + step + keys.length) % keys.length;
        const key = keys[next];
        if (key !== undefined) {
            this.open(key);
        }
    }

    /** Collapses or expands a host group. */
    toggle(hostId: string): void {
        this.#update((workspace) => hostToggled(workspace, hostId));
    }

    /** Creates a session on a connected host, in its default shell unless the options choose one, and opens it (US-1.7.1). */
    async newSession(hostId: string, options?: NewSessionOptions): Promise<void> {
        const host = this.#host(hostId);
        if (host === undefined || !isConnected(host) || !(await this.#mayCreate(host))) {
            return;
        }
        await this.#attempt('create', host.id, async () => {
            const session = await this.#create(host, options);
            this.#update((workspace) => sessionChanged(workspace, host.id, { kind: 'created', session }));
            this.open(sessionKey(host.id, session.id));
        });
    }

    /** A default shell the host no longer has gives way to its login shell, which is reported (US-7.3.3). */
    async #create(host: HostEntry, options: NewSessionOptions | undefined): Promise<SessionInfo> {
        const chosen = withHostIntegration(host, options);
        const standard = options?.profileId === undefined ? host.defaultShell : undefined;
        if (standard === undefined) {
            return this.#terminals.create(host.id, chosen);
        }
        try {
            return await this.#terminals.create(host.id, { ...chosen, profileId: standard.id });
        } catch (error) {
            const refused = error instanceof HostRequestError && error.code === 'badRequest';
            if (!refused || (await this.profiles(host.id)).some((profile) => profile.id === standard.id)) {
                throw error;
            }
            const session = await this.#terminals.create(host.id, chosen);
            this.#failed('defaultShellGone', host.id, error);
            return session;
        }
    }

    /** Creates a session with the options the New session dialog chose (US-1.7.2). */
    newSessionWith(hostId: string, options: NewSessionOptions): Promise<void> {
        return this.newSession(hostId, options);
    }

    /**
     * Creates a session on the open session's host, else the last-used host, else the first connected one, in the
     * home folder or, when set, the open session's folder (US-1.7.1).
     */
    newSessionHere(): Promise<void> {
        const host = this.defaultHost();
        if (host === undefined) {
            return Promise.resolve();
        }
        const cwd = this.#openFolder(host);
        return cwd === undefined ? this.newSession(host) : this.newSession(host, { cwd, cwdReported: true });
    }

    /** The host a new session goes to: the open session's, else the last-used, else the first connected one. */
    defaultHost(): string | undefined {
        const { open, hosts } = this.store.getState();
        const connected = (id: string | undefined): boolean =>
            hosts.some((host) => host.id === id && isConnected(host));
        const candidates = [
            open === undefined ? undefined : hostIdOf(open),
            this.#lastHost,
            hosts.find(isConnected)?.id,
        ];
        return candidates.find(connected);
    }

    /** The shell profiles a connected host offers now (US-1.7.2), which the workspace keeps for its menus (US-7.3.2). */
    async profiles(hostId: string): Promise<readonly ShellProfile[]> {
        const reply = await this.#client.request(hostId, { type: 'listProfiles' });
        const profiles = reply.type === 'profiles' ? reply.profiles : [];
        if (this.#host(hostId) !== undefined) {
            this.#update((workspace) => profilesListed(workspace, hostId, profiles));
        }
        return profiles;
    }

    /** Renames a session; an empty name gives the program's title back (US-1.10.1). */
    async renameSession(key: SessionKey, name: string): Promise<void> {
        const trimmed = name.trim();
        await this.#sessionRequest(key, 'rename', (session) => ({
            type: 'rename',
            session,
            ...(trimmed === '' ? {} : { name: trimmed }),
        }));
    }

    /** Stops a session: SIGHUP, then SIGTERM, then SIGKILL after the daemon's grace period (US-1.10.2). */
    async stopSession(key: SessionKey): Promise<void> {
        const grace = this.#preferences?.().stopGraceSeconds;
        await this.#sessionRequest(key, 'stop', (session) => ({
            type: 'stop',
            session,
            ...(grace === undefined ? {} : { graceMs: grace * 1_000 }),
        }));
    }

    /** Restarts a session with its shell, directory and environment, keeping its scrollback (US-1.10.3). */
    async restartSession(key: SessionKey): Promise<void> {
        await this.#sessionRequest(key, 'restart', (session) => ({ type: 'restart', session }));
    }

    /** Stops a session if it runs, then removes it and its scrollback (US-1.10.4). */
    async closeSession(key: SessionKey): Promise<void> {
        await this.#sessionRequest(key, 'close', (session) => ({ type: 'close', session }));
    }

    /** Sets whether a session is restored after a restart and whether its scrollback is saved to disk (US-3.2). */
    setSessionOptions(key: SessionKey, options: SessionOptions): Promise<boolean> {
        return this.#sessionRequest(key, 'options', (session) => ({ type: 'setSessionOptions', session, options }));
    }

    /** Clears a session's scrollback in every client and on disk; resolves with whether the daemon did (US-3.2.3). */
    clearScrollback(key: SessionKey): Promise<boolean> {
        return this.#sessionRequest(key, 'clearScrollback', (session) => ({ type: 'clearScrollback', session }));
    }

    /** Moves a session to `index` among its host's sessions (US-1.10.6). */
    async moveSession(key: SessionKey, index: number): Promise<void> {
        await this.#sessionRequest(key, 'move', (session) => ({ type: 'reorder', session, index }));
    }

    /**
     * The running sessions on connected hosts, and the hosts it cannot reach: those with running sessions when last
     * listed, and those it knows nothing of, but not one whose daemon was removed, where nothing can run (US-2.1.4).
     */
    runningSessions(): RunningSessions {
        const { hosts, sessions } = this.store.getState();
        const counted = hosts.map((host) => ({
            host,
            name: host.destination,
            running: (sessions.get(host.id) ?? []).filter(isRunning).length,
        }));
        const reached = counted.filter(({ host, running }) => isConnected(host) && running > 0);
        const others = counted.filter(({ host }) => !isConnected(host));
        const unlisted = others.filter(({ host, running }) => running === 0 && host.daemonRemoved !== true);
        return {
            sessions: reached.reduce((total, { running }) => total + running, 0),
            hosts: reached.length,
            unreachable: others.filter(({ running }) => running > 0).map(({ name }) => name),
            ...(unlisted.length === 0 ? {} : { unlisted: unlisted.map(({ name }) => name) }),
        };
    }

    /**
     * Stops every session each connected host lists as running now, each with the grace period Settings sets; a
     * session already gone counts as stopped. Resolves with the hosts that refused or dropped a stop (US-2.1.4).
     */
    async stopAll(): Promise<readonly string[]> {
        const outcomes = this.store
            .getState()
            .hosts.filter(isConnected)
            .map(async (host) => ((await this.#stopHost(host.id)) ? [] : [host.destination]));
        return (await Promise.all(outcomes)).flat();
    }

    /**
     * Opens a new session on the same host with the same shell and working directory (US-1.10.5), which the daemon
     * checks as a folder the session reported, as terminal output can forge it (SEC-06).
     */
    async duplicateSession(key: SessionKey): Promise<void> {
        const found = this.#find(key);
        if (found !== undefined) {
            const { profile, cwd } = found.session;
            const folder = cwd === undefined ? {} : { cwd, cwdReported: true };
            await this.newSession(found.hostId, { profileId: profile.id, ...folder });
        }
    }

    /** Stops every session `hostId` lists as running; false when the host refused or dropped the list or a stop. */
    async #stopHost(hostId: string): Promise<boolean> {
        const reply = await this.#client.request(hostId, { type: 'listSessions' }).catch(() => undefined);
        if (reply?.type !== 'sessions') {
            return false;
        }
        const grace = this.#preferences?.().stopGraceSeconds;
        const graceMs = grace === undefined ? {} : { graceMs: grace * 1_000 };
        const stops = reply.sessions
            .filter(isRunning)
            .map((session) =>
                this.#client.request(hostId, { type: 'stop', session: session.id, ...graceMs }).catch(alreadyGone),
            );
        const settled = await Promise.allSettled(stops);
        return settled.every((outcome) => outcome.status === 'fulfilled');
    }

    /**
     * Whether a session may be created on `host`: the user agreed, if it is the first on a host that ends them as its
     * last connection closes. On this computer only logging out ends them, which its state says (US-7.2.3).
     */
    async #mayCreate(host: HostEntry): Promise<boolean> {
        const ends =
            host.local !== true &&
            host.state.status === 'connected' &&
            host.state.daemon.service?.sessionsEndAtLogout === true;
        const first = (this.store.getState().sessions.get(host.id)?.length ?? 0) === 0;
        if (!ends || !first || this.#confirmEndsAtLogout === undefined) {
            return true;
        }
        return this.#confirmEndsAtLogout(host.id);
    }

    async #sessionRequest(
        key: SessionKey,
        action: FailedAction,
        request: (session: string) => ClientRequest,
    ): Promise<boolean> {
        const found = this.#find(key);
        if (found === undefined) {
            return false;
        }
        return this.#attempt(action, found.hostId, () => this.#client.request(found.hostId, request(found.session.id)));
    }

    /**
     * Runs an action and resolves with whether it worked; a failure becomes the workspace's latest action failure
     * instead of an unhandled rejection.
     */
    async #attempt(action: FailedAction, hostId: string, work: () => Promise<unknown>): Promise<boolean> {
        try {
            await work();
            return true;
        } catch (error) {
            this.#failed(action, hostId, error);
            return false;
        }
    }

    #failed(action: FailedAction, hostId: string, error?: unknown): void {
        const code = error instanceof HostRequestError ? error.code : 'unknown';
        this.#update((workspace) => ({
            ...workspace,
            actionFailure: { id: (workspace.actionFailure?.id ?? 0) + 1, action, hostId, code },
        }));
    }

    async #reattach(hostId: string): Promise<void> {
        const failed = await this.#terminals.reattachHost(hostId);
        if (failed.length > 0) {
            this.#closeOpen(failed.map((failure) => failure.key));
            this.#failed('reattach', hostId, failed[0]?.error);
        }
    }

    #closeOpen(keys: readonly SessionKey[]): void {
        this.#update((workspace) =>
            workspace.open !== undefined && keys.includes(workspace.open)
                ? { ...workspace, open: undefined }
                : workspace,
        );
    }

    #drop(hostId: string): void {
        const host = this.#host(hostId);
        if (host !== undefined && this.connectionAction(host) !== 'connect') {
            this.#client.disconnect(hostId);
        }
        this.#forgotten.add(hostId);
        this.#unfollow.get(hostId)?.();
        this.#unfollow.delete(hostId);
        this.#terminals.closeHost(hostId);
        this.#update((workspace) => hostRemoved(workspace, hostId));
    }

    #restore(hostId: string, cached: readonly CachedSession[]): void {
        if (cached.length > 0) {
            this.#update((workspace) =>
                restoresSeen(
                    hostRestored(workspace, hostId, cached.map(restoredSession)),
                    seenRestores(hostId, cached),
                ),
            );
            this.#terminals.setHostConnection(hostId, 'reconnecting');
        }
    }

    /** A host whose daemon was removed loses the mark once the user connects it, which installs it again (P-45). */
    #connectRemoved(host: HostEntry): void {
        if (host.daemonRemoved === true) {
            void this.#markRemoved(host.id, false);
        }
    }

    /** Keeps in `hosts.json` whether a host's daemon was removed; a refused save leaves the host as it was. */
    async #markRemoved(hostId: string, removed: boolean): Promise<void> {
        const known = await this.#hosts.setDaemonRemoved(hostId, removed).catch(() => undefined);
        if (known !== undefined) {
            this.#update((workspace) => hostUpdated(workspace, known));
        }
    }

    #add(host: KnownHost): void {
        const known = this.#host(host.id) !== undefined;
        this.#update((workspace) => hostAdded(workspace, host, this.#localName));
        if (!known) {
            this.#follow(host.id);
        }
    }

    #follow(hostId: string): void {
        const stopStates = this.#client.onState(hostId, (state) => {
            if (this.#forgotten.has(hostId)) {
                return;
            }
            if (state.status === 'reconnecting') {
                this.#automatic.add(hostId);
            }
            const notifyFailure = !this.#automatic.has(hostId);
            if (!CONNECTION_UNDER_WAY.has(state.status)) {
                this.#automatic.delete(hostId);
            }
            this.#update((workspace) => hostStateChanged(workspace, hostId, state, { notifyFailure }));
            this.#finishTest(hostId, state);
            this.#followTerminals(hostId, state);
        });
        const stopMessages = this.#client.onMessage(hostId, (message) => {
            if (message.type === 'sessionEvent' && !this.#forgotten.has(hostId)) {
                this.#sessionEvent(hostId, message.change);
            }
        });
        this.#unfollow.set(hostId, () => {
            stopStates();
            stopMessages();
        });
    }

    #sessionEvent(hostId: string, change: SessionChange): void {
        if (change.kind === 'activity') {
            for (const listener of this.#activityListeners) {
                listener(sessionKey(hostId, change.sessionId), change.activity);
            }
            return;
        }
        this.#update((workspace) => sessionChanged(workspace, hostId, change));
        if (change.kind === 'created' || change.kind === 'updated') {
            this.#terminals.updateSession(sessionKey(hostId, change.session.id), change.session);
        }
        if (change.kind === 'updated') {
            this.#closeIfClean(hostId, [change.session]);
        } else if (change.kind === 'closed') {
            this.#terminals.closeSession(sessionKey(hostId, change.sessionId));
        }
    }

    #followTerminals(hostId: string, state: ConnectionState): void {
        switch (state.status) {
            case 'connected':
                void this.#reattach(hostId);
                void this.#listSessions(hostId);
                this.profiles(hostId).catch(() => undefined);
                break;
            case 'disconnected':
            case 'failed':
                this.#terminals.setHostConnection(hostId, 'disconnected');
                break;
            case 'reconnecting':
                this.#terminals.setHostConnection(hostId, 'reconnecting');
                break;
            case 'closed':
                this.#terminals.closeHost(hostId);
                break;
            default:
                break;
        }
    }

    #finishTest(hostId: string, state: ConnectionState): void {
        const finish = this.#tests.get(hostId);
        if (finish === undefined || state.status === 'connecting' || state.status === 'host-key') {
            return;
        }
        this.#tests.delete(hostId);
        finish(state.status === 'connected');
        if (state.status === 'connected') {
            this.#client.disconnect(hostId);
        }
    }

    /** Lists a host's sessions; a list that arrives after the host stopped being connected is dropped. */
    async #listSessions(hostId: string): Promise<void> {
        const reply = await this.#client.request(hostId, { type: 'listSessions' }).catch(() => undefined);
        const host = this.#host(hostId);
        if (reply?.type === 'sessions' && host !== undefined && isConnected(host)) {
            this.#update((workspace) => sessionsListed(workspace, hostId, reply.sessions));
            for (const session of reply.sessions) {
                this.#terminals.updateSession(sessionKey(hostId, session.id), session);
            }
            this.#closeIfClean(hostId, reply.sessions);
        }
    }

    #closeIfClean(hostId: string, sessions: readonly SessionInfo[]): void {
        if (this.#preferences?.().autoClose === false) {
            return;
        }
        for (const session of sessions.filter(exitedCleanly)) {
            this.#client.request(hostId, { type: 'close', session: session.id }).catch(() => undefined);
        }
    }

    #openFolder(hostId: string): string | undefined {
        const open = this.store.getState().open;
        if (this.#preferences?.().newSessionFolder !== 'open-session' || open === undefined) {
            return undefined;
        }
        const found = this.#find(open);
        return found?.hostId === hostId ? found.session.cwd : undefined;
    }

    #host(hostId: string): HostEntry | undefined {
        return this.store.getState().hosts.find((host) => host.id === hostId);
    }

    #find(key: SessionKey): { readonly hostId: string; readonly session: SessionInfo } | undefined {
        for (const [hostId, sessions] of this.store.getState().sessions) {
            const session = sessions.find((entry) => sessionKey(hostId, entry.id) === key);
            if (session !== undefined) {
                return { hostId, session };
            }
        }
        return undefined;
    }

    #badge(reduce: (workspace: Workspace, key: SessionKey) => Workspace, key: SessionKey): void {
        const before = this.store.getState();
        const after = reduce(before, key);
        if (after !== before) {
            this.store.setState(after, true);
        }
    }

    #update(change: (workspace: Workspace) => Workspace): void {
        this.store.setState(change(this.store.getState()), true);
    }
}

/** States in which a connection the app started on its own is still under way. */
const CONNECTION_UNDER_WAY: ReadonlySet<ConnectionState['status']> = new Set([
    'connecting',
    'host-key',
    'reconnecting',
]);

function isRunning(session: SessionInfo): boolean {
    return session.state === 'running' || session.state === 'starting';
}

function exitedCleanly(session: SessionInfo): boolean {
    return session.state === 'exited' && session.exit?.code === 0;
}

/** The session options a new session on `host` starts with: shell integration off when the host turned it off. */
function withHostIntegration(host: HostEntry, options: NewSessionOptions | undefined): NewSessionOptions | undefined {
    if (host.shellIntegrationOff !== true) {
        return options;
    }
    const kept = options?.options ?? { restore: true, saveScrollback: true };
    return { ...options, options: { ...kept, integration: false } };
}

function hostIdOf(key: SessionKey): string {
    return key.split('/', 1)[0] ?? key;
}

/** A stop the daemon refused because the session no longer exists, which is what stopping wanted. */
function alreadyGone(error: unknown): undefined {
    if (error instanceof HostRequestError && error.code === 'unknownSession') {
        return undefined;
    }
    throw error;
}
