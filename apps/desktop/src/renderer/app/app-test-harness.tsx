import type { SessionInfo } from '@trc/protocol';
import { createIntl } from 'react-intl';
import { expect } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { ConnectionState } from '../../shared/connection';
import type { GuideSection } from '../../shared/guide';
import { resolveKeymap } from '../../shared/keymap';
import { DEFAULT_SETTINGS, type Settings } from '../../shared/settings';
import { messagesFor } from '../i18n/locale';
import { WorkspaceController } from '../sessions/workspace-controller';
import {
    bashSession,
    FakeKnownHostStore,
    FakeTerminalHost,
    FakeWorkspaceClient,
} from '../sessions/workspace-test-doubles';
import { themeStyleSheet } from '../ui/themes';
import { App } from './App';
import { AppProviders } from './AppProviders';
import { NotificationCenter } from './notifications';
import { SettingsStore } from './settings/settings-store';
import { Shell } from './shell';
import type { WindowFrame } from './TitleStrip';

/** A connected host's state. */
export const CONNECTED = { status: 'connected', daemon: { version: '0.1.0', sha256: 'ab', proto: 1 } } as const;

/** A connection to a daemon that saves scrollback and restores sessions (protocol 3, US-3.2). */
export const CONNECTED_SAVING = { status: 'connected', daemon: { version: '0.4.0', sha256: 'ab', proto: 3 } } as const;

/** Loads the Midnight tokens, as the app does; returns their removal. */
export function installTokens(): () => void {
    const tokens = document.createElement('style');
    tokens.textContent = themeStyleSheet();
    document.head.append(tokens);
    document.documentElement.dataset['theme'] = 'midnight';
    return () => {
        tokens.remove();
        delete document.documentElement.dataset['theme'];
    };
}

/** A `config.json` stand-in that records each settings change. */
export class RecordingSettingsSource {
    stored: Settings = DEFAULT_SETTINGS;
    readonly changes: Partial<Settings>[] = [];

    /** The kept settings. */
    get(): Promise<Settings> {
        return Promise.resolve(this.stored);
    }

    /** Keeps a change. */
    set(change: Partial<Settings>): Promise<void> {
        this.changes.push(change);
        this.stored = { ...this.stored, ...change };
        return Promise.resolve();
    }
}

/** What a test's window has besides the app, and how its `config.json` answers. */
export interface RenderAppOptions {
    /** The frame the app draws itself on Linux. */
    readonly frame?: WindowFrame;
    /** Keeps the sidebar's width, or refuses it, as on a read-only disk; it is kept unless this says otherwise. */
    readonly keepWidth?: () => Promise<void>;
}

/** Renders the whole app over test doubles, with a shell recording what it saves and speaks. */
export function renderApp(
    savedWidth = 400,
    sessions: readonly SessionInfo[] = [bashSession('a')],
    options: RenderAppOptions = {},
) {
    const client = new FakeWorkspaceClient(sessions);
    const terminals = new FakeTerminalHost([bashSession('b')]);
    const workspace = new WorkspaceController(client, terminals, new FakeKnownHostStore());
    const saved: (number | boolean)[] = [];
    const spoken: string[] = [];
    const guides: (GuideSection | undefined)[] = [];
    const settingsSource = new RecordingSettingsSource();
    const settings = new SettingsStore(settingsSource);
    const quits: string[] = [];
    const shell = new Shell({
        workspace,
        terminals,
        sidebar: {
            width: () => Promise.resolve(savedWidth),
            setWidth: (width: number) => {
                saved.push(width);
                return options.keepWidth?.() ?? Promise.resolve();
            },
            collapsed: () => Promise.resolve(false),
            setCollapsed: (collapsed: boolean) => {
                saved.push(collapsed);
                return Promise.resolve();
            },
        },
        announcer: { announce: (text: string) => spoken.push(text) },
        notifications: new NotificationCenter(() => 0),
        keymap: resolveKeymap({}),
        intl: createIntl({ locale: 'en', messages: messagesFor('en') }),
        document,
        isNarrow: () => window.innerWidth <= 800,
        guide: { open: (section) => guides.push(section) },
        settings,
        quitControls: {
            quit: async () => void quits.push('quit'),
            quitNoticeOpened: async () => void quits.push('notice'),
        },
    });
    return {
        client,
        terminals,
        workspace,
        shell,
        saved,
        spoken,
        guides,
        settings,
        settingsSource,
        quits,
        rendered: render(
            <AppProviders locale="en">
                <App workspace={workspace} terminals={terminals} shell={shell} frame={options.frame} />
            </AppProviders>,
        ),
    };
}

/** Adds devbox-1 from the sidebar and reports it connected. */
export async function connectedHost(
    screen: AppScreen,
    client: FakeWorkspaceClient,
    state: ConnectionState = CONNECTED,
) {
    await screen.getByRole('combobox', { name: 'New host' }).fill('devbox-1');
    await userEvent.keyboard('{Enter}');
    client.push('host-0', state);
    await expect.element(screen.getByRole('button', { name: 'New session on devbox-1' })).toBeVisible();
}

/** What {@link renderApp} renders. */
export type AppScreen = Awaited<ReturnType<typeof renderApp>['rendered']>;
