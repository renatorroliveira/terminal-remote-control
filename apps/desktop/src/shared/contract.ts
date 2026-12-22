import type { AccessibilityState, ScreenReaderMode } from './accessibility';
import type { DisplaySettings } from './display';
import type { GuideSection } from './guide';
import type { DefaultShell, KnownHost } from './hosts';
import type { CommandId } from './keymap';
import type { LinkCheck } from './links';
import type { SessionCache } from './session-cache';
import type { Settings } from './settings';
import type { WindowControlColors } from './window-controls';

/** Requests the renderer makes of the main process with `ipcRenderer.invoke`: arguments and result per channel. */
export interface InvokeContract {
    readonly 'display:get': { readonly args: readonly []; readonly result: DisplaySettings };
    readonly 'accessibility:get': { readonly args: readonly []; readonly result: AccessibilityState };
    readonly 'accessibility:set-mode': { readonly args: readonly [mode: ScreenReaderMode]; readonly result: undefined };
    readonly 'hosts:list': { readonly args: readonly []; readonly result: readonly KnownHost[] };
    readonly 'hosts:add': { readonly args: readonly [address: string]; readonly result: KnownHost };
    readonly 'hosts:suggestions': { readonly args: readonly []; readonly result: readonly string[] };
    readonly 'hosts:remove': { readonly args: readonly [id: string]; readonly result: undefined };
    readonly 'hosts:set-install-root': {
        readonly args: readonly [id: string, installRoot: string];
        readonly result: KnownHost;
    };
    readonly 'links:check': { readonly args: readonly [target: string]; readonly result: LinkCheck | undefined };
    readonly 'links:open': {
        readonly args: readonly [target: string, trustOrigin: boolean];
        readonly result: undefined;
    };
    readonly 'menus:terminal': { readonly args: readonly [canCopy: boolean]; readonly result: undefined };
    readonly 'menus:application': {
        readonly args: readonly [x: number, y: number, byKeyboard: boolean];
        readonly result: undefined;
    };
    readonly 'window:color-controls': {
        readonly args: readonly [colors: WindowControlColors];
        readonly result: undefined;
    };
    readonly 'menus:ignore-shortcuts': { readonly args: readonly [ignore: boolean]; readonly result: undefined };
    readonly 'clipboard:write': { readonly args: readonly [hostId: string, text: string]; readonly result: boolean };
    readonly 'clipboard:copy': { readonly args: readonly [text: string]; readonly result: boolean };
    readonly 'clipboard:select': { readonly args: readonly [text: string]; readonly result: boolean };
    readonly 'notifications:post': { readonly args: readonly [notice: SessionNotice]; readonly result: boolean };
    readonly 'sidebar:get-width': { readonly args: readonly []; readonly result: number };
    readonly 'sidebar:set-width': { readonly args: readonly [width: number]; readonly result: undefined };
    readonly 'sidebar:get-collapsed': { readonly args: readonly []; readonly result: boolean };
    readonly 'sidebar:set-collapsed': { readonly args: readonly [collapsed: boolean]; readonly result: undefined };
    readonly 'settings:get': { readonly args: readonly []; readonly result: Settings };
    readonly 'settings:set': { readonly args: readonly [change: Partial<Settings>]; readonly result: undefined };
    readonly 'hosts:set-clipboard-writes': {
        readonly args: readonly [id: string, allowed: boolean];
        readonly result: KnownHost;
    };
    readonly 'hosts:set-daemon-removed': {
        readonly args: readonly [id: string, removed: boolean];
        readonly result: KnownHost;
    };
    readonly 'hosts:set-shell-integration': {
        readonly args: readonly [id: string, on: boolean];
        readonly result: KnownHost;
    };
    readonly 'hosts:set-default-shell': {
        readonly args: readonly [id: string, shell: DefaultShell | undefined];
        readonly result: KnownHost;
    };
    readonly 'help:open-guide': {
        readonly args: readonly [section: GuideSection | undefined];
        readonly result: undefined;
    };
    readonly 'app:quit': { readonly args: readonly []; readonly result: undefined };
    readonly 'app:quit-notice-opened': { readonly args: readonly []; readonly result: undefined };
    readonly 'sessions:load': { readonly args: readonly []; readonly result: SessionCache };
    readonly 'sessions:save': { readonly args: readonly [cache: SessionCache]; readonly result: undefined };
}

/** One invoke channel. */
export type InvokeChannel = keyof InvokeContract;

/** The event the main process sends when the OS display settings change. */
export const DISPLAY_CHANGED_CHANNEL = 'display:changed';

/** The event the main process sends when assistive technology starts or stops using the app, or screen-reader mode changes. */
export const ACCESSIBILITY_CHANGED_CHANNEL = 'accessibility:changed';

/** The event the main process sends when the user quits before the first-quit notice was shown (US-2.1.5). */
export const QUIT_REQUESTED_CHANNEL = 'app:quit-requested';

/** The event the main process sends for a menu command the renderer carries out. */
export const APP_COMMAND_CHANNEL = 'app:command';

/** The event the main process sends when the user chooses an OS notification, with its session's key (US-5.3.1). */
export const NOTIFICATION_CHOSEN_CHANNEL = 'notifications:chosen';

/** The longest title an OS notification may have. */
export const MAX_NOTICE_TITLE = 256;
/** The longest body an OS notification may have. */
export const MAX_NOTICE_BODY = 1_024;

/** An OS notification of a background session's event: its session and host, the event, and the session's key. */
export interface SessionNotice {
    readonly title: string;
    readonly body: string;
    readonly key: string;
}

/** Commands the menus send to the renderer, which runs every command (docs/design/keymap.md). */
export type AppCommand = CommandId;

