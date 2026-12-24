import type { SessionInfo } from '@trc/protocol';
import { createIntl } from 'react-intl';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { ScreenReaderMode } from '../../shared/accessibility';
import type { SessionNotice } from '../../shared/contract';
import { formatChord, type KeymapPlatform, resolveKeymap } from '../../shared/keymap';
import type { LinkCheck } from '../../shared/links';
import { DEFAULT_SETTINGS, type Settings } from '../../shared/settings';
import { messagesFor } from '../i18n/locale';
import { WorkspaceController } from '../sessions/workspace-controller';
import {
    bashSession,
    FakeKnownHostStore,
    FakeTerminalHost,
    FakeWorkspaceClient,
} from '../sessions/workspace-test-doubles';
import type { AnnounceOptions } from './announcer';
import { NotificationCenter } from './notifications';
import { SettingsStore } from './settings/settings-store';
import { type LinkControls, type ScreenReaderControls, Shell, type ShellOptions } from './shell';
import type { AudioCue } from './sound/audio-cues';
import { paletteActions } from './workspace-actions';

/** Link checks and opens as the main process would do them. */
class FakeLinks implements LinkControls {
    readonly trusted: string[] = [];
    readonly opened: { readonly target: string; readonly trustOrigin: boolean }[] = [];

    async check(target: string): Promise<LinkCheck | undefined> {
        if (target.startsWith('javascript:')) {
            return undefined;
        }
        const origin = /^[a-z]+:\/\/[^/]+/.exec(target)?.[0];
        return { target, origin, trusted: this.trusted.some((prefix) => target.startsWith(prefix)) };
    }

    async open(target: string, trustOrigin: boolean): Promise<void> {
        this.opened.push({ target, trustOrigin });
    }
}

/** Screen-reader mode as the main process would keep it. */
class FakeScreenReader implements ScreenReaderControls {
    mode: ScreenReaderMode = 'auto';
    detected = false;
    readonly #listeners = new Set<(on: boolean) => void>();

    get screenReader(): boolean {
        return this.mode === 'auto' ? this.detected : this.mode === 'on';
    }

    async setMode(mode: ScreenReaderMode): Promise<void> {
        this.#change(() => {
            this.mode = mode;
        });
    }

    detect(detected: boolean): void {
        this.#change(() => {
            this.detected = detected;
        });
    }

    onScreenReaderChanged(listener: (on: boolean) => void): () => void {
        this.#listeners.add(listener);
        return () => this.#listeners.delete(listener);
    }

    #change(apply: () => void): void {
        const was = this.screenReader;
        apply();
        if (this.screenReader !== was) {
            for (const listener of this.#listeners) {
                listener(this.screenReader);
            }
        }
    }
}

const CONNECTED = { status: 'connected', daemon: { version: '0.2.0', sha256: 'ab', proto: 1 } } as const;
const THIS_COMPUTER = {
    id: 'local',
    address: { destination: 'localhost' },
    installRoot: '/home/tester/.trc',
    local: true,
} as const;

/** A connection whose daemon `manager` runs. */
function runBy(manager: 'launchd' | 'systemd' | 'openrc' | 'windowsRun' | 'detached') {
    const login = manager === 'systemd' || manager === 'openrc' ? { startsAtLogin: true } : {};
    return {
        ...CONNECTED,
        daemon: { ...CONNECTED.daemon, service: { manager, sessionsEndAtLogout: false, ...login } },
    };
}

const NO_CHORD = { ctrl: false, option: false, shift: false, cmd: false, key: '' } as const;

class FakeSettingsSource {
    stored: Settings = { ...DEFAULT_SETTINGS, terminalZoom: 190 };
    readonly changes: Partial<Settings>[] = [];
    /** Whether config.json refuses changes, as on a read-only disk. */
    refuse = false;

    get(): Promise<Settings> {
        return Promise.resolve(this.stored);
    }

    set(change: Partial<Settings>): Promise<void> {
        if (this.refuse) {
            return Promise.reject(new Error('read-only'));
        }
        this.changes.push(change);
        this.stored = { ...this.stored, ...change };
        return Promise.resolve();
    }
}

/** The workspace a shell test drives, with This computer known first when `local` holds. */
function workspaceFor(client: FakeWorkspaceClient, terminals: FakeTerminalHost, local: boolean): WorkspaceController {
    const known = local ? [THIS_COMPUTER] : [];
    const options = local ? { localName: 'This computer' } : {};
    return new WorkspaceController(client, terminals, new FakeKnownHostStore(known), options);
}

/** A sidebar 400 px wide and expanded, recording each collapse in `saved`. */
function fakeSidebar(saved: boolean[]) {
    return {
        width: () => Promise.resolve(400),
        setWidth: () => Promise.resolve(),
        collapsed: () => Promise.resolve(false),
        setCollapsed: (collapsed: boolean) => {
            saved.push(collapsed);
            return Promise.resolve();
        },
    };
}

/** What a shell test starts with besides its settings: This computer known first, and the sessions hosts list. */
interface SetupOptions {
    readonly local?: boolean;
    readonly sessions?: readonly SessionInfo[];
    readonly osNotifications?: ShellOptions['osNotifications'];
    readonly platform?: KeymapPlatform;
}

