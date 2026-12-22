import { app, BrowserWindow, shell } from 'electron';
import { APP_IDENTITY } from '../shared/app-identity';
import { letPointerReachPage } from './pointer-hit-test';
import { QUIT_URL, RELEASES_URL, refusalPage } from './sandbox-guard';
import { documentWebPreferences } from './security';
import { MAIN_STRINGS } from './strings';

/**
 * Says why the app does not run without its sandbox, on the terminal and in a window, and exits once that closes
 * (P-124). The window is the app's own rather than a native dialog, which Chromium keeps off the accessibility bus, so
 * Orca could not read why nothing starts. It shows this text alone, with scripts off and nothing from outside.
 * `accessibilityBusJoined` is called once the window exists, as `joinAccessibilityBus` asks.
 */
export function refuseToRun(icon: string, accessibilityBusJoined: () => void): void {
    process.stderr.write(`${MAIN_STRINGS.sandboxTitle}. ${MAIN_STRINGS.sandboxText} ${RELEASES_URL}\n`);
    const window = new BrowserWindow({
        width: 640,
        height: 420,
        title: APP_IDENTITY.productName,
        icon,
        webPreferences: { ...documentWebPreferences(), javascript: false },
    });
    accessibilityBusJoined();
    window.setMenu(null);
    letPointerReachPage(window, process.platform);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => {
        event.preventDefault();
        if (url === RELEASES_URL) {
            void shell.openExternal(url);
        } else if (url.startsWith(QUIT_URL)) {
            app.exit(1);
        }
    });
    window.webContents.on('before-input-event', (_event, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape') {
            app.exit(1);
        }
    });
    window.on('closed', () => app.exit(1));
    void window.loadURL(refusalPage());
}