/** The API the preload exposes to the renderer as `window.trc`. */
export interface TrcBridge {
    readonly platform: string;
    readonly display: {
        /** The current OS display settings. */
        get(): Promise<DisplaySettings>;
        /** Calls `listener` whenever they change; returns a function that stops listening. */
        onChanged(listener: (settings: DisplaySettings) => void): () => void;
    };
    readonly accessibility: {
        /** Whether assistive technology such as VoiceOver is using the app, and the screen-reader mode. */
        get(): Promise<AccessibilityState>;
        /** Sets and keeps the screen-reader mode (A11Y-10.2). */
        setMode(mode: ScreenReaderMode): Promise<void>;
        /** Calls `listener` whenever either changes; returns a function that stops listening. */
        onChanged(listener: (state: AccessibilityState) => void): () => void;
    };
    readonly hosts: {
        /** The hosts the user added, in order. */
        list(): Promise<readonly KnownHost[]>;
        /** Adds a host from what the user typed; rejects an address ssh could not use. */
        add(address: string): Promise<KnownHost>;
        /** Addresses to offer: recent ones, then the SSH configuration's `Host` names (US-1.1.1). */
        suggestions(): Promise<readonly string[]>;
        /** Forgets a host (A11Y-11.9). */
        remove(id: string): Promise<void>;
        /** Moves a host's install location (US-1.4.3). */
        setInstallRoot(id: string, installRoot: string): Promise<KnownHost>;
        /** Lets a host's programs write the clipboard with OSC 52, or stops them (SEC-06.1). */
        setClipboardWrites(id: string, allowed: boolean): Promise<KnownHost>;
        /** Marks a host whose daemon the user removed, or clears the mark (US-3.3.3, P-45). */
        setDaemonRemoved(id: string, removed: boolean): Promise<KnownHost>;
        /** Starts a host's new shells with TRC's shell integration, or without it (US-5.1.3). */
        setShellIntegration(id: string, on: boolean): Promise<KnownHost>;
        /** Sets the shell a host's new sessions start in; none gives its login shell back (US-7.3.3). */
        setDefaultShell(id: string, shell: DefaultShell | undefined): Promise<KnownHost>;
    };
    readonly app: {
        /** Quits now: no session runs, or the user chose to quit (US-2.1). */
        quit(): Promise<void>;
        /** The first-quit notice is open; it is never shown again (US-2.1.5). */
        quitNoticeOpened(): Promise<void>;
        /** Calls `listener` when the user quits before the notice was shown; returns a function that stops listening. */
        onQuitRequested(listener: () => void): () => void;
    };
    readonly sessions: {
        /** Each host's sessions as the app last listed them (US-2.3.2, P-30). */
        load(): Promise<SessionCache>;
        /** Keeps each host's sessions as listed now in `sessions.json`. */
        save(cache: SessionCache): Promise<void>;
    };
    readonly links: {
        /** The link as it would open, its origin, and whether a trusted prefix lets it open without asking. */
        check(target: string): Promise<LinkCheck | undefined>;
        /** Opens a link the user confirmed or trusts, first trusting its origin when asked (US-1.12.4). */
        open(target: string, trustOrigin: boolean): Promise<void>;
    };
    readonly clipboard: {
        /**
         * Puts text a program on `hostId` wrote with OSC 52 on the clipboard when the host allows it, which the main
         * process checks too; true when it wrote the clipboard (SEC-06.1).
         */
        write(hostId: string, text: string): Promise<boolean>;
        /** Puts text the user asked to copy, such as a command's output, on the clipboard (US-5.2.1). */
        copy(text: string): Promise<boolean>;
        /** Puts text the user selected in the PRIMARY selection of a Linux desktop; false elsewhere (P-130). */
        select(text: string): Promise<boolean>;
    };
    readonly menus: {
        /** Shows every menu as one, at a point of the page, on Linux, whose windows have no menu bar (S10). */
        application(at: { readonly x: number; readonly y: number }, byKeyboard: boolean): Promise<void>;
        /** Gives the window buttons on Linux the theme's colors. */
        colorWindowControls(colors: WindowControlColors): Promise<void>;
        /** Shows the terminal's context menu: Copy when `canCopy`, Paste, List Links and Look Up (A11Y-11.11). */
        terminal(canCopy: boolean): Promise<void>;
        /** Lets the page receive the menus' shortcuts instead, while it records a new shortcut (A11Y-05.7). */
        ignoreShortcuts(ignore: boolean): Promise<void>;
    };
    readonly sidebar: {
        /** The sidebar width the user last chose, in CSS pixels. */
        width(): Promise<number>;
        /** Keeps a new sidebar width in `config.json`. */
        setWidth(width: number): Promise<void>;
        /** Whether the user hid the sidebar (US-1.6.3). */
        collapsed(): Promise<boolean>;
        /** Keeps whether the sidebar is hidden in `config.json`. */
        setCollapsed(collapsed: boolean): Promise<void>;
    };
    readonly settings: {
        /** The settings page's settings (A11Y-10.3). */
        get(): Promise<Settings>;
        /** Changes some settings and keeps them in `config.json`. */
        set(change: Partial<Settings>): Promise<void>;
    };
    readonly help: {
        /** Opens the user guide in its own window, at a section when given (A11Y-10.4). */
        openGuide(section?: GuideSection): Promise<void>;
    };
    readonly commands: {
        /** Calls `listener` with each menu command; returns a function that stops listening. */
        onCommand(listener: (command: AppCommand) => void): () => void;
    };
    readonly osNotifications: {
        /** Posts an OS notification of a background event; false when the OS takes none (US-5.3.1, P-76). */
        post(notice: SessionNotice): Promise<boolean>;
        /** Calls `listener` with the session key of each notification the user chooses; returns the stop. */
        onChosen(listener: (key: string) => void): () => void;
    };
}