async function setup(narrow = false, stored: Partial<Settings> = {}, options: SetupOptions = {}) {
    const client = new FakeWorkspaceClient(options.sessions ?? [bashSession('a')]);
    const terminals = new FakeTerminalHost([]);
    const workspace = workspaceFor(client, terminals, options.local === true);
    const spoken: string[] = [];
    const saved: boolean[] = [];
    const screenReader = new FakeScreenReader();
    const links = new FakeLinks();
    const source = new FakeSettingsSource();
    source.stored = { ...source.stored, ...stored };
    const settings = new SettingsStore(source);
    const intl = createIntl({ locale: 'en', messages: messagesFor('en') });
    const cues: AudioCue[] = [];
    const notifications = new NotificationCenter(() => 0);
    const shell = new Shell({
        workspace,
        terminals,
        cues: { play: (cue) => cues.push(cue) },
        sidebar: fakeSidebar(saved),
        announcer: {
            announce: (text: string, options?: AnnounceOptions) =>
                spoken.push(options?.politeness === 'assertive' ? `! ${text}` : text),
        },
        notifications,
        keymap: resolveKeymap({}, { platform: options.platform ?? 'mac' }),
        intl,
        document,
        isNarrow: () => narrow,
        screenReader,
        links,
        settings,
        ...(options.osNotifications === undefined ? {} : { osNotifications: options.osNotifications }),
    });
    onTestFinished(shell.start());
    await settings.load();
    await workspace.load();
    await workspace.addHost('devbox-1');
    const zooms = (): (number | undefined)[] => source.changes.map((change) => change.terminalZoom);
    return {
        client,
        terminals,
        workspace,
        shell,
        spoken,
        saved,
        screenReader,
        intl,
        links,
        zooms,
        source,
        cues,
        notifications,
    };
}

describe('Shell commands (A11Y-05.3, A11Y-05.4, A11Y-02.4)', () => {
    it('registers every command with its name, for the palette', async () => {
        const { shell } = await setup();
        expect(shell.commands.list().map((command) => command.label)).toEqual([
            'Next region',
            'Previous region',
            'Show command palette',
            'Go to session…',
            'Show notifications',
            'Show or hide the sidebar',
            'Tab moves focus',
            'Send next key to terminal',
            'Mute output announcements',
            'New session',
            'New session with options…',
            'Next session',
            'Previous session',
            'Close session…',
            'List links…',
            'Bigger terminal text',
            'Smaller terminal text',
            'Default terminal text size',
            'Review mode',
            'Find…',
            'Clear scrollback',
            'Accessibility help',
            'User guide',
            'Settings…',
            'Quit and Stop All Sessions…',
            'Previous command',
            'Next command',
            'Read last command output',
            'Select last command output',
            'Copy last command output',
        ]);
    });

    it('toggles Tab focus mode in every terminal and says which way Tab goes', async () => {
        const { shell, terminals, spoken } = await setup();
        shell.run('terminal.toggleTabFocus');
        expect(terminals.tabFocusMode).toBe(true);
        expect(shell.state.getState().tabFocusMode).toBe(true);
        shell.run('terminal.toggleTabFocus');
        expect(spoken).toEqual(['Tab moves focus out of the terminal.', 'Tab goes to the terminal.']);
    });
});

describe('Shell: next key and mute (A11Y-05.3, A11Y-02.4)', () => {
    it('sends the next key only to an open session, and mutes that session’s output', async () => {
        const { shell, client, workspace, terminals, spoken } = await setup();
        shell.run('terminal.sendNextKey');
        shell.run('announcements.toggleMute');
        expect(spoken).toEqual(['No session is open.', 'No session is open.']);
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        workspace.open('host-0/a');
        shell.run('terminal.sendNextKey');
        shell.run('announcements.toggleMute');
        expect(terminals.nextKeys).toBe(1);
        expect(shell.isMuted('host-0/a')).toBe(true);
        shell.run('announcements.toggleMute');
        expect(shell.isMuted('host-0/a')).toBe(false);
        expect(spoken.slice(-3)).toEqual([
            'The next key goes to the terminal.',
            'Output announcements off for bash.',
            'Output announcements on for bash.',
        ]);
    });
});

describe('Shell screen-reader mode (A11Y-10.2)', () => {
    it('announces when screen-reader mode turns on or off', async () => {
        const { screenReader, spoken } = await setup();
        screenReader.detect(true);
        screenReader.detect(false);
        expect(spoken).toEqual(['Screen reader mode on.', 'Screen reader mode off.']);
    });

    it('sets the mode the user picks, and confirms it when the mode was already in effect', async () => {
        const { shell, screenReader, spoken } = await setup();
        screenReader.detect(true);
        await shell.setScreenReaderMode('off');
        await shell.setScreenReaderMode('auto');
        await shell.setScreenReaderMode('on');
        expect(screenReader.mode).toBe('on');
        expect(spoken).toEqual([
            'Screen reader mode on.',
            'Screen reader mode off.',
            'Screen reader mode on.',
            'Screen reader mode on.',
        ]);
    });

    it('offers the other screen-reader modes in the command palette', async () => {
        const { shell, workspace, screenReader, intl } = await setup();
        const labels = (): string[] =>
            paletteActions(intl, shell, workspace)
                .map((action) => action.label)
                .filter((label) => label.startsWith('Screen reader'));
        expect(labels()).toEqual(['Screen reader mode: on', 'Screen reader mode: off']);
        await screenReader.setMode('off');
        expect(labels()).toEqual(['Screen reader mode: automatic', 'Screen reader mode: on']);
    });
});

