import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { DesktopState } from '../../shared/desktop-state';

type Environment = Readonly<Record<string, string | undefined>>;

/** One setting in a line of output: what it turns on, where its value is, and the value that turns it on. */
interface DesktopValue {
    readonly name: keyof DesktopState;
    readonly pattern: RegExp;
    readonly on: string;
}

/** Where settings come from: a command that prints them all, one that prints each change, and what to read in both. */
export interface DesktopSource {
    readonly read: readonly string[];
    readonly follow: readonly string[];
    readonly values: readonly DesktopValue[];
}

const PORTAL = [
    '--session',
    '--dest',
    'org.freedesktop.portal.Desktop',
    '--object-path',
    '/org/freedesktop/portal/desktop',
];
const NAMESPACES = "['org.freedesktop.appearance', 'org.gnome.desktop.interface', 'org.gnome.desktop.a11y.interface']";
const MAGNIFIER = ['org.gnome.desktop.a11y.applications', 'screen-magnifier-enabled'];
/**
 * Runs a command that never ends until its own standard input closes, so it cannot outlive an app that was killed. The
 * command comes as arguments, never as shell text.
 */
const UNTIL_INPUT_ENDS = '"$@" & read -r _; kill $!';

/**
 * The settings portal of every desktop. Chromium takes the color scheme from it and GNOME's high contrast from GTK, but
 * not the contrast KDE reports there, nor GNOME 50's reduced motion, and it says nothing when animations go off. A key
 * comes before `:` in the whole answer and before `,` in a change.
 */
export const SETTINGS_PORTAL: DesktopSource = {
    read: ['gdbus', 'call', ...PORTAL, '--method', 'org.freedesktop.portal.Settings.ReadAll', NAMESPACES],
    follow: ['gdbus', 'monitor', ...PORTAL],
    values: [
        { name: 'highContrast', pattern: /'contrast'[:,] <uint32 (\d+)>/, on: '1' },
        { name: 'reducedMotion', pattern: /'reduced-motion'[:,] <uint32 (\d+)>/, on: '1' },
        { name: 'reducedMotion', pattern: /'reduced-motion'[:,] <'([\w-]+)'>/, on: 'reduce' },
        { name: 'reducedMotion', pattern: /'enable-animations'[:,] <(true|false)>/, on: 'false' },
    ],
};

/** GNOME's own settings, for its magnifier, which the portal leaves out. */
export const GNOME_MAGNIFIER: DesktopSource = {
    read: ['gsettings', 'get', ...MAGNIFIER],
    follow: ['gsettings', 'monitor', ...MAGNIFIER],
    values: [{ name: 'magnifier', pattern: /^(?:screen-magnifier-enabled: )?(true|false)$/, on: 'true' }],
};

/** The sources to follow on this desktop. */
export function sourcesOn(platform: NodeJS.Platform, env: Environment): readonly DesktopSource[] {
    if (platform !== 'linux') {
        return [];
    }
    const gnome = env['XDG_CURRENT_DESKTOP']?.split(':').includes('GNOME') === true;
    return gnome ? [SETTINGS_PORTAL, GNOME_MAGNIFIER] : [SETTINGS_PORTAL];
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
 * Follows `sources`, live, from the connection host: a child of the main process would inherit Chromium's open files
 * and sockets there, the debugging port of a test build among them (SEC-01.3). It starts listening for changes, then
 * reads each source once, so none is missed between. Calls `changed` with the state whenever it differs from all off; a
 * setting is on while any value for it is, and one the desktop lacks stays off.
 */
export function followDesktop(
    sources: readonly DesktopSource[],
    changed: (state: DesktopState) => void,
    run: RunLines = runLines,
): void {
    const active = new Set<DesktopValue>();
    let last = stateOf(active);
    for (const { read, follow, values } of sources) {
        const onLine = (line: string): void => {
            take(line.trim(), values, active);
            const state = stateOf(active);
            if (!sameState(state, last)) {
                last = state;
                changed(state);
            }
        };
        run(follow, onLine, true);
        run(read, onLine, false);
    }
}

/** Adds to `active` the values that `line` turns on, and removes those it turns off. */
function take(line: string, values: readonly DesktopValue[], active: Set<DesktopValue>): void {
    for (const value of values) {
        const found = value.pattern.exec(line)?.[1];
        if (found === value.on) {
            active.add(value);
        } else if (found !== undefined) {
            active.delete(value);
        }
    }
}

function stateOf(active: ReadonlySet<DesktopValue>): DesktopState {
    const names = new Set([...active].map((value) => value.name));
    return {
        highContrast: names.has('highContrast'),
        reducedMotion: names.has('reducedMotion'),
        magnifier: names.has('magnifier'),
    };
}

function sameState(one: DesktopState, other: DesktopState): boolean {
    return (
        one.highContrast === other.highContrast &&
        one.reducedMotion === other.reducedMotion &&
        one.magnifier === other.magnifier
    );
}
