import { useEffect } from 'react';
import { useStore } from 'zustand';
import { windowTitle } from '../../shared/window-title';
import type { WorkspaceController } from '../sessions/workspace-controller';
import { hostGroups, type Workspace } from '../sessions/workspace-model';

/**
 * Keeps the window's title on the open session and its host (A11Y-01.5, WCAG 2.4.2), as the session is renamed, takes a
 * program's title or closes: the OS shows it in its window lists, and a screen reader says it on "read title". Returns
 * the title, for the strip the app draws itself on Linux.
 */
export function useWindowTitle(workspace: WorkspaceController): string {
    const title = useStore(workspace.store, titleOf);
    useEffect(() => {
        document.title = title;
    }, [title]);
    return title;
}

function titleOf(workspace: Workspace): string {
    for (const { host, sessions } of hostGroups(workspace)) {
        const open = sessions.find((item) => item.key === workspace.open);
        if (open !== undefined) {
            return windowTitle({ session: open.label, host: host.destination });
        }
    }
    return windowTitle(undefined);
}
