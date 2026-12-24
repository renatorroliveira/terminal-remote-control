import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, clipboard, ipcMain, Menu, Notification, protocol, screen, session, shell } from 'electron';
import { type AppLogger, createAppLogger } from '../connection-host/logging/app-log';
import { APP_IDENTITY } from '../shared/app-identity';
import { APP_COMMAND_CHANNEL, NOTIFICATION_CHOSEN_CHANNEL, QUIT_REQUESTED_CHANNEL } from '../shared/contract';
import type { ThemePreference } from '../shared/display';
import { type Keymap, keymapPlatformOf, UNBOUND_KEYMAP } from '../shared/keymap';
import { keymapFor } from '../shared/settings';
import { windowsTrcd } from '../shared/windows-helper';
import { aboutPanelOptions } from './about-panel';
import { relayAccessibility } from './accessibility-relay';
import { joinAccessibilityBus, magnifierFeatures } from './accessibility-support';
import { AppConfigFile, settingsOf } from './app-config';
import { appIconPath } from './app-icon';
import { contentTypeFor, resolveAppRequest } from './app-protocol';
import { leaveAppImage } from './appimage-environment';
import { backgroundWindowOptions, showInBackground } from './background-window';
import { platformLineBreaks, writeHostClipboard } from './clipboard-writes';
import { startConnectionHost } from './connection-host';
import { refuseRemoteDebugging } from './debugging-guard';
import { DisplayRelay } from './display-relay';
import { inspectPath } from './file-links';
import { GuideWindow } from './guide-window';
import { suggestedAddresses } from './host-suggestions';
import { installRootFor } from './install-root';
import { type InvokeHandlers, registerHandlers } from './ipc';
import { KnownHosts } from './known-hosts';
import { tuneInputLatency } from './latency-switches';
import { migrateLegacyState } from './legacy-state';
import { LinkService } from './link-service';
import { localHostRoot } from './local-host';
import { type MenuOptions, menuTemplate, terminalContextMenu } from './menu';
import { refuseNavigation } from './navigation-guard';
import { disableNetworkSwitches, lockDownNetwork } from './network-guard';
import { openExternalFor, revealFor } from './open-external';
import { OsNotifications } from './os-notifications';
import { Pacer } from './pacer';
import { letPointerReachPage } from './pointer-hit-test';
import { makeFoldersPrivate } from './private-folders';
import { QuitGuard } from './quit-guard';
import { refuseToRun } from './refusal-window';
import { lacksSandbox } from './sandbox-guard';
import { ScreenReaderSetting, screenReaderFlag } from './screen-reader-mode';
import { CONTENT_SECURITY_POLICY, GUIDE_CONTENT_SECURITY_POLICY, secureWebPreferences } from './security';
import { SessionCacheFile } from './session-cache';
import { sshConfigFilesFor, sshConfigHosts } from './ssh-config-hosts';
import { NO_TEST_SEAM } from './test-seam';
import { readTestSeam } from './test-seam-reader';
import { trcHome } from './trc-home';
import { isAppPage } from './trusted-sender';
import { colorWindowControls, windowFrameOptions } from './window-frame';

refuseRemoteDebugging(app.commandLine, { testBuild: __TRC_TEST_SEAM__ });
disableNetworkSwitches(app.commandLine);
tuneInputLatency(app.commandLine);
const accessibilityBusJoined = joinAccessibilityBus(process.env, process.platform);
leaveAppImage(process.env, process.execPath);

const rendererRoot = join(import.meta.dirname, '../renderer');
const resources = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources');
const appRoots = { [APP_IDENTITY.appHost]: rendererRoot, [APP_IDENTITY.docsHost]: join(resources, 'docs') };
const devServer = process.env['ELECTRON_RENDERER_URL'];
let mainWindow: BrowserWindow | undefined;
/** Whose shortcut conventions the app follows on this OS (D-67). */
const KEYMAP_PLATFORM = keymapPlatformOf(process.platform);
let keymap: Keymap = keymapFor({ shortcuts: {}, plainF6: false }, KEYMAP_PLATFORM);
/** Whether the settings page records a shortcut, so the menus give up theirs (A11Y-05.7). */
let recordingShortcut = false;
/** Copy last command output is a user's command; a page asking faster than this is refused (SEC-06). */
const copies = new Pacer(500);
/** Shorter than the renderer waits for a selection to settle, so the last one is never refused. */
const selections = new Pacer(100);
const testSeam = __TRC_TEST_SEAM__ ? readTestSeam(process.env) : NO_TEST_SEAM;
const background = testSeam.background;

