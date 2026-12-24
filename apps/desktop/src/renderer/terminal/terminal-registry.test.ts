import type { ServerMessage, SessionInfo } from '@trc/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { type ClientRequest, HostRequestError } from '../connection/host-client';
import { THEMES } from '../ui/themes';
import type { SessionTransport } from './session-link';
import { type SessionSpeech, TerminalRegistry, type TerminalRegistryOptions } from './terminal-registry';
import { DEFAULT_MAX_COLUMNS } from './terminal-view';

const info = (id: string): SessionInfo => ({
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
});

/** A session's name as the app gives it: the user's, then the program's title, then the shell's. */
const nameOf = (session: SessionInfo): string => session.customName ?? session.title ?? session.profile.name;

class FakeTransport implements SessionTransport {
    readonly requests: ClientRequest[] = [];
    /** Sessions whose next attach the daemon refuses. */
    readonly refuse = new Set<string>();
    /** Sessions whose next attach fails because the connection dropped first. */
    readonly drop = new Set<string>();
    /** While set, attach replies wait for it. */
    hold: Promise<void> | undefined;
    /** While set, create replies wait for it. */
    holdCreate: Promise<void> | undefined;
    readonly #outputs = new Map<number, (data: Uint8Array) => void>();
    readonly #refusedListeners = new Set<(hostId: string) => void>();
    readonly #messageListeners = new Set<(message: ServerMessage) => void>();
    /** What attach replies say they replay; absent like a protocol 1 daemon's. */
    replay: 'delta' | 'snapshot' | undefined;
    /** Input sent on each stream. */
    readonly inputs: string[] = [];
    #stream = 0;

    /** Says the connection refused input for a host, as the connection host does once it is gone. */
    refuseInputs(hostId: string): void {
        for (const listener of this.#refusedListeners) {
            listener(hostId);
        }
    }

    onInputRefused(listener: (hostId: string) => void): () => void {
        this.#refusedListeners.add(listener);
        return () => this.#refusedListeners.delete(listener);
    }

    onMessage(_hostId: string, listener: (message: ServerMessage) => void): () => void {
        this.#messageListeners.add(listener);
        return () => this.#messageListeners.delete(listener);
    }

    /** Sends a daemon message that answers no request. */
    push(message: ServerMessage): void {
        for (const listener of [...this.#messageListeners]) {
            listener(message);
        }
    }

    /** Sends output on the stream the session attached with. */
    output(stream: number, text: string): void {
        this.#outputs.get(stream)?.(new TextEncoder().encode(text));
    }

    /** Whether a stream is attached. */
    attached(stream: number): boolean {
        return this.#outputs.has(stream);
    }

    request(_hostId: string, request: ClientRequest): Promise<ServerMessage> {
        this.requests.push(request);
        if (request.type === 'create') {
            const created: ServerMessage = { type: 'created', requestId: 1, session: info('new') };
            return (this.holdCreate ?? Promise.resolve()).then(() => created);
        }
        if (request.type === 'attach') {
            return this.#attach(_hostId, request);
        }
        return Promise.resolve({ type: 'done', requestId: 3 });
    }

    #attach(hostId: string, request: Extract<ClientRequest, { type: 'attach' }>): Promise<ServerMessage> {
        if (this.refuse.has(request.session)) {
            return Promise.reject(new Error('unknownSession'));
        }
        if (this.drop.has(request.session)) {
            return Promise.reject(new HostRequestError('disconnected', 'connection lost'));
        }
        if (this.hold !== undefined) {
            return this.hold.then(() => this.request(hostId, { ...request }));
        }
        this.#stream += 1;
        return Promise.resolve({
            type: 'attached',
            requestId: 2,
            session: request.session,
            stream: this.#stream,
            credit: 1,
            ...(this.replay === undefined ? {} : { replay: this.replay }),
        });
    }

    input(_hostId: string, stream: number, text: string): void {
        this.inputs.push(`${stream}:${text}`);
    }

    credit(): void {
        return;
    }

    onOutput(_hostId: string, stream: number, listener: (data: Uint8Array) => void): () => void {
        this.#outputs.set(stream, listener);
        return () => this.#outputs.delete(stream);
    }
}

