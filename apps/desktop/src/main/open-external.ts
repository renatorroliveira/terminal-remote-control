import { appendFile } from 'node:fs/promises';
import type { OpenExternal } from './link-service';

/** What decides where opened links go. */
export interface OpenExternalSources {
    /** The test seam's link log (P-14); release builds have none. */
    readonly openedLinks: string | undefined;
    /** The OS's own opener, `shell.openExternal`. */
    readonly shellOpen: OpenExternal;
}

/**
 * Opens links with the OS. A test build with a link log appends each link to it instead, so an e2e run never opens
 * a browser (P-14).
 */
export function openExternalFor({ openedLinks, shellOpen }: OpenExternalSources): OpenExternal {
    if (openedLinks === undefined) {
        return shellOpen;
    }
    return (url) => appendFile(openedLinks, `${url}\n`, { mode: 0o600 });
}

/** What decides how a file is shown in its folder. */
export interface RevealSources {
    /** The test seam's link log (P-14); release builds have none. */
    readonly openedLinks: string | undefined;
    /** The OS's own, `shell.showItemInFolder`. */
    readonly shellReveal: (path: string) => void;
}

/** Shows files in their folder with the OS; a test build with a link log appends `reveal:<path>` to it instead (P-14). */
export function revealFor({ openedLinks, shellReveal }: RevealSources): (path: string) => void {
    if (openedLinks === undefined) {
        return shellReveal;
    }
    return (path) => {
        void appendFile(openedLinks, `reveal:${path}\n`, { mode: 0o600 });
    };
}
