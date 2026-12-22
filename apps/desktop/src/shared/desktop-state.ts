/** What the Linux desktop says that Chromium does not pass on (A11Y-06.3, A11Y-07.3, A11Y-08, P-131). */
export interface DesktopState {
    /** More contrast is asked for, as KDE's high-contrast color schemes do. */
    readonly highContrast: boolean;
    /** Less motion is asked for, or the desktop's animations are off. */
    readonly reducedMotion: boolean;
    /** GNOME Magnifier is on. */
    readonly magnifier: boolean;
}

/** The message the connection host sends the main process when the desktop's state changes. */
export interface DesktopStateMessage {
    readonly type: 'desktop';
    readonly state: DesktopState;
}

/** The state in a message from the connection host, or `undefined` when it is another message. */
export function desktopStateIn(data: unknown): DesktopState | undefined {
    if (typeof data !== 'object' || data === null || (data as Partial<DesktopStateMessage>).type !== 'desktop') {
        return undefined;
    }
    const { highContrast, reducedMotion, magnifier } = (data as DesktopStateMessage).state;
    return {
        highContrast: highContrast === true,
        reducedMotion: reducedMotion === true,
        magnifier: magnifier === true,
    };
}