describe('Shell links (US-1.12.3, US-1.12.4)', () => {
    it('opens a link that starts with a trusted prefix at once', async () => {
        const { shell, links } = await setup();
        links.trusted.push('https://github.com');
        await shell.openLink({ text: 'issues', target: 'https://github.com/trc/issues' });
        expect(links.opened).toEqual([{ target: 'https://github.com/trc/issues', trustOrigin: false }]);
        expect(shell.state.getState().linkDialog).toBeUndefined();
    });

    it('asks before opening any other link, then opens it, trusting its origin when the user asks', async () => {
        const { shell, links } = await setup();
        await shell.openLink({ text: 'the docs', target: 'https://example.com/docs' });
        expect(shell.state.getState().linkDialog).toEqual({
            kind: 'confirm',
            text: 'the docs',
            check: { target: 'https://example.com/docs', origin: 'https://example.com', trusted: false },
        });
        expect(links.opened).toEqual([]);
        await shell.confirmLink(true);
        expect(links.opened).toEqual([{ target: 'https://example.com/docs', trustOrigin: true }]);
        expect(shell.state.getState().linkDialog).toBeUndefined();
    });

    it('says when it will not open a link', async () => {
        const { shell, links, spoken } = await setup();
        await shell.openLink({ text: 'click me', target: 'javascript:alert(1)' });
        expect(links.opened).toEqual([]);
        expect(spoken).toEqual(['TRC doesn’t open this kind of link.']);
    });

    it('lists the links on the screen, or says there are none', async () => {
        const { shell, terminals, spoken } = await setup();
        shell.run('terminal.listLinks');
        expect(spoken).toEqual(['No links on the screen.']);
        terminals.links = [{ text: 'https://example.com', target: 'https://example.com' }];
        shell.run('terminal.listLinks');
        expect(shell.state.getState().linkDialog).toEqual({ kind: 'list', links: terminals.links });
    });
});

describe('Shell paste and copy (US-1.12.1, US-1.12.2, A11Y-04.7)', () => {
    it('asks before a paste of more than one line, stating the line count, and pastes once confirmed', async () => {
        const { shell, terminals } = await setup();
        shell.requestPaste('host-0/a', 'make\nmake install\n');
        expect(shell.state.getState().pasteDialog).toEqual({ key: 'host-0/a', text: 'make\nmake install\n', lines: 2 });
        expect(terminals.pasted).toEqual([]);
        shell.confirmPaste();
        expect(terminals.pasted).toEqual([['host-0/a', 'make\nmake install\n']]);
        expect(shell.state.getState().pasteDialog).toBeUndefined();
    });

    it('announces a copy past the selection cap', async () => {
        const { shell, spoken } = await setup();
        shell.terminalNotice('host-0/a', { kind: 'copy-capped', lines: 6_000 });
        expect(spoken).toEqual(['Copied all 6,000 lines. Assistive technology sees 5,000 of them.']);
    });

    it('announces a copy of more lines than review mode shows at once', async () => {
        const { shell, spoken } = await setup();
        shell.terminalNotice('host-0/a', { kind: 'copy-capped', lines: 1_100, seen: 500 });
        expect(spoken).toEqual(['Copied all 1,100 lines. Assistive technology sees 500 of them.']);
    });

    it('announces when a program writes the clipboard (SEC-06.1)', async () => {
        const { shell, spoken } = await setup();
        shell.terminalNotice('host-0/a', { kind: 'clipboard-written' });
        expect(spoken).toEqual(['A program on devbox-1 put text on the clipboard.']);
    });
});

describe('Shell: commands shell integration marks (US-5.2)', () => {
    it('moves between commands with Option+Command+Up and Down, and says where it is', async () => {
        const { client, workspace, terminals, spoken } = await setup();
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        workspace.open('host-0/a');
        terminals.move = { kind: 'moved', line: '$ make test', exitCode: 2, running: false };
        spoken.length = 0;
        await userEvent.keyboard('{Alt>}{Meta>}{ArrowUp}{/Meta}{/Alt}');
        terminals.move = { kind: 'edge', direction: 'next' };
        await userEvent.keyboard('{Alt>}{Meta>}{ArrowDown}{/Meta}{/Alt}');
        expect(terminals.commandSteps).toEqual(['previous', 'next']);
        expect(spoken).toEqual(['$ make test. Failed, exit code 2.', 'No later command.']);
    });

    it('announces a command that failed in the open session and plays its cue, but no success cue by default', async () => {
        const { shell, client, workspace, spoken, cues } = await setup(false, { audioCues: true });
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        workspace.open('host-0/a');
        spoken.length = 0;
        cues.length = 0;
        shell.terminalNotice('host-0/a', { kind: 'command-finished', exitCode: 127 });
        shell.terminalNotice('host-0/a', { kind: 'command-finished', exitCode: 0 });
        expect(spoken).toEqual(['Command failed, exit code 127.']);
        expect(cues).toEqual(['command-failed']);
        expect(shell.state.getState().lastCommand).toEqual({ key: 'host-0/a', exitCode: 0 });
    });
});

