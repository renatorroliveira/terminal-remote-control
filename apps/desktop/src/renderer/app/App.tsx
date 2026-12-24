import { type CSSProperties, useCallback, useEffect } from 'react';
import { Button } from 'react-aria-components';
import { FormattedMessage, useIntl } from 'react-intl';
import { useStore } from 'zustand';
import { APP_IDENTITY } from '../../shared/app-identity';
import { shellMessages } from '../i18n/messages';
import { ConnectionFailureDialog } from '../sessions/ConnectionFailureDialog';
import { DaemonDialogs } from '../sessions/DaemonDialogs';
import { EndedBanner } from '../sessions/EndedBanner';
import { ADD_HOST_ATTRIBUTE, HostDialogs } from '../sessions/HostDialogs';
import { LogoutWarningDialog } from '../sessions/LogoutWarningDialog';
import { sidebarMessages } from '../sessions/messages';
import { SessionDialogs } from '../sessions/SessionDialogs';
import { SESSION_TREE_ATTRIBUTE } from '../sessions/SessionTree';
import { Sidebar } from '../sessions/Sidebar';
import type { WorkspaceController } from '../sessions/workspace-controller';
import { BUTTON } from '../ui/buttons';
import styles from './App.module.css';
import { CommandPalette } from './CommandPalette';
import { FindBar } from './FindBar';
import { AccessibilityHelp } from './help/AccessibilityHelp';
import { LinkDialogs } from './LinkDialogs';
import { NotificationsDialog } from './NotificationsDialog';
import { PasteDialog } from './PasteDialog';
import { QuickSwitcher } from './QuickSwitcher';
import { QuitDialogs } from './QuitDialogs';
import { REGION_ATTRIBUTE } from './regions';
import { SidebarSplitter } from './SidebarSplitter';
import { StatusBar } from './StatusBar';
import { SettingsView } from './settings/SettingsView';
import type { Shell } from './shell';
import { ShellContext } from './shell-context';
import { TitleStrip, type WindowFrame } from './TitleStrip';
import { useWindowTitle } from './use-window-title';

/** Where the terminal area hands its element. */
export interface TerminalArea {
    attach(area: HTMLElement | null): void;
}

/** What the shell shows. */
export interface AppProps {
    readonly workspace: WorkspaceController;
    readonly terminals: TerminalArea;
    readonly shell: Shell;
    /** The window's frame where the app draws the title strip itself, on Linux (S10); the OS draws it elsewhere. */
    readonly frame?: WindowFrame | undefined;
}

const SIDEBAR_ID = 'trc-sidebar';

/**
 * The application shell (US-1.6.1): three regions, the sidebar, the terminal area and the status bar, that the
 * region shortcuts move between (A11Y-05.2). A splitter on the sidebar's edge, or a setting, sets its width from 300 to
 * 800 px, and Enter on the splitter or the sidebar command hides it (US-1.6.3). In a narrow window the sidebar becomes
 * a panel the Sessions and hosts button shows and hides (A11Y-07.5). The command palette and the notification list open
 * over it.
 */
export function App({ workspace, terminals, shell, frame }: AppProps) {
    useEffect(() => shell.start(), [shell]);
    useFocusRescue(workspace, shell);
    const title = useWindowTitle(workspace);
    return (
        <ShellContext.Provider value={shell}>
            <div className={styles['shell'] ?? ''}>
                <h1 className={styles['title'] ?? ''}>{APP_IDENTITY.productName}</h1>
                {frame !== undefined && <TitleStrip frame={frame} title={title} />}
                <WorkspaceArea workspace={workspace} terminals={terminals} shell={shell} />
                <StatusBar workspace={workspace} shell={shell} />
                <ConnectionFailureDialog workspace={workspace} />
                <HostDialogs workspace={workspace} shell={shell} />
                <DaemonDialogs workspace={workspace} shell={shell} />
                <SessionDialogs workspace={workspace} shell={shell} />
                <CommandPalette shell={shell} workspace={workspace} />
                <QuickSwitcher shell={shell} workspace={workspace} />
                <NotificationsDialog shell={shell} />
                <LinkDialogs shell={shell} />
                <PasteDialog shell={shell} />
                <QuitDialogs quit={shell.quit} />
                <LogoutWarningDialog workspace={workspace} warning={shell.logoutWarning} />
                <AccessibilityHelp shell={shell} />
            </div>
        </ShellContext.Provider>
    );
}

