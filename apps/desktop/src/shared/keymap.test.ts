import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    bindingProblem,
    type Chord,
    chordFromKey,
    DEFAULT_KEYMAP,
    defaultKeymap,
    displayChord,
    formatChord,
    type KeyInput,
    type KeymapPlatform,
    keymapPlatformOf,
    LINUX_KEYMAP,
    menuAccelerator,
    parseChord,
    resolveKeymap,
    type TypedScript,
    typedScript,
    WINDOWS_KEYMAP,
} from './keymap';
import { LAYOUT_CODES, LAYOUTS } from './keymap-layouts.fixture';

function key(code: string, modifiers: Partial<KeyInput> = {}): KeyInput {
    return { key: '', code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers };
}

function chord(text: string) {
    const parsed = parseChord(text);
    if (parsed === undefined) {
        throw new Error(`not a chord: ${text}`);
    }
    return parsed;
}

describe('keymap chords', () => {
    it('parses any modifier order and spelling, and formats in the macOS order', () => {
        expect(formatChord(chord('cmd+shift+p'))).toBe('Shift+Cmd+P');
        expect(formatChord(chord('Command+Control+S'))).toBe('Ctrl+Cmd+S');
        expect(formatChord(chord('Alt+F1'))).toBe('Option+F1');
        expect(parseChord('Cmd+')).toBeUndefined();
        expect(parseChord('Hyper+P')).toBeUndefined();
        expect(parseChord('Cmd+Shift+Banana')).toBeUndefined();
    });

    it('reads a key press that tells no character by where the key is', () => {
        expect(formatChord(chordFromKey(key('KeyP', { metaKey: true, shiftKey: true })) ?? chord('F1'))).toBe(
            'Shift+Cmd+P',
        );
        expect(formatChord(chordFromKey(key('F6', { metaKey: true })) ?? chord('F1'))).toBe('Cmd+F6');
        expect(formatChord(chordFromKey(key('BracketLeft', { ctrlKey: true })) ?? chord('F1'))).toBe('Ctrl+[');
        expect(chordFromKey(key('ShiftLeft', { shiftKey: true }))).toBeUndefined();
    });

    it('reads no chord from a key it has no name for', () => {
        expect(chordFromKey(key('IntlBackslash', { key: '<', ctrlKey: true }))).toBeUndefined();
        expect(chordFromKey(key('NumpadSubtract', { key: '-', ctrlKey: true }))).toBeUndefined();
        expect(chordFromKey(key('ControlLeft', { key: 'Control', ctrlKey: true }))).toBeUndefined();
    });

    it('shows a menu shortcut only for Command chords, which never reach the terminal', () => {
        expect(menuAccelerator(chord('Shift+Cmd+P'))).toBe('Shift+Command+P');
        expect(menuAccelerator(chord('Ctrl+Cmd+S'))).toBe('Control+Command+S');
        expect(menuAccelerator(chord('Option+F1'))).toBeUndefined();
        expect(menuAccelerator(chord('F6'))).toBeUndefined();
    });
});

/** The layout's keys, by place: what each types by itself and with Shift, or `Dead`. */
function layoutKeys(name: string): ReadonlyMap<string, readonly [string, string]> {
    const [alone, shifted] = (LAYOUTS[name] ?? ['', '']).map((row) =>
        row.split(' ').map((key) => (key === '␀' ? 'Dead' : key)),
    );
    return new Map(LAYOUT_CODES.map((code, index) => [code, [alone?.[index] ?? '', shifted?.[index] ?? '']] as const));
}

/** The layout as the system tells it to a page, without its dead keys. */
function layoutMap(name: string): ReadonlyMap<string, string> {
    return new Map(
        [...layoutKeys(name)].flatMap(([code, [alone]]) => (alone === 'Dead' ? [] : [[code, alone] as const])),
    );
}

/** The modifiers held, and the script typed before. */
type Modifiers = Partial<Omit<KeyInput, 'key' | 'code'>> & { readonly typing?: TypedScript | undefined };