const registries: TerminalRegistry[] = [];

afterEach(() => {
    for (const registry of registries.splice(0)) {
        registry.dispose();
    }
    document.body.replaceChildren();
});

class FakeSpeech implements SessionSpeech {
    readonly spoken: string[] = [];
    readonly cancelled: string[] = [];
    readonly muted = new Set<string>();

    allowed(key: string): boolean {
        return !this.muted.has(key);
    }

    speak(key: string, text: string): void {
        this.spoken.push(`${key}: ${text}`);
    }

    cancel(key: string): void {
        this.cancelled.push(key);
    }

    floodThreshold(): number {
        return 20;
    }

    summary(lines: number): string {
        return `${lines} lines of output`;
    }
}

function setup(extra: Partial<TerminalRegistryOptions> = {}) {
    const speech = new FakeSpeech();
    const notices: string[] = [];
    const failed: string[] = [];
    const area = document.createElement('div');
    area.style.width = '1200px';
    area.style.height = '500px';
    area.style.position = 'relative';
    document.body.append(area);
    const transport = new FakeTransport();
    const registry = new TerminalRegistry({
        transport,
        isMac: true,
        assistiveTechnology: () => false,
        palette: THEMES.midnight.terminal,
        labelFor: (hostId, session) => ({
            name: `${nameOf(session)}, ${hostId}`,
            hint: 'Option F1: accessibility help.',
            outputBelow: 'New output below',
            review: `Review ${nameOf(session)}, ${hostId}`,
            disconnected: `${session.profile.name}, ${hostId}, disconnected`,
            reconnecting: `${session.profile.name}, ${hostId}, reconnecting`,
            inputRefused: 'Disconnected — input not sent',
            inputReconnecting: 'Reconnecting — input not sent',
            inputNotReady: 'Session still opening — input not sent',
            inputElsewhere: 'Opened on another client — input not sent',
            editRefused: 'Edit not sent — only text at the cursor can change',
            selectionRefused: 'Edit not sent — clear the selection to type',
            sizeSetElsewhere: 'Size set by another client.',
        }),
        speech,
        onNotice: (key, notice) => notices.push(`${key} ${notice.kind}`),
        onAttachFailed: (key) => failed.push(key),
        ...extra,
    });
    registry.attach(area);
    registries.push(registry);
    return { area, transport, registry, speech, notices, failed };
}

/** Waits two animation frames, after which pending work has run. */
function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** Types text into the visible terminal, as the keyboard does. */
function typeInto(area: HTMLElement, text: string): void {
    const surface = [...area.querySelectorAll<HTMLElement>('[role="textbox"]')].find(
        (candidate) => candidate.closest('[hidden]') === null,
    );
    surface?.dispatchEvent(
        new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }),
    );
}

function requestsOf(transport: FakeTransport, type: ClientRequest['type']): number {
    return transport.requests.filter((request) => request.type === type).length;
}

function visibleSurfaces(area: HTMLElement): string[] {
    return [...area.querySelectorAll<HTMLElement>('[role="textbox"]')]
        .filter((surface) => surface.closest('[hidden]') === null)
        .map((surface) => surface.getAttribute('aria-label') ?? '');
}

