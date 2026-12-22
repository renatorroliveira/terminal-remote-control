import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared/settings';
import { helpKeys } from './compose-workspace';

describe('the terminal hint names the accessibility help shortcut in force (A11Y-10.1)', () => {
    it.each([
        ['mac', 'Option F1'],
        ['windows', 'Alt F1'],
        ['linux', 'Ctrl Shift F1'],
    ] as const)('says the default on %s', (platform, keys) => {
        expect(helpKeys({ platform, settings: () => DEFAULT_SETTINGS })).toBe(keys);
    });

    it("says the user's own shortcut once they change it", () => {
        const settings = { ...DEFAULT_SETTINGS, shortcuts: { 'help.accessibility': 'Ctrl+Shift+H' } };
        expect(helpKeys({ platform: 'linux', settings: () => settings })).toBe('Ctrl Shift H');
    });
});