describe('Shell: background events (US-5.3)', () => {
    it('posts an OS notification when asked, and opens the session whose notification is chosen', async () => {
        const posted: SessionNotice[] = [];
        let chosen: ((key: string) => void) | undefined;
        const osNotifications = {
            post: async (notice: SessionNotice) => {
                posted.push(notice);
                return true;
            },
            onChosen: (listener: (key: string) => void) => {
                chosen = listener;
                return () => undefined;
            },
        };
        const { shell, client, workspace, terminals } = await setup(
            false,
            { notifyBackgroundBell: true },
            { osNotifications },
        );
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        shell.terminalNotice('host-0/a', { kind: 'bell' });
        expect(posted).toEqual([{ title: 'bash on devbox-1', body: 'Bell.', key: 'host-0/a' }]);
        chosen?.('host-0/a');
        expect(workspace.store.getState().open).toBe('host-0/a');
        expect(terminals.shown.at(-1)).toBe('host-0/a');
    });
});

describe('Shell bell and new output below (A11Y-08.2, A11Y-08.4)', () => {
    it('badges a background session’s bell, and shows and announces the open session’s without flashing', async () => {
        const { shell, client, workspace, spoken } = await setup();
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        shell.terminalNotice('host-0/a', { kind: 'bell' });
        expect(workspace.store.getState().bells.has('host-0/a')).toBe(true);
        expect(shell.state.getState().bell).toBe(false);
        workspace.open('host-0/a');
        spoken.length = 0;
        shell.terminalNotice('host-0/a', { kind: 'bell' });
        expect(shell.state.getState().bell).toBe(true);
        expect(spoken).toEqual(['Bell in bash.']);
        await expect.poll(() => shell.state.getState().bell, { timeout: 5_000 }).toBe(false);
    });

    it('keeps showing the bell for 3 s after the latest one, not the first', async () => {
        const { shell, client, workspace } = await setup();
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        workspace.open('host-0/a');
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        onTestFinished(() => {
            vi.useRealTimers();
        });
        shell.terminalNotice('host-0/a', { kind: 'bell' });
        vi.advanceTimersByTime(2_900);
        shell.terminalNotice('host-0/a', { kind: 'bell' });
        vi.advanceTimersByTime(200);
        expect(shell.state.getState().bell).toBe(true);
        vi.advanceTimersByTime(2_900);
        expect(shell.state.getState().bell).toBe(false);
    });

    it('announces refused input right away, saying why (US-1.14.2)', async () => {
        const { shell, spoken } = await setup();
        shell.terminalNotice('host-0/a', { kind: 'input-refused', reason: 'disconnected' });
        expect(spoken).toEqual(['! Disconnected — input not sent.']);
        shell.terminalNotice('host-0/b', { kind: 'input-refused', reason: 'opening' });
        expect(spoken.at(-1)).toBe('! Session still opening — input not sent.');
    });

    it('announces new output below a pinned viewport', async () => {
        const { shell, spoken } = await setup();
        shell.terminalNotice('host-0/a', { kind: 'output-below' });
        expect(spoken).toEqual(['New output below.']);
    });
});

