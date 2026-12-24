import { APP_IDENTITY } from './app-identity';
import { stripBidiControls, stripControlCharacters } from './text';

/** The active session as the window title names it. */
export interface TitledSession {
    readonly session: string;
    readonly host: string;
}

const SEPARATOR = ' — ';

/**
 * The window title: the active session, its host and the app (A11Y-01.5). A session's name can be what a program set as
 * the terminal's title, so it loses its control characters and the ones that would reorder the host's name (SEC-06.4).
 */
export function windowTitle(active: TitledSession | undefined): string {
    if (active === undefined) {
        return APP_IDENTITY.productName;
    }
    const clean = (text: string): string => stripBidiControls(stripControlCharacters(text));
    return [clean(active.session), clean(active.host), APP_IDENTITY.productName].join(SEPARATOR);
}
