import type { SessionInfo } from '@trc/protocol';
import { createIntl } from 'react-intl';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { messagesFor } from '../i18n/locale';
import {
    EMPTY_WORKSPACE,
    hostAdded,
    restoresSeen,
    sessionChanged,
    sessionKey,
    sessionOpened,
    sessionsListed,
    type Workspace,
} from '../sessions/workspace-model';
import { bashSession } from '../sessions/workspace-test-doubles';
import type { NewNotification } from './notifications';
import { RESTORE_SETTLE_MS, reportPersistenceFailures, reportRefusedFolders, reportRestores } from './session-reporter';

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTime(RESTORE_SETTLE_MS);

const HOST = 'host-0';

function harness() {
    const store = createStore<Workspace>(() =>
        hostAdded(EMPTY_WORKSPACE, { id: HOST, address: { destination: 'devbox-1' }, installRoot: '~/.trc' }),
    );
    const said: { text: string; politeness: string | undefined }[] = [];
    const listed: NewNotification[] = [];
    const options = {
        store,
        intl: createIntl({ locale: 'en', messages: messagesFor('en') }),
        announcer: {
            announce: (text: string, extra?: { readonly politeness?: 'polite' | 'assertive' }) =>
                said.push({ text, politeness: extra?.politeness }),
        },
        notifications: { add: (notification: NewNotification) => listed.push(notification) },
        playCue: () => undefined,
    };
    const list = (sessions: readonly SessionInfo[]) =>
        store.setState((workspace) => sessionsListed(workspace, HOST, sessions));
    return { store, said, listed, options, list };
}

const restored = (id: string, at: number, afterHostRestart: boolean): SessionInfo => ({
    ...bashSession(id),
    restored: { at, afterHostRestart },
});

const inHome = (id: string, startedAt: number, extra: Partial<SessionInfo> = {}): SessionInfo => ({
    ...bashSession(id),
    startedAt,
    refusedFolder: '/srv/gone',
    ...extra,
});

describe('reportRefusedFolders: a shell that started in the home folder instead (US-1.7.2, US-3.1.7)', () => {
    const TEXT = 'bash: the shell can’t start in /srv/gone, so it started in your home folder.';

    function reporting() {
        const { store, said, listed, options, list } = harness();
        onTestFinished(reportRefusedFolders(options));
        const change = (session: SessionInfo) =>
            store.setState((workspace) => sessionChanged(workspace, HOST, { kind: 'updated', session }));
        const open = (id: string) => store.setState((workspace) => sessionOpened(workspace, sessionKey(HOST, id)));
        return { said, listed, list, change, open };
    }

    it('is said at once in the open session, and again only when it starts so again', () => {
        const { said, listed, list, change, open } = reporting();
        list([]);
        change(bashSession('a'));
        open('a');
        expect(said).toEqual([]);
        change(inHome('a', 7));
        change(inHome('a', 7, { title: 'vim' }));
        expect(said).toEqual([{ text: TEXT, politeness: 'assertive' }]);
        expect(listed).toEqual([{ text: TEXT, level: 'error' }]);
        change({ ...bashSession('a'), startedAt: 8 });
        change(inHome('a', 9));
        expect(said).toHaveLength(2);
    });

    it('names the folder without the characters that could disguise it, as a program may have reported it', () => {
        const { listed, list, change, open } = reporting();
        list([bashSession('a')]);
        open('a');
        change(inHome('a', 7, { refusedFolder: '/srv/\u202egone\u0007' }));
        expect(listed.map(({ text }) => text)).toEqual([TEXT]);
    });

    it('waits until the session is opened', () => {
        const { said, list, change, open } = reporting();
        list([bashSession('b')]);
        change(inHome('a', 7));
        open('b');
        expect(said).toEqual([]);
        open('a');
        open('b');
        open('a');
        expect(said).toHaveLength(1);
    });

    it('is no news for a session that ran so before the app connected, but for one restored since', () => {
        const { said, list, open } = reporting();
        list([inHome('old', 7), inHome('back', 8, { restored: { at: 8, afterHostRestart: true } })]);
        open('old');
        expect(said).toEqual([]);
        open('back');
        expect(said).toHaveLength(1);
    });

    it('is still news after a reconnect, when nobody has heard it yet', () => {
        const { said, list, change, open } = reporting();
        list([
            { ...bashSession('a'), startedAt: 5 },
            { ...bashSession('b'), startedAt: 5 },
        ]);
        change(inHome('a', 7));
        // The host lists its sessions again; another client restarted b meanwhile.
        list([inHome('a', 7), inHome('b', 8)]);
        open('a');
        open('b');
        expect(said).toHaveLength(2);
    });

    it('is not said of a shell that did not start, also when it had run before', () => {
        const { said, list, change, open } = reporting();
        list([bashSession('a')]);
        open('a');
        const { startedAt: _none, ...failed } = inHome('a', 7);
        change({ ...failed, state: 'failedToStart' });
        change(inHome('a', 7, { state: 'failedToStart' }));
        expect(said).toEqual([]);
    });
});