/** The shell with one host connected and its session open. */
async function sessionOpen() {
    const harness = await setup();
    harness.client.push('host-0', CONNECTED);
    await expect.poll(() => harness.workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
    harness.workspace.open('host-0/a');
    harness.spoken.length = 0;
    return harness;
}

describe('Shell: the open session ends (US-1.10.9)', () => {
    it('says once that the open session ended, and why', async () => {
        const { shell, client, workspace, spoken } = await sessionOpen();
        const running = workspace.store.getState().sessions.get('host-0')?.[0];
        if (running === undefined) {
            throw new Error('no session');
        }
        const exited = { ...running, state: 'exited', exit: { code: 2 } } as const;
        client.message('host-0', { type: 'sessionEvent', change: { kind: 'updated', session: exited } });
        client.message('host-0', { type: 'sessionEvent', change: { kind: 'updated', session: { ...exited } } });
        await expect.poll(() => spoken).toEqual(['bash ended: Exited with code 2.']);
        expect(shell.state.getState().sessionDialog).toBeUndefined();
    });

    it('says nothing again of a session already known to have ended when its host reconnects', async () => {
        const exited = { ...bashSession('a'), state: 'exited', exit: { code: 2 } } as const;
        const { client, workspace, spoken } = await setup(false, {}, { sessions: [exited] });
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        workspace.open('host-0/a');
        spoken.length = 0;
        client.push('host-0', { status: 'disconnected', reason: 'ping-timeout' });
        client.push('host-0', { status: 'reconnecting', attempt: 1, nextAttemptAt: 0, failure: undefined });
        client.push('host-0', CONNECTED);
        await expect.poll(() => spoken).toContain('Reconnected to devbox-1.');
        expect(spoken.filter((text) => text.includes('ended'))).toEqual([]);
    });
});

describe('Shell: Close session (US-1.10.4, US-1.10.8)', () => {
    it('asks to close the open session, whatever its state, and says when none is open', async () => {
        const plain = await setup();
        plain.shell.run('session.close');
        expect(plain.spoken).toEqual(['No session is open.']);
        expect(plain.shell.state.getState().sessionDialog).toBeUndefined();
        const { shell } = await sessionOpen();
        shell.run('session.close');
        expect(shell.state.getState().sessionDialog).toEqual({ kind: 'close', key: 'host-0/a' });
    });
});

describe('Shell review mode and find (A11Y-03, US-1.13)', () => {
    it('toggles review mode for the open session, and says when there is none', async () => {
        const plain = await setup();
        plain.shell.run('review.toggle');
        expect(plain.spoken).toEqual(['No session is open.']);
        const { shell, terminals } = await sessionOpen();
        shell.run('review.toggle');
        expect(terminals.reviewOpen).toBe(true);
    });

    it('searches as the user types, announces "match 3 of 17", steps, and ends the search on close', async () => {
        const { shell, terminals, spoken } = await sessionOpen();
        terminals.matches = 17;
        shell.run('terminal.find');
        expect(shell.state.getState().find).toEqual({
            query: '',
            caseSensitive: false,
            regex: false,
            result: undefined,
        });
        shell.updateFind({ query: 'err' });
        expect(shell.state.getState().find?.result).toEqual({ index: 16, count: 17 });
        shell.stepFind('previous');
        shell.stepFind('previous');
        expect(spoken).toEqual(['Match 17 of 17.', 'Match 16 of 17.', 'Match 15 of 17.']);
        shell.updateFind({ regex: true, query: '(' });
        expect(shell.state.getState().find?.result).toBe('invalid');
        terminals.matches = 0;
        shell.updateFind({ regex: false, query: 'nothing' });
        expect(spoken.at(-1)).toBe('No matches.');
        shell.closeFind();
        expect(shell.state.getState().find).toBeUndefined();
        expect(terminals.searches.at(-1)).toBe('<end>');
    });

    it('keeps and announces the result when Find opens again over a search', async () => {
        const { shell, terminals, spoken } = await sessionOpen();
        terminals.matches = 3;
        shell.run('terminal.find');
        shell.updateFind({ query: 'err' });
        shell.run('terminal.find');
        expect(shell.state.getState().find?.result).toEqual({ index: 2, count: 3 });
        expect(spoken).toEqual(['Match 3 of 3.', 'Match 3 of 3.']);
    });

    it('announces output that arrives in review mode, with the keys that reach the end on each OS', async () => {
        const { shell, spoken } = await sessionOpen();
        shell.terminalNotice('host-0/a', { kind: 'review-output' });
        expect(spoken).toEqual(['New output. Command-Down Arrow goes to the end.']);
        const windows = await setup(false, {}, { platform: 'windows' });
        windows.shell.terminalNotice('host-0/a', { kind: 'review-output' });
        expect(windows.spoken).toContain('New output. Control-End goes to the end.');
    });
});

describe('Shell find over rows a resync skipped (D-45)', () => {
    it('fetches the rows a resync skipped when Find opens, and searches them again (D-45)', async () => {
        const { shell, terminals } = await sessionOpen();
        terminals.matches = 3;
        shell.run('terminal.find');
        expect(terminals.fills).toBe(0);
        shell.updateFind({ query: 'err' });
        terminals.gap = true;
        terminals.matches = 5;
        shell.run('terminal.find');
        expect(terminals.fills).toBe(1);
        await vi.waitFor(() => expect(shell.state.getState().find?.result).toEqual({ index: 4, count: 5 }));
    });
});

describe('Shell: Clear scrollback (US-3.2.3)', () => {
    it('clears the open session’s scrollback in the daemon and says so, or that no session is open', async () => {
        const { shell, client, workspace, spoken } = await setup();
        shell.run('terminal.clearScrollback');
        client.push('host-0', CONNECTED);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        workspace.open('host-0/a');
        spoken.length = 0;
        shell.run('terminal.clearScrollback');
        await expect.poll(() => spoken).toContain('Scrollback cleared.');
        expect(client.requests).toContainEqual({ type: 'clearScrollback', session: 'a' });
    });
});

describe('Shell: managing a host’s daemon (US-3.3.2, US-3.3.3)', () => {
    const SAVING = { status: 'connected', daemon: { version: '0.4.0', sha256: 'ab', proto: 3 } } as const;
    const listed = (notifications: NotificationCenter) =>
        notifications.store.getState().items.map((item) => [item.level, item.text]);

    it('restarts the daemon and says so, instead of reporting the connection lost', async () => {
        const { shell, client, workspace, spoken, notifications } = await setup();
        client.push('host-0', SAVING);
        await expect.poll(() => workspace.store.getState().sessions.get('host-0')?.length).toBe(1);
        spoken.length = 0;
        await shell.restartDaemon('host-0');
        client.push('host-0', { status: 'disconnected', reason: 'channel-closed' });
        client.push('host-0', SAVING);
        expect(spoken).toEqual(['Restarting the daemon on devbox-1.', 'Daemon restarted on devbox-1.']);
        expect(listed(notifications)).toEqual([['info', 'Daemon restarted on devbox-1.']]);
    });

    it('reports a restart whose reconnection fails as any failure, and stops saying it restarts', async () => {
        const { shell, client, workspace, notifications } = await setup();
        client.push('host-0', SAVING);
        await shell.restartDaemon('host-0');
        client.push('host-0', { status: 'disconnected', reason: 'channel-closed' });
        client.push('host-0', { status: 'failed', failure: { kind: 'no-answer', details: '' } });
        expect(workspace.store.getState().hosts[0]?.daemonAction).toBeUndefined();
        expect(listed(notifications)[0]?.[1]).toMatch(/^Couldn’t connect to devbox-1\./);
    });

    it('removes the daemon and says what it kept in the install location, or why it failed', async () => {
        const { shell, client, spoken, notifications } = await setup();
        client.push('host-0', SAVING);
        spoken.length = 0;
        client.removal = { kind: 'removed', kept: ['notes.txt'] };
        await shell.removeDaemon('host-0');
        client.removal = { kind: 'failed', failure: { kind: 'no-answer', details: '' } };
        await shell.removeDaemon('host-0');
        expect(spoken).toEqual([
            'Removing the daemon from devbox-1.',
            'Daemon removed from devbox-1. ~/.trc keeps 1 item TRC did not write.',
            'Removing the daemon from devbox-1.',
            expect.stringMatching(/^! Couldn’t remove the daemon from devbox-1\. /),
        ]);
        expect(listed(notifications).map(([level]) => level)).toEqual(['error', 'info']);
    });
});

describe('Shell terminal text size (A11Y-07.4)', () => {
    it('applies the saved size, steps it by 10% up to 200%, keeps and announces it, and resets it', async () => {
        const { shell, terminals, spoken, zooms } = await setup();
        await expect.poll(() => terminals.zoom).toBe(190);
        shell.run('terminal.zoomIn');
        shell.run('terminal.zoomIn');
        expect(terminals.zoom).toBe(200);
        shell.run('terminal.zoomReset');
        shell.run('terminal.zoomOut');
        expect(terminals.zoom).toBe(90);
        expect(zooms()).toEqual([200, 200, 100, 90]);
        expect(spoken).toEqual([
            'Terminal text 200%, the largest.',
            'Terminal text 200%, the largest.',
            'Terminal text 100%.',
            'Terminal text 90%.',
        ]);
    });
});

describe('Shell sidebar and dialogs (US-1.6.3)', () => {
    it('hides and shows the sidebar column and keeps it, or the panel in a narrow window', async () => {
        const wide = await setup();
        wide.shell.run('sidebar.toggle');
        expect(wide.shell.state.getState().sidebarCollapsed).toBe(true);
        expect(wide.saved).toEqual([true]);
        expect(wide.spoken).toEqual(['Sidebar hidden.']);
        const narrow = await setup(true);
        narrow.shell.run('sidebar.toggle');
        expect(narrow.shell.state.getState()).toMatchObject({ panelOpen: true, sidebarCollapsed: false });
        expect(narrow.saved).toEqual([]);
    });

    it('opens the palette and the notification list', async () => {
        const { shell } = await setup();
        shell.run('palette.show');
        shell.run('notifications.show');
        expect(shell.state.getState()).toMatchObject({ paletteOpen: true, notificationsOpen: true });
        let ran = false;
        shell.closePalette(() => {
            ran = true;
        });
        expect(shell.state.getState().paletteOpen).toBe(false);
        await expect.poll(() => ran).toBe(true);
    });
});

describe('Shell settings (A11Y-05.4, A11Y-10.3)', () => {
    it('opens the settings page with what config.json holds now, and closes it', async () => {
        const { shell, source } = await setup();
        source.stored = { ...source.stored, theme: 'dark' };
        shell.run('settings.show');
        await expect.poll(() => shell.state.getState().settingsOpen).toBe(true);
        expect(shell.settings?.current.theme).toBe('dark');
        shell.closeSettings();
        expect(shell.state.getState().settingsOpen).toBe(false);
    });

    it('starts with Tab focus mode as kept, and keeps each toggle', async () => {
        const { shell, terminals, source } = await setup(false, { tabFocusMode: true });
        expect(terminals.tabFocusMode).toBe(true);
        shell.run('terminal.toggleTabFocus');
        expect(terminals.tabFocusMode).toBe(false);
        expect(source.changes).toEqual([{ tabFocusMode: false }]);
    });

    it('puts the kept shortcuts and plain F6 in force, and follows changes to them (A11Y-05.2, A11Y-05.7)', async () => {
        const { shell } = await setup(false, { shortcuts: { 'terminal.find': 'Ctrl+Cmd+G' } });
        expect(formatChord(shell.keymap.chordFor('terminal.find') ?? NO_CHORD)).toBe('Ctrl+Cmd+G');
        await shell.settings?.update({ plainF6: true });
        const regions: string[] = [];
        shell.commands.register({ id: 'region.next', label: 'Next region', run: () => regions.push('next') });
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F6', bubbles: true, cancelable: true }));
        expect(regions).toEqual(['next']);
    });

    it('in brief verbosity, announces no connection steps but still a security-key touch', async () => {
        const { client, spoken } = await setup(false, { verbosity: 'brief' });
        client.push('host-0', { status: 'connecting', step: 'connecting', touch: undefined });
        client.push('host-0', { status: 'connecting', step: 'connecting', touch: 'Confirm user presence' });
        client.push('host-0', { status: 'connecting', step: 'uploading', touch: undefined });
        expect(spoken).toEqual(['! Touch your security key for devbox-1']);
    });
});

describe('Shell connection progress (US-1.4.5, US-1.3.2)', () => {
    it('announces each step politely and a security-key touch assertively', async () => {
        const { client, spoken } = await setup();
        client.push('host-0', { status: 'connecting', step: 'connecting', touch: undefined });
        client.push('host-0', { status: 'connecting', step: 'connecting', touch: 'Confirm user presence' });
        client.push('host-0', { status: 'connecting', step: 'uploading', touch: undefined });
        expect(spoken).toEqual([
            'devbox-1: Connecting.',
            '! Touch your security key for devbox-1',
            'devbox-1: Uploading the daemon.',
        ]);
    });
});

describe('Shell sound cues (A11Y-12.4)', () => {
    it('plays a cue beside each connection report and refused keystroke', async () => {
        const { client, shell, cues } = await setup();
        client.push('host-0', CONNECTED);
        client.push('host-0', { status: 'disconnected', reason: { kind: 'timeout' } } as never);
        client.push('host-0', { status: 'failed', failure: { kind: 'dns', host: 'devbox-1', details: '' } });
        shell.terminalNotice('host-0/a', { kind: 'input-refused', reason: 'disconnected' });
        expect(cues).toEqual(['connected', 'disconnected', 'failed', 'input-refused']);
    });
});

describe('Shell action failures (US-1.10, US-1.14.3, WCAG 3.3.1)', () => {
    it('announces and lists a settings change that could not be kept', async () => {
        const { shell, source, spoken, cues } = await setup();
        source.refuse = true;
        shell.run('terminal.zoomIn');
        await vi.waitFor(() =>
            expect(spoken).toContain('! Couldn’t save the settings, so they are back as they were.'),
        );
        expect(shell.notifications.store.getState().items.map((item) => item.level)).toEqual(['error']);
        expect(cues).toContain('failed');
    });

    it('announces assertively, lists and cues an action the daemon refuses, with its reason', async () => {
        const { shell, client, workspace, spoken, cues } = await setup();
        client.push('host-0', CONNECTED);
        await vi.waitFor(() => expect(workspace.store.getState().sessions.get('host-0')).toHaveLength(1));
        client.refused.set('close', 'unknownSession');
        await workspace.closeSession('host-0/a');
        const text = 'Couldn’t close the session on devbox-1. The session no longer exists.';
        expect(spoken).toContain(`! ${text}`);
        expect(shell.notifications.store.getState().items.map((item) => [item.text, item.level])).toEqual([
            [text, 'error'],
        ]);
        expect(cues).toContain('failed');
    });

    it('reports the same failure each time it happens, and a failure without a known reason', async () => {
        const { client, workspace, spoken } = await setup();
        client.push('host-0', CONNECTED);
        await vi.waitFor(() => expect(workspace.store.getState().sessions.get('host-0')).toHaveLength(1));
        await workspace.newSession('host-0');
        await workspace.newSession('host-0');
        const text = '! Couldn’t create a session on devbox-1. Try again.';
        expect(spoken.filter((entry) => entry === text)).toHaveLength(2);
    });
});

describe('Shell: shared sessions (US-2.6)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('announces input from another client in the open session once per burst (US-2.6.4)', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        const { shell, spoken } = await sessionOpen();
        shell.peerInput('host-0/a');
        vi.setSystemTime(Date.now() + 1_000);
        shell.peerInput('host-0/a');
        shell.peerInput('host-0/b');
        expect(spoken).toEqual(['Input from another client.']);
        vi.setSystemTime(Date.now() + 5_000);
        shell.peerInput('host-0/a');
        expect(spoken).toEqual(['Input from another client.', 'Input from another client.']);
    });

    it('notes which sessions show a size another client set (US-2.6.2)', async () => {
        const { shell } = await sessionOpen();
        shell.terminalNotice('host-0/a', { kind: 'size', setElsewhere: true });
        expect(shell.state.getState().sizeSetElsewhere).toEqual(new Set(['host-0/a']));
        shell.terminalNotice('host-0/a', { kind: 'size', setElsewhere: false });
        expect(shell.state.getState().sizeSetElsewhere).toEqual(new Set());
    });
});

