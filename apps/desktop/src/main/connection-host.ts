import { app, type BrowserWindow, MessageChannelMain, powerMonitor, utilityProcess } from 'electron';
import connectionHostPath from '../connection-host/index?modulePath';
import { CONNECTION_HOST_NAME, CONNECTION_PORT_CHANNEL } from '../shared/connection-port';
import { type DesktopState, desktopStateIn } from '../shared/desktop-state';
import { connectionHostInit } from './connection-host-init';
import type { TestSeam } from './test-seam';

/** What the connection host is started with. */
export interface ConnectionHostOptions {
    /** Holds the bundled daemons and helpers. */
    readonly resources: string;
    /** The P-14 test seam, empty in release builds. */
    readonly seam: TestSeam;
    /** This computer's install location, when the app has This computer. */
    readonly localRoot: string | undefined;
    /** Takes the Linux desktop's settings, each time they change (P-131). */
    readonly onDesktop: (state: DesktopState) => void;
}

/**
 * Starts the connection host and gives the window a fresh MessagePort to it after every page load, so a reload
 * reconnects to the same connections (TECH_STACK §4.2). It also tells the connection host when the Mac wakes, so lost
 * hosts reconnect at once (US-2.2.2). It stops only once the app really quits, not when the first-quit notice holds a
 * quit (US-2.1.5).
 */
export function startConnectionHost(window: BrowserWindow, options: ConnectionHostOptions): void {
    const { resources, seam, localRoot, onDesktop } = options;
    const child = utilityProcess.fork(connectionHostPath, [], { serviceName: CONNECTION_HOST_NAME });
    const init = connectionHostInit({
        userData: app.getPath('userData'),
        resources,
        appVersion: app.getVersion(),
        seam,
        localRoot,
    });
    child.on('message', (data) => {
        const state = desktopStateIn(data);
        if (state !== undefined) {
            onDesktop(state);
        }
    });
    let first = true;
    window.webContents.on('did-finish-load', () => {
        const { port1, port2 } = new MessageChannelMain();
        child.postMessage(first ? init : { type: 'port' }, [port1]);
        first = false;
        window.webContents.postMessage(CONNECTION_PORT_CHANNEL, null, [port2]);
    });
    powerMonitor.on('resume', () => child.postMessage({ type: 'wake' }));
    app.on('will-quit', () => child.kill());
}