function WorkspaceArea({ workspace, terminals, shell }: AppProps) {
    const panelOpen = useStore(shell.state, (state) => state.panelOpen);
    const settingsOpen = useStore(shell.state, (state) => state.settingsOpen);
    const sidebarCollapsed = useStore(shell.state, (state) => state.sidebarCollapsed);
    const width = useStore(shell.state, (state) => state.sidebarWidth);
    return (
        <div
            className={styles['workspace'] ?? ''}
            data-panel={panelOpen ? 'open' : 'closed'}
            data-sidebar={sidebarCollapsed ? 'hidden' : 'shown'}
            style={{ '--trc-sidebar-width': sidebarCollapsed ? '0px' : `${width}px` } as CSSProperties}
        >
            <Sidebar
                id={SIDEBAR_ID}
                className={styles['sidebar'] ?? ''}
                workspace={workspace}
                onOpened={() => shell.setPanelOpen(false)}
                settingsShown={settingsOpen}
                onSettings={() => {
                    shell.setPanelOpen(false);
                    void shell.openSettings();
                }}
            />
            <SidebarSplitter
                width={width}
                controls={SIDEBAR_ID}
                collapsed={sidebarCollapsed}
                onToggleCollapsed={() => shell.toggleSidebar()}
                onResize={(shown) => shell.resizeSidebar(shown)}
                onResized={(settled) => void shell.setSidebarWidth(settled)}
            />
            <TerminalRegion workspace={workspace} terminals={terminals} shell={shell} />
        </div>
    );
}

/**
 * The center region: the open session's terminal, or the settings in its place (US-1.6.7). While the settings show,
 * the terminal keeps its size, so its program is never resized, and is inert, so neither focus nor AT reaches it.
 */
function TerminalRegion({ workspace, terminals, shell }: AppProps) {
    const intl = useIntl();
    const panelOpen = useStore(shell.state, (state) => state.panelOpen);
    const settingsOpen = useStore(shell.state, (state) => state.settingsOpen);
    const open = useStore(workspace.store, (state) => state.open);
    const attach = useCallback((element: HTMLDivElement | null) => terminals.attach(element), [terminals]);
    const settings = shell.settings;
    return (
        <main
            {...{ [REGION_ATTRIBUTE]: 'terminal' }}
            aria-label={APP_IDENTITY.productName}
            className={styles['content'] ?? ''}
        >
            <Button
                className={`${BUTTON} ${styles['toggle'] ?? ''}`}
                aria-controls={SIDEBAR_ID}
                aria-expanded={panelOpen}
                onPress={() => shell.setPanelOpen(!panelOpen)}
            >
                {intl.formatMessage(sidebarMessages.toggle)}
            </Button>
            <div
                data-terminal-area=""
                className={styles['area'] ?? ''}
                data-covered={settingsOpen ? 'true' : undefined}
                inert={settingsOpen}
            >
                <FindBar shell={shell} />
                <EndedBanner workspace={workspace} shell={shell} />
                <div ref={attach} className={styles['terminals'] ?? ''} />
                {open === undefined && (
                    <p className={styles['empty'] ?? ''}>
                        <FormattedMessage {...shellMessages.noSession} />
                    </p>
                )}
            </div>
            {settingsOpen && settings !== undefined && (
                <SettingsView shell={shell} settings={settings} workspace={workspace} />
            )}
        </main>
    );
}

/**
 * Gives focus a place when what had it is gone (A11Y-06.1): the open session, or the session a dialog was about, whose
 * row or terminal the dialog would give focus back to. A closed dialog does that in the next frame, so this looks after it.
 */
function useFocusRescue(workspace: WorkspaceController, shell: Shell): void {
    const open = useStore(workspace.store, (state) => state.open);
    const dialog = useStore(shell.state, (state) => state.sessionDialog);
    useEffect(() => {
        if (open === undefined) {
            rescueFocus(shell);
        }
    }, [open, shell]);
    useEffect(
        () => () => {
            if (dialog !== undefined) {
                requestAnimationFrame(() => rescueFocus(shell));
            }
        },
        [dialog, shell],
    );
}

/** Moves focus from nowhere to the session list, else to the Add host field, or, with the sidebar hidden, the next region. */
function rescueFocus(shell: Shell): void {
    if (document.activeElement !== document.body) {
        return;
    }
    const inSidebar = [`[${SESSION_TREE_ATTRIBUTE}] [tabindex="0"]`, `[${ADD_HOST_ATTRIBUTE}]`]
        .map((selector) => document.querySelector<HTMLElement>(selector))
        .find((element) => element?.checkVisibility() === true);
    if (inSidebar === undefined || inSidebar === null) {
        shell.run('region.next');
    } else {
        inSidebar.focus();
    }
}
