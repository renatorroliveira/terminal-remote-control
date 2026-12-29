import { setTimeout as pause } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import type { DesktopState } from '../../shared/desktop-state';
import { type DesktopSource, followDesktop, runLines, SETTINGS_PORTAL, sourcesOn } from './linux-desktop';

const CHANGED = '/org/freedesktop/portal/desktop: org.freedesktop.portal.Settings.SettingChanged ';
/** What a settings portal answers `ReadAll` with, shortened. */
const ALL =
    "({'org.gnome.desktop.interface': {'enable-animations': <true>, 'color-scheme': <'default'>}, " +
    "'org.freedesktop.appearance': {'contrast': <uint32 0>, 'reduced-motion': <uint32 0>, 'color-scheme': <uint32 1>}, " +
    "'org.gnome.desktop.a11y.interface': {'reduced-motion': <'no-preference'>, 'high-contrast': <false>}},)";
const OFF: DesktopState = { highContrast: false, reducedMotion: false };

/** Follows `sources`, and returns the states told and a way to print a line from the command that starts so. */
function follow(sources: readonly DesktopSource[]) {
    const listeners = new Map<string, (line: string) => void>();
    const states: DesktopState[] = [];
    followDesktop(
        sources,
        (state) => states.push(state),
        (command, onLine) => listeners.set(command.slice(0, 2).join(' '), onLine),
    );
    return { states, print: (command: string, line: string) => listeners.get(command)?.(line) };
}

describe('the desktop settings Chromium does not pass on (A11Y-07.3, A11Y-08, P-131)', () => {
    it('reads contrast and reduced motion from the portal’s answer', () => {
        const { states, print } = follow([SETTINGS_PORTAL]);
        print('gdbus call', ALL);
        expect(states).toEqual([]);
        print('gdbus call', ALL.replace("'contrast': <uint32 0>", "'contrast': <uint32 1>"));
        expect(states).toEqual([{ ...OFF, highContrast: true }]);
    });

    it.each([
        ['every desktop’s setting', `'org.freedesktop.appearance', 'reduced-motion', <uint32 1>`],
        ['GNOME 50’s', `'org.gnome.desktop.a11y.interface', 'reduced-motion', <'reduce'>`],
        ['GNOME’s and KDE’s animations turned off', `'org.gnome.desktop.interface', 'enable-animations', <false>`],
    ])('takes reduced motion from %s, live', (_, change) => {
        const { states, print } = follow([SETTINGS_PORTAL]);
        print('gdbus call', ALL);
        print('gdbus monitor', `${CHANGED}(${change})`);
        print('gdbus monitor', `${CHANGED}('org.freedesktop.appearance', 'color-scheme', <uint32 2>)`);
        expect(states).toEqual([{ ...OFF, reducedMotion: true }]);
    });

    it('keeps motion reduced until no setting asks for it', () => {
        const { states, print } = follow([SETTINGS_PORTAL]);
        print('gdbus monitor', `${CHANGED}('org.gnome.desktop.interface', 'enable-animations', <false>)`);
        print('gdbus monitor', `${CHANGED}('org.freedesktop.appearance', 'reduced-motion', <uint32 1>)`);
        print('gdbus monitor', `${CHANGED}('org.gnome.desktop.interface', 'enable-animations', <true>)`);
        expect(states).toEqual([{ ...OFF, reducedMotion: true }]);
        print('gdbus monitor', `${CHANGED}('org.freedesktop.appearance', 'reduced-motion', <uint32 0>)`);
        expect(states).toEqual([{ ...OFF, reducedMotion: true }, OFF]);
    });

    it('reads nothing from an error', () => {
        const { states, print } = follow([SETTINGS_PORTAL]);
        print('gdbus call', 'Error: GDBus.Error:org.freedesktop.DBus.Error.ServiceUnknown');
        expect(states).toEqual([]);
    });

    it('follows the portal on Linux, and nothing elsewhere', () => {
        expect(sourcesOn('linux')).toEqual([SETTINGS_PORTAL]);
        expect(sourcesOn('darwin')).toEqual([]);
        expect(sourcesOn('win32')).toEqual([]);
    });

    it.skipIf(process.platform === 'win32')(
        'runs a command with its arguments as they are, or none if missing',
        async () => {
            const lines: string[] = [];
            runLines(['printf', '%s\\n', '$HOME; echo no', 'two'], (line) => lines.push(line), true);
            runLines(['trc-no-such-command'], (line) => lines.push(line), false);
            await expect.poll(() => lines).toEqual(['$HOME; echo no', 'two']);
            await pause(100);
            expect(lines).toHaveLength(2);
        },
    );
});
