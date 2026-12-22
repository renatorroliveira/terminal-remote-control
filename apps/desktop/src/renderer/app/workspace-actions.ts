import type { IntlShape, MessageDescriptor } from 'react-intl';
import { SCREEN_READER_MODES } from '../../shared/accessibility';
import type { KnownHost } from '../../shared/hosts';
import { displayChord } from '../../shared/keymap';
import { stripControlCharacters } from '../../shared/text';
import { hostActionMessages } from '../sessions/host-messages';
import { connectionActionMessage, hostSessionsMessages } from '../sessions/messages';
import { paletteSessionMessages, sessionActionMessages } from '../sessions/session-messages';
import type { WorkspaceController } from '../sessions/workspace-controller';
import { type HostEntry, hostGroups, isConnected, type SessionItem } from '../sessions/workspace-model';
import type { Shell } from './shell';
import { paletteMessages, screenReaderModeMessages } from './shell-messages';

/** One thing the user can do, in a context menu or the command palette (A11Y-11.11). */
export interface WorkspaceAction {
    readonly id: string;
    readonly label: string;
    /** The shortcut that runs it, as text, when it has one. */
    readonly shortcut?: string;
    run(): void;
}

/**
 * A connected host's new sessions (US-7.3.2): one in its default shell, then one in each shell it offers when it offers
 * a choice. `onCreated` runs once the session is there.
 */
export function newSessionActions(
    intl: IntlShape,
    workspace: WorkspaceController,
    host: HostEntry,
    onCreated: () => void = () => undefined,
): readonly WorkspaceAction[] {
    if (!isConnected(host)) {
        return [];
    }
    const profiles = workspace.store.getState().profiles.get(host.id) ?? [];
    const create = (profileId?: string) => () =>
        void workspace.newSession(host.id, profileId === undefined ? undefined : { profileId }).then(onCreated);
    return [
        {
            id: `${host.id}:new-session`,
            label: intl.formatMessage(hostSessionsMessages.newSession, { host: host.destination }),
            run: create(),
        },
        ...(profiles.length < 2 ? [] : profiles).map((profile) => ({
            id: `${host.id}:new-session:${profile.id}`,
            label: intl.formatMessage(hostSessionsMessages.newSessionWith, {
                host: host.destination,
                shell: stripControlCharacters(profile.name),
            }),
            run: create(profile.id),
        })),
    ];
}

/**
 * A host's actions: new sessions while it is connected; connect, disconnect or cancel; and, with the shell, test
 * the connection, show its and its daemon's details, move the install location and forget the host (US-1.1.5,
 * US-1.4.3, US-3.3.1, A11Y-11.9).
 */
export function hostActions(
    intl: IntlShape,
    workspace: WorkspaceController,
    host: HostEntry,
    shell?: Shell,
): readonly WorkspaceAction[] {
    const action = workspace.connectionAction(host);
    const named = (id: string, message: MessageDescriptor, run: () => void): WorkspaceAction => ({
        id: `${host.id}:${id}`,
        label: intl.formatMessage(message, { host: host.destination }),
        run,
    });
    const create = newSessionActions(intl, workspace, host);
    const connection =
        action === 'review-key'
            ? []
            : [
                  named(action, connectionActionMessage(action, host.state.status), () =>
                      workspace.toggleConnection(host.id),
                  ),
              ];
    const stopRetrying =
        action === 'retry'
            ? [named('stop-retrying', hostActionMessages.stopRetrying, () => workspace.stopRetrying(host.id))]
            : [];
    const managed =
        shell === undefined
            ? []
            : [
                  ...(action === 'connect'
                      ? [named('test', hostActionMessages.test, () => void shell.testConnection(host.id))]
                      : []),
                  named('details', hostActionMessages.details, () =>
                      shell.setHostDialog({ kind: 'details', hostId: host.id }),
                  ),
                  ...hostSettings(host).map((kind) =>
                      named(kind, hostActionMessages[kind === 'forget' ? 'forget' : 'installRoot'], () =>
                          shell.setHostDialog({ kind, hostId: host.id }),
                      ),
                  ),
              ];
    return [...create, ...connection, ...stopRetrying, ...managed];
}

/**
 * The host settings the user may change: its install location and whether the app knows it (US-1.4.3, A11Y-11.9).
 * This computer has neither, as it always installs in the TRC home and stays first in the sidebar (US-4.2.1, P-56).
 */
export function hostSettings(host: KnownHost): readonly ('install-root' | 'forget')[] {
    return host.local === true ? [] : ['install-root', 'forget'];
}

/** Where a session sits among its host's sessions. */
export interface SessionPosition {
    readonly index: number;
    readonly count: number;
}

/**
 * A session's actions in its context menu (US-1.10): open, and with the shell rename, its settings on a daemon that
 * saves sessions (US-3.2), stop while it runs, restart, duplicate, move up or down, and close after a confirmation.
 */
