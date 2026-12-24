import type { IntlShape } from 'react-intl';
import type { StoreApi } from 'zustand/vanilla';
import { sessionDialogClosedMessage } from '../sessions/session-messages';
import {
    type HostEntry,
    hostGroups,
    type SessionItem,
    type SessionKey,
    type Workspace,
} from '../sessions/workspace-model';
import type { Announcer } from './announcer';
import type { NotificationCenter } from './notifications';
import type { ShellState } from './shell';

/** What watching the session dialog needs from the shell. */
export interface SessionDialogWatchOptions {
    readonly workspace: StoreApi<Workspace>;
    readonly shell: StoreApi<ShellState>;
    readonly intl: IntlShape;
    readonly announcer: Pick<Announcer, 'announce'>;
    readonly notifications: Pick<NotificationCenter, 'add'>;
}

/**
 * Closes the dialog about a session as soon as the session leaves the list, whatever took it: it ended, another client
 * closed it, or its host disconnected. The reason is announced and listed in Notifications, as the dialog vanishes
 * without the user having answered it (A11Y-05.8, A11Y-12.2). Returns the function that stops watching.
 */
export function watchSessionDialog(options: SessionDialogWatchOptions): () => void {
    const { workspace, shell, intl, announcer, notifications } = options;
    return workspace.subscribe((state, before) => {
        const dialog = shell.getState().sessionDialog;
        if (dialog === undefined || dialog.kind === 'new' || find(state, dialog.key) !== undefined) {
            return;
        }
        shell.setState({ sessionDialog: undefined });
        const gone = find(before, dialog.key);
        if (gone !== undefined) {
            const values = { session: gone.item.label, host: gone.host.destination, why: reason(state, gone) };
            const text = intl.formatMessage(sessionDialogClosedMessage, values);
            announcer.announce(text);
            notifications.add({ text, level: 'info' });
        }
    });
}

interface ListedSession {
    readonly host: HostEntry;
    readonly item: SessionItem;
}

function find(workspace: Workspace, key: SessionKey): ListedSession | undefined {
    for (const { host, sessions } of hostGroups(workspace)) {
        const item = sessions.find((entry) => entry.key === key);
        if (item !== undefined) {
            return { host, item };
        }
    }
    return undefined;
}

/** Why a session left the list: its host's whole list went, its process had ended, or something closed it. */
function reason(after: Workspace, { host, item }: ListedSession): 'disconnected' | 'ended' | 'closed' {
    if (!after.sessions.has(host.id)) {
        return 'disconnected';
    }
    const { state } = item.session;
    return state === 'running' || state === 'starting' ? 'closed' : 'ended';
}
