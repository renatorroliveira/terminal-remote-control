/**
 * The variables that let a program reach the desktop the app runs on: the display, the session bus and runtime folder,
 * the folders desktop programs find their data in, what the XDG session says of itself, KDE's marks that `xdg-open`
 * reads, the input methods, the ssh agent and the locale. The daemon
 * takes only these, from the same list in `crates/trcd/src/core/desktop.rs` (US-7.2.2, P-129).
 */
export const DESKTOP_VARIABLES = [
    'DBUS_SESSION_BUS_ADDRESS',
    'DESKTOP_SESSION',
    'DISPLAY',
    'GTK_IM_MODULE',
    'KDE_FULL_SESSION',
    'KDE_SESSION_VERSION',
    'LANG',
    'LANGUAGE',
    'LC_ADDRESS',
    'LC_ALL',
    'LC_COLLATE',
    'LC_CTYPE',
    'LC_IDENTIFICATION',
    'LC_MEASUREMENT',
    'LC_MESSAGES',
    'LC_MONETARY',
    'LC_NAME',
    'LC_NUMERIC',
    'LC_PAPER',
    'LC_TELEPHONE',
    'LC_TIME',
    'QT_IM_MODULE',
    'QT_IM_MODULES',
    'SDL_IM_MODULE',
    'SSH_AUTH_SOCK',
    'WAYLAND_DISPLAY',
    'XAUTHORITY',
    'XDG_CONFIG_DIRS',
    'XDG_CURRENT_DESKTOP',
    'XDG_DATA_DIRS',
    'XDG_MENU_PREFIX',
    'XDG_RUNTIME_DIR',
    'XDG_SEAT',
    'XDG_SESSION_CLASS',
    'XDG_SESSION_DESKTOP',
    'XDG_SESSION_ID',
    'XDG_SESSION_TYPE',
    'XDG_VTNR',
    'XMODIFIERS',
] as const;

/**
 * What the app's hello tells This computer's daemon about the desktop: the {@link DESKTOP_VARIABLES} it runs with, on
 * Linux, where a daemon started at login has none; nothing elsewhere.
 */
export function desktopVariables(
    env: Readonly<Record<string, string | undefined>>,
    platform: NodeJS.Platform,
): Readonly<Record<string, string>> | undefined {
    if (platform !== 'linux') {
        return undefined;
    }
    const entries = DESKTOP_VARIABLES.flatMap((name) => {
        const value = env[name];
        return value === undefined ? [] : [[name, value] as const];
    });
    return Object.fromEntries(entries);
}
