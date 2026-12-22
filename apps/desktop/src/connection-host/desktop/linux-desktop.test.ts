import { setTimeout as pause } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import type { DesktopState } from '../../shared/desktop-state';
import { CONTRAST, followDesktop, GNOME_MAGNIFIER, runLines, settingsOn } from './linux-desktop';

const CHANGED = '/org/freedesktop/portal/desktop: org.freedesktop.portal.Settings.SettingChanged ';

describe('the desktop settings Chromium does not pass on (A11Y-06.3, A11Y-07.3, P-131)', () => {
    it('reads the portal’s contrast from an answer and from a change', () => {
        expect(CONTRAST.parse('(<<uint32 1>>,)')).toBe(true);
        expect(CONTRAST.parse('(<<uint32 0>>,)')).toBe(false);
        expect(CONTRAST.parse(`${CHANGED}('org.freedesktop.appearance', 'contrast', <uint32 1>)`)).toBe(true);
        expect(CONTRAST.parse(`${CHANGED}('org.freedesktop.appearance', 'color-scheme', <uint32 1>)`)).toBeUndefined();
        expect(CONTRAST.parse('The name org.freedesktop.portal.Desktop is owned by :1.23')).toBeUndefined();
    });

    it('reads whether GNOME Magnifier is on', () => {
        expect(GNOME_MAGNIFIER.parse('true')).toBe(true);
        expect(GNOME_MAGNIFIER.parse('screen-magnifier-enabled: false')).toBe(false);
        expect(GNOME_MAGNIFIER.parse('No such schema')).toBeUndefined();
    });

    it('follows GNOME’s own setting on GNOME only, and nothing off Linux', () => {
        expect(settingsOn('linux', { XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' })).toEqual([CONTRAST, GNOME_MAGNIFIER]);
        expect(settingsOn('linux', { XDG_CURRENT_DESKTOP: 'KDE' })).toEqual([CONTRAST]);
        expect(settingsOn('darwin', {})).toEqual([]);
        expect(settingsOn('win32', {})).toEqual([]);
    });

    it('says what changed, once for each change', () => {
        const listeners = new Map<string, (line: string) => void>();
        const states: DesktopState[] = [];
        followDesktop(
            [CONTRAST, GNOME_MAGNIFIER],
            (state) => states.push(state),
            (command, onLine) => listeners.set(command.slice(0, 2).join(' '), onLine),
        );
        listeners.get('gsettings get')?.('false');
        listeners.get('gsettings monitor')?.('screen-magnifier-enabled: true');
        listeners.get('gdbus call')?.('(<<uint32 1>>,)');
        listeners.get('gdbus monitor')?.(`${CHANGED}('org.freedesktop.appearance', 'contrast', <uint32 1>)`);
        expect(states).toEqual([
            { highContrast: false, magnifier: true },
            { highContrast: true, magnifier: true },
        ]);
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