export function sessionActions(
    intl: IntlShape,
    workspace: WorkspaceController,
    item: SessionItem,
    context: SessionContext = {},
): readonly WorkspaceAction[] {
    const open = {
        id: `${item.key}:open`,
        label: intl.formatMessage(sessionActionMessages.open),
        run: () => workspace.open(item.key),
    };
    const { shell } = context;
    if (shell === undefined) {
        return [open];
    }
    const labelled: Labelled = (id, run) => ({
        id: `${item.key}:${id}`,
        label: intl.formatMessage(sessionActionMessages[id]),
        run,
    });
    const position = context.position ?? { index: 0, count: 1 };
    return [open, ...managedSessionActions({ workspace, item, shell, position, labelled })];
}

/** What a session's actions depend on beyond the session: the shell, and its place in its host's list. */
export interface SessionContext {
    readonly shell?: Shell | undefined;
    readonly position?: SessionPosition;
}

/**
 * Everything the command palette offers (A11Y-11.11): the shell's commands with their shortcuts, the open
 * session's actions, every host's actions, and opening each session.
 */
export function paletteActions(
    intl: IntlShape,
    shell: Shell,
    workspace: WorkspaceController,
): readonly WorkspaceAction[] {
    const commands = shell.commands.list().map((command) => {
        const chord = shell.keymap.chordFor(command.id);
        return {
            id: command.id,
            label: command.label,
            ...(chord === undefined ? {} : { shortcut: displayChord(chord, shell.keymap.platform) }),
            run: () => command.run(),
        };
    });
    const groups = hostGroups(workspace.store.getState());
    const hosts = workspace.store.getState().hosts.flatMap((host) => hostActions(intl, workspace, host, shell));
    const sessions = groups.flatMap((group) =>
        group.sessions.map((item) => ({
            id: `${item.key}:open`,
            label: intl.formatMessage(paletteMessages.openSession, {
                session: item.label,
                host: group.host.destination,
            }),
            run: () => workspace.open(item.key),
        })),
    );
    return [
        ...commands,
        ...screenReaderActions(intl, shell),
        ...openSessionActions(intl, shell, workspace),
        ...hosts,
        ...sessions,
    ];
}

type Labelled = (id: Exclude<keyof typeof sessionActionMessages, 'open'>, run: () => void) => WorkspaceAction;

interface ManagedContext {
    readonly workspace: WorkspaceController;
    readonly item: SessionItem;
    readonly shell: Shell;
    readonly position: SessionPosition;
    readonly labelled: Labelled;
}

function managedSessionActions({
    workspace,
    item,
    shell,
    position,
    labelled,
}: ManagedContext): readonly WorkspaceAction[] {
    const running = item.session.state === 'running' || item.session.state === 'starting';
    const saving = item.session.options !== undefined;
    return [
        labelled('rename', () => shell.setSessionDialog({ kind: 'rename', key: item.key })),
        ...(saving ? [labelled('settings', () => shell.setSessionDialog({ kind: 'settings', key: item.key }))] : []),
        ...(running ? [labelled('stop', () => void workspace.stopSession(item.key))] : []),
        labelled('restart', () => void workspace.restartSession(item.key)),
        labelled('duplicate', () => void workspace.duplicateSession(item.key)),
        ...(position.index > 0
            ? [labelled('moveUp', () => void workspace.moveSession(item.key, position.index - 1))]
            : []),
        ...(position.index < position.count - 1
            ? [labelled('moveDown', () => void workspace.moveSession(item.key, position.index + 1))]
            : []),
        labelled('close', () => shell.setSessionDialog({ kind: 'close', key: item.key })),
    ];
}

function openSessionActions(intl: IntlShape, shell: Shell, workspace: WorkspaceController): readonly WorkspaceAction[] {
    const open = workspace.store.getState().open;
    for (const group of hostGroups(workspace.store.getState())) {
        const index = group.sessions.findIndex((item) => item.key === open);
        const item = group.sessions[index];
        if (item !== undefined) {
            const labelled: Labelled = (id, run) => ({
                id: `${item.key}:palette-${id}`,
                label: intl.formatMessage(paletteSessionMessages[id], { session: item.label }),
                run,
            });
            const position = { index, count: group.sessions.length };
            return managedSessionActions({ workspace, item, shell, position, labelled });
        }
    }
    return [];
}

function screenReaderActions(intl: IntlShape, shell: Shell): readonly WorkspaceAction[] {
    const current = shell.screenReaderMode;
    if (current === undefined) {
        return [];
    }
    return SCREEN_READER_MODES.filter((mode) => mode !== current).map((mode) => ({
        id: `screen-reader:${mode}`,
        label: intl.formatMessage(screenReaderModeMessages[mode]),
        run: () => void shell.setScreenReaderMode(mode),
    }));
}