describe('Shell host reports on Windows (US-6.2.1)', () => {
    it('says once on Windows, with what to do, that This computer’s daemon will not start at sign-in (US-6.2.1)', async () => {
        const { client, spoken } = await setup(false, {}, { local: true, platform: 'windows' });
        const lost = { status: 'disconnected', reason: 'ping-timeout' } as const;
        client.push('local', runBy('windowsRun'));
        expect(spoken.filter((text) => text.includes('sign in'))).toEqual([]);
        client.push('local', lost);
        client.push('local', runBy('detached'));
        const warning =
            'This computer’s daemon is not set to start when you sign in, so your sessions come back only once the ' +
            'app connects again. If TRC daemon is turned off in Settings, Apps, Startup, turn it on. Then choose Restart ' +
            'daemon in the details of This computer.';
        expect(spoken.filter((text) => text.includes('sign in'))).toEqual([warning]);
        expect(spoken.some((text) => text.includes('LaunchAgent'))).toBe(false);
    });
});

describe('Shell on Linux: how This computer’s daemon runs (US-7.2.1)', () => {
    it.each(['systemd', 'openrc'] as const)('says nothing while %s starts it at login', async (manager) => {
        const { shell, client, spoken } = await setup(false, {}, { local: true, platform: 'linux' });
        client.push('local', runBy(manager));
        expect(spoken).toEqual(['This computer connected.']);
        expect(shell.notifications.store.getState().items).toEqual([]);
    });

    it('says nothing of a daemon that ran before it was registered, which starts at the next login', async () => {
        const { client, spoken } = await setup(false, {}, { local: true, platform: 'linux' });
        const service = { manager: 'detached', sessionsEndAtLogout: false, startsAtLogin: true } as const;
        client.push('local', { ...CONNECTED, daemon: { ...CONNECTED.daemon, service } });
        expect(spoken).toEqual(['This computer connected.']);
    });

    it.each([
        [true, 'turned on', false],
        [false, 'turned off by the user', false],
        [undefined, 'not registered', true],
    ] as const)(
        'trusts the daemon on the next login, whatever runs it now: %s, %s (US-7.2.1)',
        async (starts, _, told) => {
            const { client, spoken } = await setup(false, {}, { local: true, platform: 'linux' });
            const login = starts === undefined ? {} : { startsAtLogin: starts };
            const service = { manager: 'systemd', sessionsEndAtLogout: false, ...login } as const;
            client.push('local', { ...CONNECTED, daemon: { ...CONNECTED.daemon, service } });
            expect(spoken.some((text) => text.startsWith('TRC could not register This computer’s daemon'))).toBe(told);
        },
    );

    it('says that logging out ends programs where it does (US-7.2.3)', async () => {
        const { client, spoken } = await setup(false, {}, { local: true, platform: 'linux' });
        const service = { manager: 'detached', sessionsEndAtLogout: true } as const;
        client.push('local', { ...CONNECTED, daemon: { ...CONNECTED.daemon, service } });
        expect(spoken.at(-1)).toMatch(/connects again\. Programs end when you log out\.$/);
    });

    it('states the reduced guarantee once, not as an error, without a service manager', async () => {
        const { shell, client, spoken } = await setup(false, {}, { local: true, platform: 'linux' });
        client.push('local', runBy('detached'));
        client.push('local', { status: 'disconnected', reason: 'ping-timeout' });
        client.push('local', runBy('detached'));
        const notice =
            'TRC could not register This computer’s daemon with systemd or OpenRC, so nothing starts it at login or ' +
            'after a crash; your sessions come back when the app connects again. Programs keep running when you log out.';
        expect(spoken.filter((text) => text.includes('OpenRC'))).toEqual([notice]);
        const listed = shell.notifications.store.getState().items.filter((item) => item.text === notice);
        expect(listed.map((item) => item.level)).toEqual(['info']);
    });
});