if (background && process.platform === 'darwin') {
    app.setActivationPolicy('accessory');
}
if (process.platform === 'win32') {
    app.setAppUserModelId(APP_IDENTITY.bundleId);
}

app.setAboutPanelOptions(aboutPanelOptions({ version: app.getVersion(), commit: __TRC_BUILD_COMMIT__ }));

protocol.registerSchemesAsPrivileged([
    { scheme: APP_IDENTITY.appScheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

if (lacksSandbox(app.commandLine, { platform: process.platform, packaged: app.isPackaged })) {
    void app.whenReady().then(() => {
        refuseToRun(appIconPath(resources), accessibilityBusJoined);
    });
} else if (app.requestSingleInstanceLock()) {
    app.on('second-instance', focusMainWindow);
    void app.whenReady().then(start);
    app.on('window-all-closed', () => app.quit());
} else {
    app.quit();
}

async function start(): Promise<void> {
    lockDownPages();
    protocol.handle(APP_IDENTITY.appScheme, serveAppRequest);
    if (!app.isPackaged && !background) {
        app.dock?.setIcon(appIconPath(resources));
    }
    const { home, log } = await privateTrcHome();
    await migrateLegacyState({ appData: app.getPath('appData'), home });
    const config = new AppConfigFile(home, log);
    const stored = await config.read();
    const { theme, screenReaderMode } = stored;
    keymap = keymapFor(stored, KEYMAP_PLATFORM);
    const display = new DisplayRelay(theme);
    const screenReader = new ScreenReaderSetting({
        stored: screenReaderMode,
        flag: screenReaderFlag(process.argv),
        supportEnabled: () => app.isAccessibilitySupportEnabled(),
        save: (mode) => config.update({ screenReaderMode: mode }),
    });
    const localRoot = localHostRoot({ platform: process.platform, testBuild: __TRC_TEST_SEAM__, seam: testSeam, home });
    const knownHosts = new KnownHosts(home, { localRoot, log });
    const osNotifications = new OsNotifications({
        supported: () => Notification.isSupported(),
        create: (options) => new Notification(options),
        onClick: (key) => {
            focusMainWindow();
            mainWindow?.webContents.send(NOTIFICATION_CHOSEN_CHANNEL, key);
        },
    });
    const quitGuard = guardQuitting(config, stored.quitNoticeShown);
    registerHandlers(
        ipcMain,
        {
            'display:get': async () => display.current(),
            'accessibility:get': async () => screenReader.current(),
            'accessibility:set-mode': async (mode) => {
                await screenReader.setMode(mode);
                return undefined;
            },
            ...menuHandlers(display, config),
            'clipboard:write': (hostId, text) =>
                writeHostClipboard(
                    { hosts: () => knownHosts.list(), writeText: (written) => clipboard.writeText(written) },
                    hostId,
                    text,
                ),
            'notifications:post': async (notice) => osNotifications.post(notice),
            'clipboard:copy': async (text) => {
                if (!copies.allow()) {
                    return false;
                }
                clipboard.writeText(platformLineBreaks(text, process.platform));
                return true;
            },
            'clipboard:select': async (text) => {
                if (process.platform !== 'linux' || !selections.allow()) {
                    return false;
                }
                await clipboard.selection.writeText(text);
                return true;
            },
            ...linkHandlers(home, log),
            ...hostHandlers(knownHosts),
            ...sidebarHandlers(config),
            ...settingsHandlers(config, display),
            ...sessionHandlers(new SessionCacheFile(home, log)),
            ...quitHandlers(quitGuard),
        },
        (event) => isAppPage((event as Electron.IpcMainInvokeEvent).senderFrame?.url, devServer),
    );
    installMenu(display, config, theme);
    mainWindow = createWindow(display, screenReader, localRoot);
    mainWindow.on('close', (event) => quitGuard.beforeQuit(event));
}

/**
 * The TRC home, made private to the user with the app's data folder (SEC-05, D-68); a folder it could not make
 * private is logged in `main.log` by its role and the reason, never its path (SEC-08).
 */
async function privateTrcHome(): Promise<{ readonly home: string; readonly log: AppLogger | undefined }> {
    const home = trcHome(process.env, app.getPath('home'));
    const userData = app.getPath('userData');
    const refused = await makeFoldersPrivate(
        { 'trc-home': home, 'app-data': userData },
        { platform: process.platform, trcd: windowsTrcd(resources, process.arch), profile: app.getPath('home') },
    );
    let log: AppLogger | undefined;
    try {
        log = createAppLogger(join(userData, 'logs'), undefined, 'main.log');
        for (const { name, reason } of refused) {
            log.warn('folder-not-private', { folder: name, reason });
        }
    } catch {}
    return { home, log };
}

/**
 * Holds the first quit while sessions may run, so the page can show the first-quit notice (US-2.1.5): on
 * `before-quit`, and on closing the window, which quits the app.
 */
function guardQuitting(config: AppConfigFile, noticeShown: boolean): QuitGuard {
    const guard = new QuitGuard({
        noticeShown,
        markShown: () => void config.update({ quitNoticeShown: true }),
        ask: () => {
            const contents = mainWindow?.isDestroyed() === false ? mainWindow.webContents : undefined;
            contents?.send(QUIT_REQUESTED_CHANNEL);
            return contents !== undefined && !contents.isCrashed();
        },
        quit: () => app.quit(),
    });
    app.on('before-quit', (event) => guard.beforeQuit(event));
    return guard;
}

/** Quits as the page decides, and keeps that it showed the first-quit notice (US-2.1). */
function quitHandlers(guard: QuitGuard): Pick<InvokeHandlers, 'app:quit' | 'app:quit-notice-opened'> {
    return {
        'app:quit': async () => {
            guard.quit();
            return undefined;
        },
        'app:quit-notice-opened': async () => {
            guard.noticeOpened();
            return undefined;
        },
    };
}

type HostHandlers = Pick<
    InvokeHandlers,
    | 'hosts:list'
    | 'hosts:add'
    | 'hosts:suggestions'
    | 'hosts:remove'
    | 'hosts:set-install-root'
    | 'hosts:set-clipboard-writes'
    | 'hosts:set-daemon-removed'
    | 'hosts:set-shell-integration'
    | 'hosts:set-default-shell'
>;

/** Checks and opens links (US-1.12.3, US-1.12.4), and opens the user guide in its own window (A11Y-10.4). */
function linkHandlers(
    home: string,
    log: AppLogger | undefined,
): Pick<InvokeHandlers, 'links:check' | 'links:open' | 'help:open-guide'> {
    const openExternal = openExternalFor({
        openedLinks: testSeam.openedLinks,
        shellOpen: (url) => shell.openExternal(url),
    });
    const reveal = revealFor({
        openedLinks: testSeam.openedLinks,
        shellReveal: (path) => shell.showItemInFolder(path),
    });
    const links = new LinkService(home, openExternal, process.platform, { reveal, inspect: inspectPath, log });
    const guide = new GuideWindow({ icon: appIconPath(resources), openExternal, background });
    return {
        'links:check': (target) => links.check(target),
        'links:open': async (target, trustOrigin) => {
            await links.open(target, trustOrigin);
            return undefined;
        },
        'help:open-guide': async (section) => {
            guide.open(section);
            return undefined;
        },
    };
}

/** Reads and keeps each host's sessions as last listed (US-2.3.2, P-30). */
function sessionHandlers(cache: SessionCacheFile): Pick<InvokeHandlers, 'sessions:load' | 'sessions:save'> {
    return {
        'sessions:load': () => cache.read(),
        'sessions:save': async (sessions) => {
            await cache.write(sessions);
            return undefined;
        },
    };
}

/** Keeps every page off the network and denies it every permission (SEC-01.1, SEC-06). */
function lockDownPages(): void {
    const pages = session.defaultSession;
    lockDownNetwork({
        configureHostResolver: (options) => app.configureHostResolver(options),
        onWebContentsCreated: (listener) => app.on('web-contents-created', (_event, contents) => listener(contents)),
        denyPermissionRequests: (handler) =>
            pages.setPermissionRequestHandler((_contents, permission, grant) => handler(permission, grant)),
        denyPermissionChecks: (handler) =>
            pages.setPermissionCheckHandler((_contents, permission) => handler(permission)),
        denyDevicePermissions: (handler) => pages.setDevicePermissionHandler(handler),
    });
}

function hostHandlers(knownHosts: KnownHosts): HostHandlers {
    const home = app.getPath('home');
    const installRoot = installRootFor(testSeam.installRoot);
    const sshConfigFiles = sshConfigFilesFor({ testConfig: testSeam.sshConfig, home });
    return {
        'hosts:list': () => knownHosts.list(),
        'hosts:add': (address) => knownHosts.add(address, installRoot),
        'hosts:suggestions': async () =>
            suggestedAddresses(
                await knownHosts.recent(),
                await sshConfigHosts(sshConfigFiles, home),
                await knownHosts.list(),
            ),
        'hosts:remove': async (id) => {
            await knownHosts.remove(id);
            return undefined;
        },
        'hosts:set-install-root': (id, root) => knownHosts.setInstallRoot(id, root),
        'hosts:set-clipboard-writes': (id, allowed) => knownHosts.setClipboardWrites(id, allowed),
        'hosts:set-daemon-removed': (id, removed) => knownHosts.setDaemonRemoved(id, removed),
        'hosts:set-shell-integration': (id, on) => knownHosts.setShellIntegration(id, on),
        'hosts:set-default-shell': (id, chosen) => knownHosts.setDefaultShell(id, chosen),
    };
}

type MenuHandlers = Pick<
    InvokeHandlers,
    'menus:terminal' | 'menus:application' | 'menus:ignore-shortcuts' | 'window:color-controls'
>;

function menuHandlers(display: DisplayRelay, config: AppConfigFile): MenuHandlers {
    return {
        'menus:terminal': async (canCopy) => {
            const menu = Menu.buildFromTemplate(terminalContextMenu(menuActions(), canCopy));
            menu.popup(mainWindow === undefined ? {} : { window: mainWindow });
            return undefined;
        },
        'menus:application': async (x, y, byKeyboard) => {
            openApplicationMenu({ x, y }, byKeyboard);
            return undefined;
        },
        'window:color-controls': async (colors) => {
            colorWindowControls(mainWindow, colors, process.platform);
            return undefined;
        },
        'menus:ignore-shortcuts': async (ignore) => {
            recordingShortcut = ignore;
            installMenu(display, config, (await config.read()).theme);
            return undefined;
        },
    };
}

/** Opens every menu as one at a point of the page, whose pixels its zoom scales, on Linux (S10). */
function openApplicationMenu(at: { readonly x: number; readonly y: number }, byKeyboard: boolean): void {
    if (mainWindow === undefined || mainWindow.isDestroyed()) {
        return;
    }
    const zoom = mainWindow.webContents.getZoomFactor();
    Menu.getApplicationMenu()?.popup({
        window: mainWindow,
        x: Math.round(at.x * zoom),
        y: Math.round(at.y * zoom),
        sourceType: byKeyboard ? 'keyboard' : 'mouse',
    });
}

type SettingsHandlers = Pick<InvokeHandlers, 'settings:get' | 'settings:set'>;

function settingsHandlers(config: AppConfigFile, display: DisplayRelay): SettingsHandlers {
    return {
        'settings:get': async () => settingsOf(await config.read()),
        'settings:set': async (change) => {
            await config.update(change);
            if (change.theme !== undefined) {
                display.setPreference(change.theme);
            }
            if (change.theme !== undefined || change.shortcuts !== undefined || change.plainF6 !== undefined) {
                const settings = await config.read();
                keymap = keymapFor(settings, KEYMAP_PLATFORM);
                installMenu(display, config, settings.theme);
            }
            return undefined;
        },
    };
}

type SidebarHandlers = Pick<
    InvokeHandlers,
    'sidebar:get-width' | 'sidebar:set-width' | 'sidebar:get-collapsed' | 'sidebar:set-collapsed'
>;

function sidebarHandlers(config: AppConfigFile): SidebarHandlers {
    return {
        'sidebar:get-width': async () => (await config.read()).sidebarWidth,
        'sidebar:set-width': async (width) => {
            await config.update({ sidebarWidth: width });
            return undefined;
        },
        'sidebar:get-collapsed': async () => (await config.read()).sidebarCollapsed,
        'sidebar:set-collapsed': async (collapsed) => {
            await config.update({ sidebarCollapsed: collapsed });
            return undefined;
        },
    };
}

function installMenu(display: DisplayRelay, config: AppConfigFile, theme: ThemePreference): void {
    Menu.setApplicationMenu(
        Menu.buildFromTemplate(
            menuTemplate({
                ...menuActions(),
                appName: APP_IDENTITY.productName,
                themePreference: theme,
                onThemePreference: (preference) => {
                    display.setPreference(preference);
                    void config.update({ theme: preference });
                },
            }),
        ),
    );
}

type MenuActions = Pick<
    MenuOptions,
    'keymap' | 'platform' | 'onCommand' | 'onLookUp' | 'onEdit' | 'onPageZoom' | 'onFullScreen' | 'onQuit'
>;

/** How much one Zoom In or Zoom Out changes Chromium's zoom level, as Electron's own zoom roles do. */
const PAGE_ZOOM_STEP = 0.5;

function menuActions(): MenuActions {
    const page = (): Electron.WebContents | undefined => mainWindow?.webContents;
    return {
        keymap: recordingShortcut ? UNBOUND_KEYMAP : keymap,
        platform: KEYMAP_PLATFORM,
        onCommand: (command) => page()?.send(APP_COMMAND_CHANNEL, command),
        onLookUp: () => page()?.showDefinitionForSelection(),
        onEdit: (action) => page()?.[action](),
        onPageZoom: (zoom) => {
            const contents = page();
            const step = { in: PAGE_ZOOM_STEP, out: -PAGE_ZOOM_STEP, reset: 0 }[zoom];
            contents?.setZoomLevel(zoom === 'reset' ? 0 : contents.getZoomLevel() + step);
        },
        onFullScreen: () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()),
        onQuit: () => app.quit(),
    };
}

/** Has Chromium report the caret and the focus to GNOME Magnifier, which only listens for them (A11Y-06.3, S10). */
function serveMagnifier(on: boolean): void {
    const features = magnifierFeatures(on, app.getAccessibilitySupportFeatures());
    if (features !== undefined) {
        app.setAccessibilitySupportFeatures([...features]);
    }
}

function focusMainWindow(): void {
    if (mainWindow === undefined || mainWindow.isDestroyed()) {
        return;
    }
    if (mainWindow.isMinimized()) {
        mainWindow.restore();
    }
    if (background) {
        showInBackground(mainWindow);
        return;
    }
    mainWindow.focus();
}

async function serveAppRequest(request: Request): Promise<Response> {
    const file = resolveAppRequest(request.url, appRoots);
    if (file === undefined) {
        return new Response('Not found', { status: 404 });
    }
    const body = await readFile(file).catch(() => undefined);
    if (body === undefined) {
        return new Response('Not found', { status: 404 });
    }
    return new Response(body, {
        headers: { 'content-type': contentTypeFor(file), 'content-security-policy': policyFor(request.url) },
    });
}

function createWindow(
    display: DisplayRelay,
    screenReader: ScreenReaderSetting,
    localRoot: string | undefined,
): BrowserWindow {
    const size = { width: 1200, height: 800 };
    const window = new BrowserWindow({
        ...(background ? backgroundWindowOptions(screen.getPrimaryDisplay().workArea, size) : size),
        ...windowFrameOptions(process.platform),
        title: APP_IDENTITY.productName,
        icon: appIconPath(resources),
        show: !background,
        webPreferences: secureWebPreferences(join(import.meta.dirname, '../preload/index.cjs')),
    });
    accessibilityBusJoined();
    letPointerReachPage(window, process.platform);
    if (background) {
        window.once('ready-to-show', () => showInBackground(window));
    }
    refuseNavigation(window.webContents);
    startConnectionHost(window, {
        resources,
        seam: testSeam,
        localRoot,
        onDesktop: (desktop) => {
            display.setDesktop(desktop);
            serveMagnifier(desktop.magnifier);
        },
    });
    display.attach(window);
    relayAccessibility(window, screenReader);
    void window.loadURL(devServer ?? `${APP_IDENTITY.appScheme}://${APP_IDENTITY.appHost}/index.html`);
    return window;
}

function policyFor(url: string): string {
    return new URL(url).host === APP_IDENTITY.docsHost ? GUIDE_CONTENT_SECURITY_POLICY : CONTENT_SECURITY_POLICY;
}
