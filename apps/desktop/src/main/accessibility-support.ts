/** The variable Chromium on Linux reads before it looks at the accessibility bus. */
const JOIN_VARIABLE = 'ACCESSIBILITY_ENABLED';
/** How often the app looks for a change, so a screen reader started later is served within a second. */
const CHECK_INTERVAL_MS = 1_000;

/**
 * Makes Chromium join the accessibility bus on Linux whatever its state (R3, D-75). Chromium decides once, as the
 * first window opens, from `org.a11y.Status`, so an app started before the screen reader would stay invisible to it
 * until restarted. Joining costs little: Chromium builds its accessibility tree only once a client asks for it. Call
 * this before the first window opens and what it returns right after, so programs the app starts don't inherit the
 * variable. A value the user set stays.
 */
export function joinAccessibilityBus(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): () => void {
    if (platform !== 'linux' || env[JOIN_VARIABLE] !== undefined) {
        return () => undefined;
    }
    env[JOIN_VARIABLE] = '1';
    return () => {
        delete env[JOIN_VARIABLE];
    };
}

/** What {@link watchAccessibilitySupport} looks at. */
export interface AccessibilitySupportSources {
    /** Whether Chromium's accessibility support is on now. */
    readonly enabled: () => boolean;
    /** Called after each change. */
    readonly changed: () => void;
    readonly platform: NodeJS.Platform;
}

/**
 * Notices on Linux that assistive technology started or stopped using the app (A11Y-10.2): there Electron raises no
 * `accessibility-support-changed` event for that, though its getter follows Chromium. Returns a function that stops it.
 */
export function watchAccessibilitySupport({ enabled, changed, platform }: AccessibilitySupportSources): () => void {
    if (platform !== 'linux') {
        return () => undefined;
    }
    let known = enabled();
    const timer = setInterval(() => {
        const now = enabled();
        if (now !== known) {
            known = now;
            changed();
        }
    }, CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
}

/** What Chromium reports the caret and the focus with. */
const MAGNIFIER_FEATURES = ['nativeAPIs', 'webContents'] as const;

/**
 * The accessibility features to turn on for GNOME Magnifier, or `undefined` to leave them. Chromium builds its
 * accessibility tree once a client asks about it, as Orca does, but the Magnifier only listens for caret and focus
 * events, which without a tree never come. These features do not count as a screen reader, so screen-reader mode stays
 * as it is; and once on they stay on, as another client may use them by then. Drop this once Chromium builds its tree for a
 * client that only listens.
 */
export function magnifierFeatures(on: boolean, active: readonly string[]): readonly string[] | undefined {
    const missing = MAGNIFIER_FEATURES.some((feature) => !active.includes(feature));
    return on && missing ? [...new Set([...active, ...MAGNIFIER_FEATURES])] : undefined;
}
