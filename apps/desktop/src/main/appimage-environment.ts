type Environment = Record<string, string | undefined>;

/** What the AppImage runtime sets for the program it starts. */
const RUNTIME_VARIABLES = ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD'] as const;
/** The lists the AppImage's `AppRun` puts its own folders in. */
const LISTS = ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR'] as const;
/** What `AppRun` adds after the user's own `XDG_DATA_DIRS`. */
const DATA_FOLDERS_ADDED = ':/usr/share/gnome:/usr/local/share/:/usr/share/';

/**
 * Takes what an AppImage's launcher added out of the app's own environment, so nothing the app starts, `ssh`, the
 * daemon or a program that opens a link, looks for programs or libraries in the AppImage's mount, which goes away when
 * the app quits (P-125). Another program's AppImage that the app was started from is not its to change.
 */
export function leaveAppImage(env: Environment, executable: string): void {
    const mount = env['APPDIR'];
    if (env['APPIMAGE'] === undefined || mount === undefined || !executable.startsWith(`${mount}/`)) {
        return;
    }
    if (env['XDG_DATA_DIRS']?.endsWith(DATA_FOLDERS_ADDED) === true) {
        env['XDG_DATA_DIRS'] = env['XDG_DATA_DIRS'].slice(0, -DATA_FOLDERS_ADDED.length);
    }
    for (const name of LISTS) {
        const own = env[name]?.split(':').filter((folder) => folder !== mount && !folder.startsWith(`${mount}/`));
        setOrRemove(env, name, own?.join(':'));
    }
    for (const name of RUNTIME_VARIABLES) {
        setOrRemove(env, name, undefined);
    }
}

function setOrRemove(env: Environment, name: string, value: string | undefined): void {
    if (value === undefined || value === '') {
        delete env[name];
    } else {
        env[name] = value;
    }
}
