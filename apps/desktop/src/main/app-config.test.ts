import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMAND_IDS } from '../shared/keymap';
import { AppConfigFile, DEFAULT_APP_CONFIG, settingsOf } from './app-config';

/** The settings-page defaults every config holds beside the fields a test checks (A11Y-10.3). */
const SETTINGS_DEFAULTS = {
    verbosity: 'detailed',
    hints: true,
    floodThreshold: 20,
    minimumContrast: 4.5,
    tabFocusMode: false,
    scrollbackLines: 10_000,
    stopGraceSeconds: 5,
    autoClose: true,
    pasteConfirmation: true,
    newSessionFolder: 'home',
    shortcuts: {},
    plainF6: false,
    ctrlCCopies: false,
    audioCues: false,
    audioVolume: 50,
    announceFailedCommands: true,
    commandSucceededCue: false,
    commandFailedCue: true,
    longCommandSeconds: 10,
    announceBackgroundBell: true,
    notifyBackgroundBell: false,
    announceBackgroundEnd: true,
    notifyBackgroundEnd: false,
    announceBackgroundCommand: true,
    notifyBackgroundCommand: false,
};

function home(): string {
    return mkdtempSync(join(tmpdir(), 'trc-home-'));
}

describe('AppConfigFile: config.json in the TRC home (P-18)', () => {
    it('defaults to Midnight and a 400 px sidebar, and keeps what the user changes', async () => {
        const directory = home();
        const config = new AppConfigFile(directory);
        const defaults = {
            ...SETTINGS_DEFAULTS,
            theme: 'midnight',
            sidebarWidth: 400,
            sidebarCollapsed: false,
            screenReaderMode: 'auto',
            quitNoticeShown: false,
            terminalZoom: 100,
            terminalAppearance: {
                lineHeight: 1,
                letterSpacing: 0,
                cursorStyle: 'block',
                cursorWidth: 2,
                cursorBlink: false,
            },
        };
        expect(await config.read()).toEqual(defaults);
        expect(DEFAULT_APP_CONFIG).toEqual(defaults);
        await config.update({ theme: 'system' });
        await config.update({ sidebarWidth: 520 });
        await config.update({ sidebarCollapsed: true });
        await config.update({ screenReaderMode: 'on' });
        await config.update({ terminalZoom: 150 });
        const changed = {
            ...SETTINGS_DEFAULTS,
            theme: 'system',
            sidebarWidth: 520,
            sidebarCollapsed: true,
            screenReaderMode: 'on',
            quitNoticeShown: false,
            terminalZoom: 150,
            terminalAppearance: {
                lineHeight: 1,
                letterSpacing: 0,
                cursorStyle: 'block',
                cursorWidth: 2,
                cursorBlink: false,
            },
        };
        expect(await new AppConfigFile(directory).read()).toEqual(changed);
        expect(JSON.parse(readFileSync(join(directory, 'config.json'), 'utf8'))).toEqual(changed);
    });
});

describe('AppConfigFile: values it cannot use', () => {
    it('falls back to the default of each field it cannot use, and keeps the others', async () => {
        const directory = home();
        writeFileSync(
            join(directory, 'config.json'),
            JSON.stringify({
                theme: 'neon',
                sidebarWidth: 640,
                sidebarCollapsed: 'yes',
                screenReaderMode: 'loud',
                terminalZoom: 250,
                terminalAppearance: { lineHeight: 1.5, letterSpacing: 99, cursorStyle: 'beam', cursorBlink: true },
            }),
        );
        expect(await new AppConfigFile(directory).read()).toEqual({
            ...SETTINGS_DEFAULTS,
            theme: 'midnight',
            sidebarWidth: 640,
            sidebarCollapsed: false,
            screenReaderMode: 'auto',
            quitNoticeShown: false,
            terminalZoom: 100,
            terminalAppearance: expect.objectContaining({ cursorStyle: 'block' }),
        });
        writeFileSync(join(directory, 'config.json'), JSON.stringify({ theme: 'dark', sidebarWidth: 9000 }));
        expect(await new AppConfigFile(directory).read()).toEqual({
            ...SETTINGS_DEFAULTS,
            theme: 'dark',
            sidebarWidth: 400,
            sidebarCollapsed: false,
            screenReaderMode: 'auto',
            quitNoticeShown: false,
            terminalZoom: 100,
            terminalAppearance: expect.objectContaining({ cursorStyle: 'block' }),
        });
    });
});