/** The chord of a key pressed on a layout, while the system tells of `told`, or of the layout itself. */
function press(layout: string, code: string, modifiers: Modifiers, told = layoutMap(layout)): string {
    const [alone = '', shifted = ''] = layoutKeys(layout).get(code) ?? [];
    // macOS' Option types other characters, which tell nothing.
    const types = modifiers.altKey === true ? '√' : modifiers.shiftKey === true ? shifted : alone;
    const { typing, ...held } = modifiers;
    const pressed = chordFromKey(key(code, { key: types, ...held }), told, typing);
    return pressed === undefined ? 'none' : formatChord(pressed);
}

/** The default shortcuts with a character that no key of the layout gives. */
function defaultsWithoutKey(platform: KeymapPlatform, layout: string, told: ReadonlyMap<string, string>): string[] {
    return Object.values(defaultKeymap(platform)).filter((text) => {
        const { ctrl, option, shift, cmd, key: wanted } = chord(text);
        const modifiers = { ctrlKey: ctrl, altKey: option, shiftKey: shift, metaKey: cmd };
        const pressed = LAYOUT_CODES.map((code) => press(layout, code, modifiers, told));
        return wanted.length === 1 && !pressed.includes(formatChord(chord(text)));
    });
}

const LAYOUT_NAMES = Object.keys(LAYOUTS);
const OTHER_SCRIPTS = ['Russian', 'Bulgarian', 'Greek', 'Hebrew', 'Arabic', 'Persian', 'Hindi', 'Thai', 'Korean'];