describe('Shell host reports (A11Y-12.1, A11Y-12.2)', () => {
    it('announces a connection, and announces and lists a lost one', async () => {
        const { shell, client, spoken } = await setup();
        client.push('host-0', CONNECTED);
        client.push('host-0', { status: 'disconnected', reason: { kind: 'timeout' } } as never);
        expect(spoken).toEqual(['devbox-1 connected.', '! Connection to devbox-1 lost.']);
        expect(shell.notifications.store.getState().items.map((item) => item.text)).toEqual([
            'Connection to devbox-1 lost.',
        ]);
    });

    it('says once, with what to do, that This computer’s daemon runs without its LaunchAgent (US-4.1.3)', async () => {
        const { shell, client, spoken, workspace } = await setup(false, {}, { local: true });
        const lost = { status: 'disconnected', reason: 'ping-timeout' } as const;
        const devbox = workspace.store.getState().hosts.find((host) => host.destination === 'devbox-1');
        client.push(devbox?.id ?? '', runBy('detached'));
        client.push('local', runBy('detached'));
        client.push('local', lost);
        client.push('local', runBy('detached'));
        const warning =
            'This computer’s daemon runs without its LaunchAgent, so it won’t start at login or restart after a ' +
            'crash. If trcd is turned off in System Settings, General, Login Items & Extensions, turn it on. ' +
            'Then choose ' +
            'Restart daemon in the details of This computer.';
        expect(spoken.filter((text) => text.includes('LaunchAgent'))).toEqual([warning]);
        client.push('local', lost);
        client.push('local', runBy('launchd'));
        client.push('local', lost);
        client.push('local', runBy('detached'));
        expect(spoken.filter((text) => text.includes('LaunchAgent'))).toEqual([warning, warning]);
        const listed = shell.notifications.store.getState().items.filter((item) => item.text === warning);
        expect(listed.map((item) => item.level)).toEqual(['error', 'error']);
    });

    it('announces and lists Reconnected once a lost host is back, and not the steps of each attempt (US-2.2.2)', async () => {
        const { shell, client, spoken } = await setup();
        client.push('host-0', CONNECTED);
        client.push('host-0', { status: 'disconnected', reason: 'ping-timeout' });
        client.push('host-0', { status: 'reconnecting', attempt: 1, nextAttemptAt: 0, failure: undefined });
        client.push('host-0', { status: 'connecting', step: 'connecting', touch: undefined });
        client.push('host-0', CONNECTED);
        expect(spoken).toEqual(['devbox-1 connected.', '! Connection to devbox-1 lost.', 'Reconnected to devbox-1.']);
        expect(shell.notifications.store.getState().items.map((item) => [item.text, item.level])).toEqual([
            ['Reconnected to devbox-1.', 'info'],
            ['Connection to devbox-1 lost.', 'error'],
        ]);
    });

    it('lists every failed connection, and announces it unless its alert dialog already does', async () => {
        const { shell, client, workspace, spoken } = await setup();
        const failure = { kind: 'dns', host: 'devbox-1', details: '' } as const;
        workspace.connectAll();
        client.push('host-0', { status: 'failed', failure });
        expect(spoken).toEqual(['Couldn’t connect to devbox-1. devbox-1 couldn’t be found.']);
        workspace.toggleConnection('host-0');
        client.push('host-0', { status: 'connecting', step: 'connecting' } as never);
        client.push('host-0', { status: 'failed', failure });
        expect(spoken).toEqual(['Couldn’t connect to devbox-1. devbox-1 couldn’t be found.', 'devbox-1: Connecting.']);
        expect(shell.notifications.store.getState().items).toHaveLength(2);
    });
});