describe('AppConfigFile: a file with something it does not know (P-18, A11Y-05.7)', () => {
    const [command = 'app.settings', other = 'app.quit'] = COMMAND_IDS;

    it('keeps the user’s other shortcuts when one names a command this version does not have', async () => {
        const directory = home();
        const shortcuts = { [command]: 'Ctrl+Shift+1', 'later.command': 'Ctrl+Shift+2', [other]: 7 };
        const text = JSON.stringify({ theme: 'dark', shortcuts });
        writeFileSync(join(directory, 'config.json'), text);
        const config = new AppConfigFile(directory);
        expect((await config.read()).shortcuts).toEqual({ [command]: 'Ctrl+Shift+1' });
        await config.update({ sidebarWidth: 300 });
        expect(await new AppConfigFile(directory).read()).toMatchObject({
            theme: 'dark',
            sidebarWidth: 300,
            shortcuts: { [command]: 'Ctrl+Shift+1' },
        });
        expect(readFileSync(join(directory, 'config.unusable-1.json'), 'utf8')).toBe(text);
    });

    it('keeps no copy of a file that only lacks fields, or has fields of a later version', async () => {
        const directory = home();
        const terminalAppearance = { cursorBlink: true, later: 1 };
        writeFileSync(join(directory, 'config.json'), JSON.stringify({ theme: 'dark', later: {}, terminalAppearance }));
        await new AppConfigFile(directory).update({ sidebarWidth: 300 });
        expect(await new AppConfigFile(directory).read()).toMatchObject({
            theme: 'dark',
            sidebarWidth: 300,
            terminalAppearance: { cursorBlink: true, cursorStyle: 'block' },
        });
        expect(readdirSync(directory)).toEqual(['config.json']);
    });
});

describe('AppConfigFile: updates', () => {
    it('applies concurrent updates one after the other', async () => {
        const config = new AppConfigFile(home());
        await Promise.all([config.update({ theme: 'light' }), config.update({ sidebarWidth: 300 })]);
        expect(await config.read()).toEqual({
            ...SETTINGS_DEFAULTS,
            theme: 'light',
            sidebarWidth: 300,
            sidebarCollapsed: false,
            screenReaderMode: 'auto',
            quitNoticeShown: false,
            terminalZoom: 100,
            terminalAppearance: expect.objectContaining({ cursorStyle: 'block' }),
        });
    });
});

describe('AppConfigFile: terminal appearance (A11Y-07.6, A11Y-07.8, A11Y-08.1)', () => {
    it('keeps each appearance setting it can use and falls back field by field', async () => {
        const directory = home();
        writeFileSync(
            join(directory, 'config.json'),
            JSON.stringify({
                terminalAppearance: { lineHeight: 1.5, letterSpacing: 99, cursorStyle: 'beam', cursorBlink: true },
            }),
        );
        expect((await new AppConfigFile(directory).read()).terminalAppearance).toEqual({
            lineHeight: 1.5,
            letterSpacing: 0,
            cursorStyle: 'block',
            cursorWidth: 2,
            cursorBlink: true,
        });
    });
});

describe('AppConfigFile: the settings page’s settings (A11Y-10.3)', () => {
    it('keeps each setting it can use and falls back to the default of the others', async () => {
        const directory = home();
        writeFileSync(
            join(directory, 'config.json'),
            JSON.stringify({
                verbosity: 'brief',
                hints: 'no',
                floodThreshold: 4,
                minimumContrast: 7,
                tabFocusMode: true,
                scrollbackLines: 100_001,
                stopGraceSeconds: 30,
                autoClose: false,
                pasteConfirmation: 0,
                newSessionFolder: 'open-session',
            }),
        );
        expect(await new AppConfigFile(directory).read()).toMatchObject({
            verbosity: 'brief',
            hints: true,
            floodThreshold: 20,
            minimumContrast: 7,
            tabFocusMode: true,
            scrollbackLines: 10_000,
            stopGraceSeconds: 30,
            autoClose: false,
            pasteConfirmation: true,
            newSessionFolder: 'open-session',
        });
    });

    it('gives the settings page its settings and not the layout', () => {
        const settings = settingsOf({ ...DEFAULT_APP_CONFIG, sidebarWidth: 520, floodThreshold: 40 });
        expect(settings).toEqual({
            ...SETTINGS_DEFAULTS,
            floodThreshold: 40,
            theme: 'midnight',
            terminalZoom: 100,
            terminalAppearance: DEFAULT_APP_CONFIG.terminalAppearance,
        });
    });
});