describe('reportRestores: one announcement per host and restore (US-3.1.6, P-42)', () => {
    it('says how many sessions came back and whether the host restarted, once, politely, and lists it', () => {
        const { said, listed, options, list } = harness();
        const stop = reportRestores(options);
        list([restored('a', 5, true), restored('b', 5, true), restored('c', 5, true), bashSession('d')]);
        settle();
        list([restored('a', 5, true), restored('b', 5, true), restored('c', 5, true), bashSession('d')]);
        settle();
        expect(said).toEqual([{ text: 'devbox-1 restarted: 3 sessions restored.', politeness: undefined }]);
        expect(listed).toEqual([{ text: 'devbox-1 restarted: 3 sessions restored.', level: 'info' }]);
        stop();
    });

    it('says a session came back without a host restart, and stays quiet for one already opened', () => {
        const { said, options, list, store } = harness();
        store.setState((workspace) => restoresSeen(workspace, new Map([[sessionKey(HOST, 'b'), 7]])));
        const stop = reportRestores(options);
        list([restored('a', 7, false), restored('b', 7, false)]);
        settle();
        expect(said.map((entry) => entry.text)).toEqual(['devbox-1: 1 session restored.']);
        list([restored('a', 9, false), restored('b', 7, false)]);
        settle();
        expect(said.map((entry) => entry.text)).toEqual([
            'devbox-1: 1 session restored.',
            'devbox-1: 1 session restored.',
        ]);
        stop();
    });
});

describe('reportRestores: the open session', () => {
    it('counts the session open when its restore arrives, and restores that arrive one by one, once', () => {
        const { said, options, list, store } = harness();
        list([bashSession('a'), { ...bashSession('b'), order: 1 }]);
        store.setState((workspace) => sessionOpened(workspace, sessionKey(HOST, 'b')));
        const stop = reportRestores(options);
        list([restored('a', 7, false), { ...bashSession('b'), order: 1 }]);
        list([restored('a', 7, false), { ...restored('b', 7, false), order: 1 }]);
        expect(said).toEqual([]);
        settle();
        expect(said.map((entry) => entry.text)).toEqual(['devbox-1: 2 sessions restored.']);
        stop();
    });
});

describe('reportPersistenceFailures: a session whose scrollback cannot be saved (US-3.1.2)', () => {
    it('announces and lists the failure once, and again only after it cleared and came back', () => {
        const { said, listed, options, list } = harness();
        const stop = reportPersistenceFailures(options);
        const failing = { ...bashSession('a'), customName: 'build', persistenceFailure: 'diskFull' } as const;
        list([failing]);
        list([{ ...failing, title: 'make' }]);
        const text = 'Scrollback of build on devbox-1 can’t be saved: the disk is full.';
        expect(said).toEqual([{ text, politeness: 'assertive' }]);
        expect(listed).toEqual([{ text, level: 'error' }]);
        list([{ ...bashSession('a'), customName: 'build' }]);
        list([failing]);
        expect(said).toHaveLength(2);
        stop();
    });
});
