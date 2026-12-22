import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { DesktopState } from '../../shared/desktop-state';

type Environment = Readonly<Record<string, string | undefined>>;

/** One setting: the command that prints it, the command that prints each change, and how to read either's line. */
export interface DesktopSetting {
    readonly name: keyof DesktopState;
    readonly read: readonly string[];
    readonly follow: readonly string[];
    /** Whether the line turns the setting on or off, or `undefined` for a line about something else. */
    readonly parse: (line: string) => boolean | undefined;
}

const PORTAL = [
    '--session',
    '--dest',
    'org.freedesktop.portal.Desktop',
    '--object-path',
    '/org/freedesktop/portal/desktop',
];
const APPEARANCE = ['org.freedesktop.appearance', 'contrast'];
const MAGNIFIER = ['org.gnome.desktop.a11y.applications', 'screen-magnifier-enabled'];
/**
 * Runs a command that never ends until its own standard input closes, so it cannot outlive an app that was killed. The
 * command comes as arguments, never as shell text.
 */
const UNTIL_INPUT_ENDS = '"$@" & read -r _; kill $!';

/** The contrast every desktop's settings portal reports: 1 asks for more. Chromium reads it itself from version 161. */
export const CONTRAST: DesktopSetting = {
    name: 'highContrast',
    read: ['gdbus', 'call', ...PORTAL, '--method', 'org.freedesktop.portal.Settings.Read', ...APPEARANCE],
    follow: ['gdbus', 'monitor', ...PORTAL],
    parse: (line) => {
        const value = /^(?:\(<|.*SettingChanged \('org\.freedesktop\.appearance', 'contrast', )<+uint32 (\d+)>/.exec(
            line,
        );
        return value === null ? undefined : value[1] === '1';
    },
};

/** Whether GNOME Magnifier is on, from GNOME's own settings. */
export const GNOME_MAGNIFIER: DesktopSetting = {
    name: 'magnifier',
    read: ['gsettings', 'get', ...MAGNIFIER],
    follow: ['gsettings', 'monitor', ...MAGNIFIER],
    parse: (line) => {
        const value = /^(?:screen-magnifier-enabled: )?(true|false)$/.exec(line.trim());
        return value === null ? undefined : value[1] === 'true';
    },
};

/** The settings to follow on this desktop. */
export function settingsOn(platform: NodeJS.Platform, env: Environment): readonly DesktopSetting[] {
    if (platform !== 'linux') {
        return [];
    }
    const gnome = env['XDG_CURRENT_DESKTOP']?.split(':').includes('GNOME') === true;
    return gnome ? [CONTRAST, GNOME_MAGNIFIER] : [CONTRAST];
}

/**
 * Runs a command and hands over each line it prints; one that is missing or fails prints none. `endless` marks a command
 * that runs until the app ends.
 */
export type RunLines = (command: readonly string[], onLine: (line: string) => void, endless: boolean) => void;

/** {@link RunLines} on this computer. An endless command ends with the app even when the app is killed. */
export const runLines: RunLines = (command, onLine, endless) => {
    const [program = '', ...args] = endless ? ['/bin/sh', '-c', UNTIL_INPUT_ENDS, 'sh', ...command] : command;
    const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'ignore'] });
    child.on('error', () => undefined);
    child.stdin.on('error', () => undefined);
    child.unref();
    createInterface({ input: child.stdout }).on('line', onLine);
};

/**
 * Follows `settings`, live, from the connection host: a child of the main process would inherit Chromium's open files
 * and sockets there, the debugging port of a test build among them (SEC-01.3). It starts listening for changes, then
 * reads each setting once, so none is missed between. Calls `changed` with the state whenever it differs; a desktop
 * without a setting leaves it off.
 */
export function followDesktop(
    settings: readonly DesktopSetting[],
    changed: (state: DesktopState) => void,
    run: RunLines = runLines,
): void {
    let state: DesktopState = { highContrast: false, magnifier: false };
    for (const { name, read, follow, parse } of settings) {
        const onLine = (line: string): void => {
            const on = parse(line);
            if (on !== undefined && on !== state[name]) {
                state = { ...state, [name]: on };
                changed(state);
            }
        };
        run(follow, onLine, true);
        run(read, onLine, false);
    }
}
