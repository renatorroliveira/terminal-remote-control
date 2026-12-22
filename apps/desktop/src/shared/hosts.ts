import type { ConnectTarget } from './connection';
import type { HostAddress } from './host-address';

/** Where the daemon installs on a host unless the user moves it (US-1.4.3). */
export const DEFAULT_INSTALL_ROOT = '~/.trc';

/** Whether `root` is an install location the bootstrap accepts: absolute but not `/`, or `~` or under it, on one line. */
export function isInstallRoot(root: string): boolean {
    const anchored = root === '~' || root.startsWith('~/') || root.startsWith('/');
    return anchored && !/^\/+$/.test(root) && root.length <= 4096 && !/[\n\0]/.test(root);
}

/**
 * Whether `root` is an install location for This computer on Windows: a path from a drive's root, such as the TRC
 * home `%USERPROFILE%\\.trc`, or `~` and a folder under the profile.
 */
export function isWindowsInstallRoot(root: string): boolean {
    const anchored = /^[A-Za-z]:[\\/][^\\/]/.test(root) || root === '~' || /^~[\\/]/.test(root);
    return anchored && root.length <= 4096 && !/[\n\0"]/.test(root);
}

/** A host's default shell: the ID of one of its shell profiles, and its name to show while the host is not connected. */
export interface DefaultShell {
    readonly id: string;
    readonly name: string;
}

/** A host the user added (US-1.1.1). The app keeps it across restarts in the TRC home's `hosts.json` (P-18). */
export interface KnownHost {
    readonly id: string;
    readonly address: HostAddress;
    /** Where the daemon installs on this host (US-1.4.3). */
    readonly installRoot: string;
    /** Whether programs on this host may write the clipboard with OSC 52; off unless set (SEC-06.1). */
    readonly allowClipboardWrites?: boolean;
    /** Whether the user removed its daemon, so the app does not connect it until the user does (US-3.3.3, P-45). */
    readonly daemonRemoved?: boolean;
    /** Whether its new shells start without TRC's shell integration; on unless set (US-5.1.3). */
    readonly shellIntegrationOff?: boolean;
    /** The shell its new sessions start in; its login shell, or Windows' default shell, unless set (US-7.3.3). */
    readonly defaultShell?: DefaultShell;
    /** This computer: reached without SSH, first in the sidebar, never forgotten or moved (US-4.1, US-4.2, P-59). */
    readonly local?: true;
}

/** This computer's host ID (US-4.2.1). */
export const LOCAL_HOST_ID = 'local';

/** The ID of a host the user added: `host-` and 16 hexadecimal digits. */
export const ADDED_HOST_ID_PATTERN = /^host-[0-9a-f]{16}$/;

/** The ID of any known host: one the user added, or This computer's. */
export const HOST_ID_PATTERN = /^(host-[0-9a-f]{16}|local)$/;

/** Where the connection host reaches a known host: its address and install location, without SSH for This computer. */
export function connectTarget(host: KnownHost): ConnectTarget {
    return { ...host.address, installRoot: host.installRoot, ...(host.local === true ? { local: true } : {}) };
}