describe('shortcuts on the user’s keyboard layout (docs/design/keymap.md, rule 8)', () => {
    const cases = (['mac', 'windows', 'linux'] as const).flatMap((platform) => [
        ...LAYOUT_NAMES.map((layout) => ({ platform, layout, told: layout })),
        // The system tells of the user's Latin layout while another script is in use.
        ...OTHER_SCRIPTS.map((layout) => ({ platform, layout, told: 'US' })),
    ]);

    it.each(cases)(
        'has a key for each default on $platform with $layout, told of $told',
        ({ platform, layout, told }) => {
            // Turkish has = and + only with Shift, and types the minus sign in the place of =.
            const missing = layout === 'Turkish' ? [platform === 'mac' ? 'Cmd+=' : 'Ctrl+='] : [];
            expect(defaultsWithoutKey(platform, layout, layoutMap(told))).toEqual(missing);
        },
    );

    it.each(LAYOUT_NAMES)('never takes a key for a letter that another key of the layout types: %s', (layout) => {
        for (const [code, [alone]] of layoutKeys(layout)) {
            for (const modifiers of [
                { metaKey: true },
                { metaKey: true, shiftKey: true },
                { metaKey: true, altKey: true },
            ]) {
                const letter = /[A-Z]$/.exec(press(layout, code, modifiers))?.[0];
                const elsewhere = [...layoutMap(layout).values()].some((types) => types.toUpperCase() === letter);
                expect(letter === undefined || alone.toUpperCase() === letter || !elsewhere, `${code} ${letter}`).toBe(
                    true,
                );
            }
        }
    });

    it.each(LAYOUT_NAMES)('leaves Control with the digit row to the shell, whatever marks are there: %s', (layout) => {
        for (const digit of '0123456789') {
            expect(press(layout, `Digit${digit}`, { ctrlKey: true })).toBe(`Ctrl+${digit}`);
        }
    });

    it('is by place on a US keyboard, with any modifiers', () => {
        for (const code of LAYOUT_CODES) {
            const place = chordFromKey(key(code, { metaKey: true }));
            for (const shiftKey of [false, true]) {
                for (const altKey of [false, true]) {
                    const expected = { ...place, shift: shiftKey, option: altKey } as Chord;
                    expect(press('US', code, { metaKey: true, shiftKey, altKey })).toBe(formatChord(expected));
                }
            }
        }
    });

    it.each([
        { layout: 'French AZERTY', types: 'a', code: 'KeyQ', chord: 'Cmd+A' },
        { layout: 'French AZERTY', types: 'm', code: 'Semicolon', chord: 'Cmd+M' },
        { layout: 'French AZERTY', types: 'the comma', code: 'KeyM', chord: 'Cmd+,' },
        { layout: 'French AZERTY', types: 'à and 0', code: 'Digit0', chord: 'Cmd+0' },
        // The letter K, which clears the scrollback, is where V was, and T, a new session, where K was.
        { layout: 'Dvorak', types: 't', code: 'KeyK', chord: 'Cmd+T' },
        { layout: 'Dvorak', types: 'k', code: 'KeyV', chord: 'Cmd+K' },
        { layout: 'German', types: 'z', code: 'KeyY', chord: 'Cmd+Z' },
        { layout: 'German', types: 'the minus sign', code: 'Slash', chord: 'Cmd+-' },
        // No key types = by itself there; the key in its place types a backslash, or the minus sign.
        { layout: 'Norwegian', types: 'a backslash', code: 'Equal', chord: 'Cmd+=' },
        { layout: 'Norwegian', types: 'the plus sign', code: 'Minus', chord: 'Cmd+=' },
        // A mark the key types counts before the US key in its place, also for a shortcut that then has no key.
        { layout: 'Icelandic', types: 'the minus sign', code: 'Equal', chord: 'Cmd+-' },
        { layout: 'Icelandic', types: 'the plus sign', code: 'Backslash', chord: 'Cmd+=' },
        { layout: 'Turkish', types: 'the minus sign', code: 'Equal', chord: 'Cmd+-' },
        { layout: 'German', types: 'the plus sign', code: 'BracketRight', chord: 'Cmd+=' },
        { layout: 'German', types: 'ü', code: 'BracketLeft', chord: 'Cmd+[' },
        { layout: 'Turkish', types: 'an i with a dot', code: 'Quote', chord: 'Cmd+I' },
        { layout: 'Russian', types: 'з', code: 'KeyP', chord: 'Cmd+P' },
        { layout: 'Hebrew', types: 'an apostrophe', code: 'KeyW', chord: 'Cmd+W' },
    ])('goes by what the key types: $types on $layout is $chord', ({ layout, code, chord: expected }) => {
        expect(press(layout, code, { metaKey: true })).toBe(expected);
    });

    it('takes the letter of the user’s Latin layout where another script is in use', () => {
        expect(press('Arabic', 'KeyQ', { ctrlKey: true, shiftKey: true }, layoutMap('French AZERTY'))).toBe(
            'Ctrl+Shift+A',
        );
        expect(press('Arabic', 'KeyP', { ctrlKey: true, shiftKey: true }, layoutMap('US'))).toBe('Ctrl+Shift+P');
    });

    it('takes a mark the key types before the letter that another Latin layout has there', () => {
        // Linux tells of the first Latin layout the user has, not of the one in use.
        expect(press('French AZERTY', 'KeyM', { ctrlKey: true }, layoutMap('US'))).toBe('Ctrl+,');
        expect(press('Dvorak', 'KeyW', { ctrlKey: true }, layoutMap('US'))).toBe('Ctrl+,');
        expect(press('Dvorak', 'KeyW', { ctrlKey: true, shiftKey: true }, layoutMap('Dvorak'))).toBe('Ctrl+Shift+,');
    });

    it('keeps Shift with the plus key of German for the bracket in its place', () => {
        expect(press('German', 'BracketRight', { metaKey: true, shiftKey: true })).toBe('Shift+Cmd+]');
    });

    it.each([
        // Linux tells of the first layout. These keys type a mark, so they are not the letter that layout has there.
        { inUse: 'US', first: 'Dvorak', code: 'Comma', shiftKey: true, chord: 'Ctrl+Shift+,' },
        { inUse: 'Dvorak', first: 'US', code: 'KeyW', shiftKey: true, chord: 'none' },
        { inUse: 'Dvorak', first: 'US', code: 'KeyQ', shiftKey: false, chord: "Ctrl+'" },
        { inUse: 'French AZERTY', first: 'US', code: 'KeyM', shiftKey: true, chord: 'none' },
        { inUse: 'US', first: 'French AZERTY', code: 'Semicolon', shiftKey: true, chord: 'Ctrl+Shift+;' },
    ])('takes no letter of another Latin layout: $inUse in use, $first told, $code', (given) => {
        const { inUse, first, code, shiftKey, chord: expected } = given;
        expect(press(inUse, code, { ctrlKey: true, shiftKey, typing: 'latin' }, layoutMap(first))).toBe(expected);
    });

    it('takes the letter of the user’s Latin layout for a key that types a mark in another script', () => {
        const ctrlShift = { ctrlKey: true, shiftKey: true };
        for (const typing of ['other', undefined] as const) {
            expect(press('Arabic', 'KeyL', { ...ctrlShift, typing }, layoutMap('US'))).toBe('Ctrl+Shift+L');
            expect(press('Hebrew', 'KeyW', { ctrlKey: true, typing }, layoutMap('US'))).toBe('Ctrl+W');
        }
    });

    it.each(OTHER_SCRIPTS)('has a key for each default just after a switch from Latin typing: %s', (layout) => {
        // Only a key that types an ASCII mark could be one of another Latin layout, until a letter tells.
        const shift = { ctrlKey: true, shiftKey: true };
        const dead = 'TWFPSKOG'.split('').filter((letter) => {
            const code = `Key${letter}`;
            const types = layoutKeys(layout).get(code)?.[1] ?? '';
            const pressed = press(layout, code, { ...shift, typing: 'latin' }, layoutMap('US'));
            return !/^[!-/:-@[-`{-~]$/.test(types) && pressed !== `Ctrl+Shift+${letter}`;
        });
        expect(dead).toEqual([]);
    });

    it('takes it too where another script types Latin capitals with Shift, as Hebrew does', () => {
        const ctrlShift = { ctrlKey: true, shiftKey: true, typing: 'other' } as const;
        expect(press('Hebrew', 'KeyQ', ctrlShift, layoutMap('French AZERTY'))).toBe('Ctrl+Shift+A');
        // A third layout, Dvorak, came into use since: its T is where K is on the first.
        expect(press('Dvorak', 'KeyK', ctrlShift, layoutMap('US'))).toBe('Ctrl+Shift+T');
    });

    it('leaves Control with the backslash key to the shell, also where that is the key of =', () => {
        expect(press('Norwegian', 'Equal', { ctrlKey: true })).toBe('Ctrl+\\');
        expect(press('Norwegian', 'Equal', { metaKey: true })).toBe('Cmd+=');
        expect(press('Norwegian', 'Minus', { ctrlKey: true })).toBe('Ctrl+=');
    });

    it('goes by what the press tells while the system tells of no layout', () => {
        const none = new Map<string, string>();
        expect(press('French AZERTY', 'KeyQ', { metaKey: true }, none)).toBe('Cmd+A');
        expect(press('French AZERTY', 'KeyM', { metaKey: true, shiftKey: true }, none)).toBe('none');
        expect(press('Russian', 'KeyP', { metaKey: true, shiftKey: true }, none)).toBe('Shift+Cmd+P');
        expect(press('US', 'KeyR', { metaKey: true, altKey: true }, none)).toBe('Option+Cmd+R');
    });
});

describe('typedScript: which script the layout in use types', () => {
    it.each([
        { types: 'a', script: 'latin' },
        { types: 'é', script: 'latin' },
        { types: 'ф', script: 'other' },
        { types: 'ש', script: 'other' },
        { types: 'ก', script: 'other' },
        // Hebrew types these with Shift or Caps Lock; marks and digits are on every layout.
        { types: 'A', script: undefined },
        { types: '/', script: undefined },
        { types: '²', script: undefined },
        { types: 'µ', script: undefined },
        { types: 'Enter', script: undefined },
        { types: 'Dead', script: undefined },
    ])('$types tells $script', ({ types, script }) => {
        expect(typedScript(key('KeyA', { key: types }))).toBe(script);
    });

    it('learns nothing from shortcuts, whose keys some systems report otherwise', () => {
        for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
            expect(typedScript(key('KeyA', { key: 'a', [modifier]: true }))).toBeUndefined();
        }
    });
});

describe('bindingProblem: the A11Y-05.5 and A11Y-05.6 rules', () => {
    it('needs Control, Option or Command, or a function key', () => {
        expect(bindingProblem(chord('Shift+P'))).toBe('no-modifier');
        expect(bindingProblem(chord('F6'))).toBeUndefined();
        expect(bindingProblem(chord('Shift+F6'))).toBeUndefined();
    });

    it('leaves control codes, Option typing and VoiceOver to their owners', () => {
        expect(bindingProblem(chord('Ctrl+M'))).toBe('control-code');
        expect(bindingProblem(chord('Ctrl+['))).toBe('control-code');
        expect(bindingProblem(chord('Ctrl+Shift+Space'))).toBe('control-code');
        expect(bindingProblem(chord('Option+E'))).toBe('option-types');
        expect(bindingProblem(chord('Option+Left'))).toBe('option-types');
        expect(bindingProblem(chord('Ctrl+Option+Right'))).toBe('screen-reader');
    });

    it('refuses chords macOS or the app menus already own', () => {
        expect(bindingProblem(chord('Cmd+Tab'))).toBe('reserved');
        expect(bindingProblem(chord('Cmd+F5'))).toBe('reserved');
        expect(bindingProblem(chord('Ctrl+F6'))).toBe('reserved');
        expect(bindingProblem(chord('Cmd+C'))).toBe('reserved');
        expect(bindingProblem(chord('Ctrl+Cmd+F'))).toBe('reserved');
        expect(bindingProblem(chord('Shift+Cmd+4'))).toBe('reserved');
        expect(bindingProblem(chord('Ctrl+Cmd+='))).toBe('reserved');
        expect(bindingProblem(chord('Option+Cmd+='))).toBe('reserved');
    });

    it('leaves Command+=, Command+- and Command+0 to the terminal text size (A11Y-07.4)', () => {
        expect(bindingProblem(chord('Cmd+='))).toBeUndefined();
        expect(resolveKeymap({}).chordFor('terminal.zoomIn')).toEqual(chord('Cmd+='));
        expect(resolveKeymap({}).chordFor('terminal.zoomOut')).toEqual(chord('Cmd+-'));
        expect(resolveKeymap({}).chordFor('terminal.zoomReset')).toEqual(chord('Cmd+0'));
    });
});

describe('resolveKeymap: defaults plus the user’s bindings', () => {
    it('gives every default its chord, and the defaults break no rule', () => {
        const keymap = resolveKeymap({});
        expect(keymap.refused).toEqual([]);
        expect(keymap.commandFor(chord('Cmd+F6'))).toBe('region.next');
        expect(keymap.chordFor('palette.show')).toEqual(chord('Shift+Cmd+P'));
        expect(keymap.chordFor('help.userGuide')).toBeUndefined();
    });

    it('applies a valid rebinding and refuses a broken or duplicate one, keeping the default', () => {
        const keymap = resolveKeymap({
            'region.next': 'F6',
            'palette.show': 'Ctrl+P',
            'sidebar.toggle': 'Shift+Cmd+M',
            'help.userGuide': 'nonsense',
        });
        expect(keymap.commandFor(chord('F6'))).toBe('region.next');
        expect(keymap.commandFor(chord('Cmd+F6'))).toBeUndefined();
        expect(keymap.chordFor('palette.show')).toEqual(chord('Shift+Cmd+P'));
        expect(keymap.chordFor('sidebar.toggle')).toEqual(chord('Ctrl+Cmd+S'));
        expect(keymap.refused).toEqual([
            { command: 'palette.show', binding: 'Ctrl+P', problem: 'control-code' },
            { command: 'sidebar.toggle', binding: 'Shift+Cmd+M', problem: 'duplicate' },
            { command: 'help.userGuide', binding: 'nonsense', problem: 'unreadable' },
        ]);
    });

    it('adds plain F6 and Shift+F6 for the regions when asked, unless a command took them (A11Y-05.2)', () => {
        const plain = resolveKeymap({}, { plainF6: true });
        expect(plain.commandFor(chord('F6'))).toBe('region.next');
        expect(plain.commandFor(chord('Shift+F6'))).toBe('region.previous');
        expect(plain.chordFor('region.next')).toEqual(chord('Cmd+F6'));
        expect(resolveKeymap({}).commandFor(chord('F6'))).toBeUndefined();
        const taken = resolveKeymap({ 'review.toggle': 'F6' }, { plainF6: true });
        expect(taken.commandFor(chord('F6'))).toBe('review.toggle');
        expect(taken.commandFor(chord('Shift+F6'))).toBe('region.previous');
    });

    it('matches the defaults docs/design/keymap.md documents', () => {
        const design = readFileSync(join(import.meta.dirname, '../../../../docs/design/keymap.md'), 'utf8');
        for (const binding of Object.values(DEFAULT_KEYMAP)) {
            const words = formatChord(chord(binding)).replace('Ctrl', 'Control').replace('Cmd', 'Command').split('+');
            const documented = [words.slice(0, -1).sort(), words.at(-1)];
            const rows = [...design.matchAll(/\| ([A-Za-z+0-9[\]=,-]+) +\|/g)].map((match) => {
                const parts = (match[1] ?? '').split('+');
                return [parts.slice(0, -1).sort(), parts.at(-1)];
            });
            expect(rows).toContainEqual(documented);
        }
    });
});

describe('the Windows keymap (D-67, P-93)', () => {
    const windows = 'windows' as const;

    it('resolves every Windows default with no refusal or duplicate', () => {
        const keymap = resolveKeymap({}, { platform: windows });
        expect(keymap.refused).toEqual([]);
        expect(keymap.platform).toBe(windows);
        for (const [command, binding] of Object.entries(WINDOWS_KEYMAP)) {
            expect(bindingProblem(chord(binding), windows), binding).toBeUndefined();
            expect(keymap.chordFor(command as keyof typeof WINDOWS_KEYMAP)).toEqual(chord(binding));
        }
        expect(defaultKeymap(windows)).toBe(WINDOWS_KEYMAP);
        expect(keymapPlatformOf('win32')).toBe(windows);
        expect(keymapPlatformOf('darwin')).toBe('mac');
    });

    it("leaves the shell's control codes, Meta, AltGr, the Windows key and Windows' own keys to their owners", () => {
        const problem = (text: string) => bindingProblem(chord(text), windows);
        expect(problem('Ctrl+R')).toBe('control-code');
        expect(problem('Ctrl+Shift+-')).toBe('control-code');
        expect(problem('Ctrl+Shift+2')).toBe('control-code');
        expect(problem('Alt+B')).toBe('option-types');
        expect(problem('Ctrl+Alt+Enter')).toBe('control-alt');
        expect(problem('Cmd+E')).toBe('reserved');
        expect(problem('Alt+F4')).toBe('reserved');
        expect(problem('Alt+Space')).toBe('reserved');
        expect(problem('Ctrl+Shift+C')).toBe('reserved');
        expect(problem('Shift+K')).toBe('no-modifier');
        expect(problem('Ctrl+Shift+R')).toBeUndefined();
        expect(problem('Alt+Up')).toBeUndefined();
    });

    it('names keys the Windows way, and shows menu shortcuts only for Control chords with a printable key', () => {
        expect(displayChord(chord('Option+Shift+F2'), windows)).toBe('Alt+Shift+F2');
        expect(displayChord(chord('Option+Shift+F2'), 'mac')).toBe('Option+Shift+F2');
        expect(menuAccelerator(chord('Ctrl+Shift+T'), windows)).toBe('Control+Shift+T');
        expect(menuAccelerator(chord('Ctrl+,'), windows)).toBe('Control+,');
        expect(menuAccelerator(chord('Ctrl+Up'), windows)).toBeUndefined();
        expect(menuAccelerator(chord('Ctrl+F6'), windows)).toBeUndefined();
        expect(menuAccelerator(chord('Option+F1'), windows)).toBeUndefined();
    });

    it('matches the Windows defaults docs/design/keymap.md documents', () => {
        const design = readFileSync(join(import.meta.dirname, '../../../../docs/design/keymap.md'), 'utf8');
        const section = design.slice(design.indexOf('## Windows defaults'), design.indexOf('## Linux rules'));
        const rows = [...section.matchAll(/\| ([A-Za-z+0-9[\]=,-]+) +\|/g)].map((match) => match[1]);
        for (const binding of Object.values(WINDOWS_KEYMAP)) {
            expect(rows).toContain(displayChord(chord(binding), windows));
        }
    });
});

describe('the Linux keymap (US-7.1.3, P-126)', () => {
    const linux = 'linux' as const;

    it('resolves every Linux default with no refusal or duplicate', () => {
        const keymap = resolveKeymap({}, { platform: linux });
        expect(keymap.refused).toEqual([]);
        expect(keymap.platform).toBe(linux);
        for (const [command, binding] of Object.entries(LINUX_KEYMAP)) {
            expect(bindingProblem(chord(binding), linux), binding).toBeUndefined();
            expect(keymap.chordFor(command as keyof typeof LINUX_KEYMAP)).toEqual(chord(binding));
        }
        expect(defaultKeymap(linux)).toBe(LINUX_KEYMAP);
        expect(keymapPlatformOf('linux')).toBe(linux);
    });

    it("differs from Windows' keymap only where GNOME and KDE take the key", () => {
        const { 'help.accessibility': help, 'review.toggle': review, ...shared } = LINUX_KEYMAP;
        const { 'help.accessibility': _help, 'review.toggle': _review, ...windows } = WINDOWS_KEYMAP;
        expect([help, review]).toEqual(['Ctrl+Shift+F1', 'Ctrl+Shift+F2']);
        expect(shared).toEqual(windows);
    });

    it.each([
        'Alt+F1',
        'Alt+F2',
        'Alt+F3',
        'Alt+F4',
        'Alt+F5',
        'Alt+F6',
        'Alt+F7',
        'Alt+F8',
        'Alt+F10',
        'Alt+Space',
        'Alt+Tab',
        'Alt+Shift+Tab',
        'Alt+Escape',
        'Ctrl+F1',
        'Ctrl+F4',
        'Ctrl+F7',
        'Ctrl+F12',
        'Shift+F10',
        'Ctrl+Shift+C',
        'Ctrl+Shift+V',
        'Ctrl+Shift+U',
        'Cmd+E',
    ])('refuses %s, which GNOME, KDE or the input method owns', (text) => {
        expect(['reserved', 'option-types']).toContain(bindingProblem(chord(text), linux));
    });

    it("leaves the shell's control codes and Meta to it, and Ctrl+Alt to the desktop", () => {
        expect(bindingProblem(chord('Ctrl+R'), linux)).toBe('control-code');
        expect(bindingProblem(chord('Alt+B'), linux)).toBe('option-types');
        expect(bindingProblem(chord('Ctrl+Alt+Up'), linux)).toBe('control-alt');
        expect(displayChord(chord('Option+Shift+F9'), linux)).toBe('Alt+Shift+F9');
        expect(menuAccelerator(chord('Ctrl+Shift+T'), linux)).toBe('Control+Shift+T');
    });

    it('matches the Linux defaults docs/design/keymap.md documents', () => {
        const design = readFileSync(join(import.meta.dirname, '../../../../docs/design/keymap.md'), 'utf8');
        const section = design.slice(design.indexOf('## Linux defaults'));
        const rows = [...section.matchAll(/\| ([A-Za-z+0-9[\]=,-]+) +\|/g)].map((match) => match[1]);
        for (const command of ['help.accessibility', 'review.toggle'] as const) {
            expect(rows).toContain(displayChord(chord(LINUX_KEYMAP[command] ?? ''), linux));
        }
    });
});
