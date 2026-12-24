import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMAND_IDS } from '../../apps/desktop/src/shared/keymap';
import { GUIDE_PATHS, renderGuide } from './guide';
import { SHORTCUT_GROUPS, shortcutTables, withShortcutTables } from './shortcuts';

describe('the in-app user guide (A11Y-10.4, P-18, P-151)', () => {
    it('is the guide’s pages as committed HTML; run pnpm docs:guide after changing one', () => {
        // Compared as one answer: the difference of two long pages would drown the test's name.
        expect(readFileSync(GUIDE_PATHS.output, 'utf8') === renderGuide()).toBe(true);
    });

    it('has the keymap’s shortcuts on its keyboard page; run pnpm docs:guide after changing the keymap', () => {
        const page = readFileSync(GUIDE_PATHS.keyboard, 'utf8').replaceAll('\r\n', '\n');
        expect(page).toBe(withShortcutTables(page));
    });
});

describe('the shortcut tables', () => {
    it('list every command once', () => {
        const listed = Object.values(SHORTCUT_GROUPS).flat();
        expect([...listed].sort()).toEqual([...COMMAND_IDS].sort());
    });

    it('name each system’s keys, and the signs a screen reader may leave out', () => {
        const tables = shortcutTables();
        expect(tables).toMatch(/\| Review mode +\| Option-F2 +\| Alt\+F2 +\| Ctrl\+Shift\+F2 +\|/);
        expect(tables).toMatch(/\| Next command +\| Option-Command-Down Arrow +\| Ctrl\+Down Arrow +\|/);
        expect(tables).toContain('Shift-Command-] (right bracket)');
        expect(tables).toMatch(/\| User guide +\| None +\| None +\| None +\|/);
    });

    it('need the marks they go between', () => {
        expect(() => withShortcutTables('## All shortcuts\n')).toThrow(/lacks/);
    });
});