describe('TerminalRegistry (US-1.8)', () => {
    it('shows one session at a time, keeps the others alive, and focuses the one it shows', async () => {
        const { area, transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h1/b', 'h1', info('b'));
        expect(visibleSurfaces(area)).toEqual(['bash, h1']);
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(2);
        const first = area.querySelectorAll('[role="textbox"]')[0];
        registry.show('h1/a', 'h1', info('a'));
        expect(area.querySelectorAll('[role="textbox"]')[0]).toBe(first);
        expect(document.activeElement).toBe(first);
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(2);
    });

    it('creates a session at the terminal area size, at most the widest grid (P-48)', async () => {
        const { area, transport, registry } = setup();
        area.style.width = '1800px';
        const created = await registry.create('h1');
        expect(created.id).toBe('new');
        const create = transport.requests.find((request) => request.type === 'create');
        expect(create?.type === 'create' && create.spec.size.cols).toBe(DEFAULT_MAX_COLUMNS);
    });

    it('creates sessions with the scrollback set, and drops every terminal’s hint when hints are off', async () => {
        const { area, transport, registry } = setup();
        registry.setScrollback(50_000);
        await registry.create('h1');
        const create = transport.requests.find((request) => request.type === 'create');
        expect(create?.type === 'create' && create.spec.scrollbackLines).toBe(50_000);
        registry.show('h1/a', 'h1', info('a'));
        registry.setHints(false);
        registry.show('h1/b', 'h1', info('b'));
        expect(
            [...area.querySelectorAll('[role="textbox"]')].map((surface) => surface.hasAttribute('aria-describedby')),
        ).toEqual([false, false, false]);
    });

    it('keeps a hidden terminal at its size instead of shrinking it to nothing', async () => {
        const { area, transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => requestsOf(transport, 'resize')).toBeGreaterThan(0);
        registry.show('h1/b', 'h1', info('b'));
        await new Promise((resolve) => setTimeout(resolve, 100));
        const resizes = transport.requests.flatMap((request) => (request.type === 'resize' ? [request.size.cols] : []));
        expect(Math.min(...resizes)).toBeGreaterThan(100);
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(2);
    });
});

/** A create the test releases by hand. */
function heldCreate(transport: FakeTransport): () => void {
    let release = (): void => undefined;
    transport.holdCreate = new Promise((resolve) => {
        release = resolve;
    });
    return release;
}

describe('TerminalRegistry: creating sessions (US-1.7.1, A11Y-01.1)', () => {
    it('keeps a new terminal hidden until it is shown, so it never covers the open one unnamed', async () => {
        const { area, registry, transport } = setup();
        registry.show('h1/a', 'h1', info('a'));
        const release = heldCreate(transport);
        const created = registry.create('h1');
        await expect.poll(() => requestsOf(transport, 'create')).toBe(1);
        expect(visibleSurfaces(area)).toEqual(['bash, h1']);
        release();
        await created;
        expect(visibleSurfaces(area)).toEqual(['bash, h1']);
        registry.show('h1/new', 'h1', info('new'));
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(2);
        expect(visibleSurfaces(area)).toHaveLength(1);
    });

    it('opens a session announced while its create is in flight with the created terminal, not a second one', async () => {
        const { area, registry, transport } = setup();
        const release = heldCreate(transport);
        const created = registry.create('h1');
        await expect.poll(() => requestsOf(transport, 'create')).toBe(1);
        registry.show('h1/new', 'h1', info('new'));
        release();
        await created;
        await expect.poll(() => visibleSurfaces(area)).toEqual(['bash, h1']);
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(1);
        expect(requestsOf(transport, 'attach')).toBe(1);
    });
});

describe('TerminalRegistry: input that cannot be sent (US-1.14.2, WCAG 3.3.1)', () => {
    it('says typing before a new terminal has attached was not sent, and reports a first attach that fails', async () => {
        const { area, transport, registry, notices, failed } = setup();
        let release = (): void => undefined;
        transport.hold = new Promise((done) => {
            release = done;
        });
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(1);
        typeInto(area, 'ls');
        expect(transport.inputs).toEqual([]);
        expect(notices).toEqual(['h1/a input-refused']);
        const notice = area.querySelector<HTMLElement>('[data-input-refused]');
        expect(notice?.hidden).toBe(false);
        transport.hold = undefined;
        release();
        await expect.poll(() => notice?.hidden).toBe(true);
        transport.refuse.add('b');
        registry.show('h1/b', 'h1', info('b'));
        await expect.poll(() => failed).toEqual(['h1/b']);
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(1);
    });

    it('says so on the open terminal when the connection refuses its host’s input', async () => {
        const { transport, registry, notices } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h2/b', 'h2', info('b'));
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(2);
        transport.refuseInputs('h1');
        transport.refuseInputs('h2');
        expect(notices).toEqual(['h2/b input-refused']);
    });

    it('shows the latest session asked for when an earlier show waited for a create', async () => {
        const { area, registry, transport } = setup();
        const release = heldCreate(transport);
        const created = registry.create('h1');
        await expect.poll(() => requestsOf(transport, 'create')).toBe(1);
        registry.show('h1/x', 'h1', info('x'));
        release();
        await created;
        registry.show('h1/new', 'h1', info('new'));
        await frames();
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(1);
    });
});

describe('TerminalRegistry: closing and losing hosts (US-1.8, US-1.14)', () => {
    it('removes the terminals of a host whose connection closed, and only those', () => {
        const { area, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h2/b', 'h2', info('b'));
        registry.closeHost('h1');
        expect(
            [...area.querySelectorAll('[role="textbox"]')].map((surface) => surface.getAttribute('aria-label')),
        ).toEqual(['bash, h2']);
    });

    it('marks a lost host’s terminals disconnected, new ones too, and re-attaches them to a fresh screen (US-1.14)', async () => {
        const { area, transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h2/b', 'h2', info('b'));
        await expect.poll(() => transport.attached(1) && transport.attached(2)).toBe(true);
        transport.output(1, 'old screen');
        registry.setHostConnection('h1', 'disconnected');
        registry.show('h1/c', 'h1', info('c'));
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(3);
        expect(
            [...area.querySelectorAll('[role="textbox"]')].map((surface) => surface.getAttribute('aria-label')),
        ).toEqual(['bash, h1, disconnected', 'bash, h2', 'bash, h1, disconnected']);
        await registry.reattachHost('h1');
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(5);
        expect(transport.attached(1)).toBe(false);
        expect(transport.attached(2)).toBe(true);
        transport.output(4, 'restored');
        const first = area.querySelector<HTMLElement>('[role="textbox"]');
        await expect.poll(() => first?.textContent).toContain('restored');
        expect(first?.textContent).not.toContain('old screen');
        expect(first?.getAttribute('aria-label')).toBe('bash, h1');
    });
});

describe('TerminalRegistry: reconnecting hosts (US-1.14.2)', () => {
    it('refuses typing until a reconnected terminal has attached, and reports one that cannot attach (US-1.14.2)', async () => {
        const { area, transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h1/b', 'h1', info('b'));
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(2);
        registry.setHostConnection('h1', 'disconnected');
        let release = (): void => undefined;
        transport.hold = new Promise((done) => {
            release = done;
        });
        transport.refuse.add('b');
        const reattached = registry.reattachHost('h1');
        const labels = (): (string | null)[] =>
            [...area.querySelectorAll('[role="textbox"]')].map((surface) => surface.getAttribute('aria-label'));
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(4);
        expect(labels()).toEqual(['bash, h1, disconnected']);
        transport.hold = undefined;
        release();
        expect(await reattached).toEqual([{ key: 'h1/b', error: new Error('unknownSession') }]);
        expect(labels()).toEqual(['bash, h1']);
    });

    it('keeps a terminal whose attach the connection dropped, refusing input until the next reconnect', async () => {
        const { area, transport, registry, failed } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => requestsOf(transport, 'attach')).toBe(1);
        transport.drop.add('b');
        registry.show('h1/b', 'h1', info('b'));
        registry.setHostConnection('h1', 'disconnected');
        transport.drop.add('a');
        expect(await registry.reattachHost('h1')).toEqual([]);
        expect(failed).toEqual([]);
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(2);
    });

    it('removes the terminal of a session the daemon closed', () => {
        const { area, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h1/b', 'h1', info('b'));
        registry.closeSession('h1/a');
        expect(area.querySelectorAll('[role="textbox"]')).toHaveLength(1);
    });
});

const synced = (stream: number, offset: number): ServerMessage => ({ type: 'synced', session: 'a', stream, offset });
const resync = (stream: number, kind: 'screen' | 'full'): ServerMessage => ({
    type: 'resync',
    session: 'a',
    stream,
    kind,
});
const reviewField = (area: HTMLElement): HTMLTextAreaElement | null =>
    area.querySelector('textarea[aria-label^="Review"]');

describe('TerminalRegistry: protocol 2 (US-2.2.2, D-04)', () => {
    it('says Reconnecting on its terminals, and that typing is not sent, while the host reconnects', async () => {
        const { area, transport, registry, notices } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        registry.setHostConnection('h1', 'reconnecting');
        expect(visibleSurfaces(area)).toEqual(['bash, h1, reconnecting']);
        typeInto(area, 'ls');
        expect(area.querySelector('[data-input-refused]')?.textContent).toBe('Reconnecting — input not sent');
        transport.refuseInputs('h1');
        expect(notices).toEqual(['h1/a input-refused', 'h1/a input-refused']);
        expect(transport.inputs).toEqual([]);
        expect(transport.attached(1)).toBe(false);
    });

    it('keeps the buffer when the daemon replays only what was missed, and rebuilds it for a snapshot', async () => {
        const { area, transport, registry } = setup();
        transport.replay = 'snapshot';
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.push(synced(1, 0));
        transport.output(1, 'old screen\r\n');
        const surface = area.querySelector<HTMLElement>('[role="textbox"]');
        await expect.poll(() => surface?.textContent).toContain('old screen');
        registry.setHostConnection('h1', 'reconnecting');
        transport.replay = 'delta';
        await registry.reattachHost('h1');
        expect(transport.requests.filter((request) => request.type === 'attach').at(-1)).toEqual({
            type: 'attach',
            session: 'a',
            mode: 'full',
            fromOffset: 12,
        });
        transport.output(2, 'missed');
        await expect.poll(() => surface?.textContent).toContain('missed');
        expect(surface?.textContent).toContain('old screen');
        registry.setHostConnection('h1', 'disconnected');
        transport.replay = 'snapshot';
        await registry.reattachHost('h1');
        transport.output(3, 'fresh');
        await expect.poll(() => surface?.textContent).toContain('fresh');
        expect(surface?.textContent).not.toContain('old screen');
    });
});

describe('TerminalRegistry: resyncs and gaps (D-04, D-45)', () => {
    it('replaces the buffer on a resync, and fills the rows it skipped before review mode opens', async () => {
        const { area, transport, registry } = setup();
        transport.replay = 'snapshot';
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.push(synced(1, 0));
        transport.output(1, 'before\r\n');
        transport.push(resync(1, 'screen'));
        transport.output(1, 'screen only\r\n');
        transport.push(synced(1, 500));
        expect(registry.toggleReview()).toBe(true);
        expect(requestsOf(transport, 'refresh')).toBe(1);
        expect(reviewField(area)).toBeNull();
        transport.push(resync(1, 'full'));
        transport.output(1, 'whole buffer\r\n');
        transport.push(synced(1, 600));
        await expect.poll(() => reviewField(area)?.value).toContain('whole buffer');
        expect(reviewField(area)?.value).not.toContain('before');
    });

    it('fills the rows a resync skipped before a search, and only then', async () => {
        const { transport, registry } = setup();
        transport.replay = 'snapshot';
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.push(synced(1, 0));
        expect(registry.hasGap()).toBe(false);
        await registry.fillGap();
        expect(requestsOf(transport, 'refresh')).toBe(0);
        transport.push(resync(1, 'screen'));
        transport.push(synced(1, 500));
        expect(registry.hasGap()).toBe(true);
        const filled = registry.fillGap();
        expect(requestsOf(transport, 'refresh')).toBe(1);
        transport.push(resync(1, 'full'));
        transport.push(synced(1, 600));
        await filled;
        expect(registry.hasGap()).toBe(false);
    });
});

describe('TerminalRegistry: shared sessions (US-2.6, P-31)', () => {
    it('shows a session at the size another client set, and keeps it after a reconnect until taken back', async () => {
        const { area, transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        const surface = area.querySelector<HTMLElement>('[role="textbox"]');
        await expect.poll(() => requestsOf(transport, 'resize')).toBeGreaterThan(0);
        registry.updateSession('h1/a', { ...info('a'), size: { cols: 40, rows: 10 } });
        expect(surface?.dataset['columns']).toBe('40');
        const resizes = requestsOf(transport, 'resize');
        registry.setHostConnection('h1', 'reconnecting');
        await registry.reattachHost('h1');
        expect(requestsOf(transport, 'resize')).toBe(resizes);
        typeInto(area, 'x');
        expect(requestsOf(transport, 'resize')).toBe(resizes + 1);
        expect(surface?.dataset['columns']).not.toBe('40');
    });

    it('sends only the open terminal’s size when it attaches again after a reconnect (P-31)', async () => {
        const { transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h1/b', 'h1', info('b'));
        await expect.poll(() => transport.attached(2)).toBe(true);
        await expect.poll(() => requestsOf(transport, 'resize')).toBeGreaterThan(1);
        const before = transport.requests.length;
        registry.setHostConnection('h1', 'reconnecting');
        await registry.reattachHost('h1');
        const resized = transport.requests.slice(before).filter((request) => request.type === 'resize');
        expect(resized.map((request) => request.session)).toEqual(['b']);
    });

    it('reports input from another client in a session', async () => {
        const peers: string[] = [];
        const { transport, registry } = setup({ onPeerInput: (key) => peers.push(key) });
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.push({ type: 'peerInput', session: 'a', stream: 1 });
        expect(peers).toEqual(['h1/a']);
    });
});

describe('TerminalRegistry: a session another client took (P-27, P-34)', () => {
    it('says when another client took a session, and takes it back when it is opened again (P-27)', async () => {
        const { area, transport, registry, notices } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.push({ type: 'detached', session: 'a', stream: 1, reason: 'attachedElsewhere' });
        expect(transport.attached(1)).toBe(false);
        expect(notices).toEqual(['h1/a input-refused']);
        typeInto(area, 'ls');
        expect(area.querySelector('[data-input-refused]')?.textContent).toBe(
            'Opened on another client — input not sent',
        );
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(2)).toBe(true);
        typeInto(area, 'ls');
        expect(transport.inputs).toEqual(['2:ls']);
    });

    it('leaves a session another client took to that client across a reconnect (P-34)', async () => {
        const { area, transport, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.push({ type: 'detached', session: 'a', stream: 1, reason: 'attachedElsewhere' });
        registry.setHostConnection('h1', 'reconnecting');
        await registry.reattachHost('h1');
        expect(requestsOf(transport, 'attach')).toBe(1);
        expect(area.querySelector('[role="textbox"]')?.getAttribute('aria-label')).toBe('bash, h1');
        const refused = area.querySelector<HTMLElement>('[data-input-refused]');
        expect([refused?.hidden, refused?.textContent]).toEqual([false, 'Opened on another client — input not sent']);
    });
});

describe('TerminalRegistry controls (A11Y-05.3, A11Y-05.4)', () => {
    it('focuses the open terminal, applies Tab focus mode to every terminal, and arms send-next-key', async () => {
        const { area, registry } = setup();
        expect(registry.focusOpen()).toBe(false);
        expect(registry.sendNextKey()).toBe(false);
        registry.show('h1/a', 'h1', info('a'));
        registry.setTabFocusMode(true);
        registry.show('h1/b', 'h1', info('b'));
        (document.activeElement as HTMLElement | null)?.blur();
        expect(registry.focusOpen()).toBe(true);
        const open = area.querySelectorAll<HTMLElement>('[role="textbox"]')[1];
        expect(document.activeElement).toBe(open);
        open?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
        expect(registry.passingNextKey()).toBe(false);
        expect(registry.sendNextKey()).toBe(true);
        expect(registry.passingNextKey()).toBe(true);
        open?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', code: 'F6', bubbles: true, cancelable: true }));
        expect(registry.passingNextKey()).toBe(false);
    });

    it('keeps the open terminal focused when the same area is attached again', () => {
        const { area, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        const surface = area.querySelector<HTMLElement>('[role="textbox"]');
        expect(document.activeElement).toBe(surface);
        registry.attach(area);
        expect(document.activeElement).toBe(surface);
    });
});

describe('TerminalRegistry: a session whose name changes (A11Y-01.1)', () => {
    /** The names the terminal had, one after another, each of which a screen reader speaks while it has the focus. */
    function namesOf(element: Element): string[] {
        const names = [element.getAttribute('aria-label') ?? ''];
        const observer = new MutationObserver((records) => {
            names.push(...records.map(() => element.getAttribute('aria-label') ?? ''));
        });
        observer.observe(element, { attributeFilter: ['aria-label'] });
        return names;
    }

    it('names the open terminal and review mode anew when the user renames the session, at once', async () => {
        const { area, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.updateSession('h1/a', { ...info('a'), customName: 'build' });
        expect(visibleSurfaces(area)).toEqual(['build, h1']);
        registry.toggleReview();
        expect(document.activeElement?.getAttribute('aria-label')).toBe('Review build, h1');
        registry.updateSession('h1/a', { ...info('a'), customName: 'deploy' });
        expect(document.activeElement?.getAttribute('aria-label')).toBe('Review deploy, h1');
    });

    it('takes a title the shell sets without a word while the terminal has the focus, and has it when focus is back', async () => {
        const { area, registry } = setup();
        const elsewhere = document.createElement('button');
        document.body.append(elsewhere);
        registry.show('h1/a', 'h1', info('a'));
        const terminal = document.activeElement as HTMLElement;
        const names = namesOf(terminal);
        for (const title of ['~', 'make', '~/src']) {
            registry.updateSession('h1/a', { ...info('a'), title });
            await frames();
        }
        expect(names).toEqual(['bash, h1']);
        elsewhere.focus();
        expect(visibleSurfaces(area)).toEqual(['~/src, h1']);
        registry.updateSession('h1/a', { ...info('a'), title: '~/docs' });
        expect(visibleSurfaces(area)).toEqual(['~/docs, h1']);
    });

    it('does the same in review mode, whose terminal behind it has the title at once', async () => {
        const { area, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.toggleReview();
        const review = document.activeElement as HTMLElement;
        registry.updateSession('h1/a', { ...info('a'), title: 'make' });
        expect(review.getAttribute('aria-label')).toBe('Review bash, h1');
        expect(visibleSurfaces(area)).toEqual(['make, h1']);
        review.blur();
        expect(review.getAttribute('aria-label')).toBe('Review make, h1');
    });

    it('names a terminal in the background after its title, for when it is shown again', () => {
        const { area, registry } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h1/b', 'h1', info('b'));
        registry.updateSession('h1/a', { ...info('a'), title: 'make' });
        const names = [...area.querySelectorAll('[role="textbox"]')].map((each) => each.getAttribute('aria-label'));
        expect(names).toEqual(['make, h1', 'bash, h1']);
    });
});

describe('TerminalRegistry output speech (A11Y-02.1, A11Y-02.4, A11Y-02.7)', () => {
    const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 300));

    it('speaks the open session’s new output, and not the screen it restores on attach', async () => {
        const { area, transport, registry, speech } = setup();
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.output(1, 'restored\r\n$ ');
        await expect.poll(() => area.textContent ?? '', { timeout: 5_000 }).toContain('restored');
        await settled();
        transport.output(1, 'hello\r\n$ ');
        await expect.poll(() => speech.spoken, { timeout: 5_000 }).toEqual(['h1/a: hello\n$']);
    });

    it('stays silent for background and muted sessions, and drops what the session left behind had waiting', async () => {
        const { transport, registry, speech } = setup();
        registry.show('h1/a', 'h1', info('a'));
        registry.show('h1/b', 'h1', info('b'));
        await expect.poll(() => transport.attached(2)).toBe(true);
        expect(speech.cancelled).toEqual(['h1/a']);
        for (const stream of [1, 2]) {
            transport.output(stream, 'restored\r\n');
        }
        await settled();
        speech.muted.add('h1/b');
        transport.output(1, 'in the background\r\n');
        transport.output(2, 'muted\r\n');
        await settled();
        expect(speech.spoken).toEqual([]);
    });
});

function targets(registry: TerminalRegistry): string[] {
    return registry.visibleLinks().map((link) => link.target);
}

describe('TerminalRegistry links (US-1.12.3)', () => {
    it('lists the links on the open terminal’s screen, and none without an open session', async () => {
        const { transport, registry } = setup();
        expect(registry.visibleLinks()).toEqual([]);
        registry.show('h1/a', 'h1', info('a'));
        await expect.poll(() => transport.attached(1)).toBe(true);
        transport.output(1, 'see https://example.com/docs\r\n');
        await expect.poll(() => targets(registry)).toEqual(['https://example.com/docs']);
    });
});
