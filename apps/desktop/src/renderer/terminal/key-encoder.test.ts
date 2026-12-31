import { describe, expect, it } from 'vitest';
import { LAYOUT_CODES, LAYOUTS } from '../../shared/keymap-layouts.fixture';
import { type EncoderModes, encodeKey, type KeyInput } from './key-encoder';

const ESC = '\u001b';

function key(name: string, code = '', modifiers: Partial<KeyInput> = {}): KeyInput {
    return { key: name, code, altKey: false, ctrlKey: false, shiftKey: false, metaKey: false, ...modifiers };
}

const normal = { applicationCursorKeys: false, macOptionIsMeta: false, isMac: true, kittyFlags: 0 };
const app = { ...normal, applicationCursorKeys: true };

function bytes(input: KeyInput, modes: EncoderModes = normal): string | undefined {
    const action = encodeKey(input, modes);
    return action.kind === 'send' ? action.bytes : undefined;
}

describe('encodeKey: AltGr and Alt off macOS (D-67)', () => {
    const windows = { ...normal, isMac: false };

    it('leaves a character typed with AltGr to text input', () => {
        expect(encodeKey(key('@', 'KeyQ', { ctrlKey: true, altKey: true }), windows)).toEqual({ kind: 'none' });
        expect(encodeKey(key('€', 'KeyE', { ctrlKey: true, altKey: true }), windows)).toEqual({ kind: 'none' });
        expect(encodeKey(key('{', 'Digit7', { ctrlKey: true, altKey: true }), windows)).toEqual({ kind: 'none' });
        expect(encodeKey(key('\\', 'Minus', { ctrlKey: true, altKey: true }), windows)).toEqual({ kind: 'none' });
        expect(encodeKey(key('~', 'BracketRight', { ctrlKey: true, altKey: true }), windows)).toEqual({ kind: 'none' });
        const altGraph = key('q', 'KeyQ', { ctrlKey: true, altKey: true, altGraph: true });
        expect(encodeKey(altGraph, windows)).toEqual({ kind: 'none' });
    });

    it('still sends Ctrl+Alt+letter as Meta with Control, and Alt+letter as Meta', () => {
        expect(bytes(key('q', 'KeyQ', { ctrlKey: true, altKey: true }), windows)).toBe(`${ESC}\u0011`);
        expect(bytes(key('b', 'KeyB', { altKey: true }), windows)).toBe(`${ESC}b`);
        expect(bytes(key('@', 'KeyQ', { ctrlKey: true, altKey: true }), normal)).toBe('\u0000');
    });

    it('sends Ctrl+Alt with the letter a layout without AltGr names, and with keys that are no letter', () => {
        expect(bytes(key('e', 'KeyF', { ctrlKey: true, altKey: true }), windows)).toBe(`${ESC}\u0005`);
        expect(encodeKey(key('[', 'BracketLeft', { ctrlKey: true, altKey: true }), windows).kind).toBe('send');
    });

    it("keeps Ctrl+Shift+C and Ctrl+Shift+V the app's copy and paste, with the kitty protocol on too (P-86)", () => {
        for (const modes of [windows, { ...windows, kittyFlags: 1 }]) {
            expect(encodeKey(key('C', 'KeyC', { ctrlKey: true, shiftKey: true }), modes)).toEqual({ kind: 'none' });
            expect(encodeKey(key('V', 'KeyV', { ctrlKey: true, shiftKey: true }), modes)).toEqual({ kind: 'none' });
            expect(encodeKey(key('C', 'KeyI', { ctrlKey: true, shiftKey: true }), modes)).toEqual({ kind: 'none' });
            expect(encodeKey(key('С', 'KeyC', { ctrlKey: true, shiftKey: true }), modes)).toEqual({ kind: 'none' });
        }
        const macKitty = { ...normal, kittyFlags: 1 };
        expect(bytes(key('C', 'KeyC', { ctrlKey: true, shiftKey: true }), macKitty)).toBe(`${ESC}[99;6u`);
    });
});

describe('encodeKey on other keyboard layouts (docs/design/keymap.md, rule 8)', () => {
    const linux = { ...normal, isMac: false };
    const kitty = { ...linux, kittyFlags: 1 };
    const ctrl = { ctrlKey: true };

    it.each([
        { layout: 'Norwegian', name: '\\', code: 'Equal', legacy: '\u001c', csi: 92 },
        { layout: 'Norwegian, in its US place', name: "'", code: 'Backslash', legacy: '\u001c', csi: 39 },
        { layout: 'Dvorak', name: '[', code: 'Minus', legacy: ESC, csi: 91 },
        { layout: 'Dvorak', name: ']', code: 'Equal', legacy: '\u001d', csi: 93 },
        { layout: 'German, in its US place', name: 'ü', code: 'BracketLeft', legacy: ESC, csi: 91 },
        { layout: 'AZERTY', name: 'a', code: 'KeyQ', legacy: '\u0001', csi: 97 },
        { layout: 'Dvorak', name: 'c', code: 'KeyI', legacy: '\u0003', csi: 99 },
        { layout: 'Russian', name: 'с', code: 'KeyC', legacy: '\u0003', csi: 99 },
        // The digit row is the digit, whatever mark is there.
        { layout: 'AZERTY', name: '-', code: 'Digit6', legacy: '\u001e', csi: 54 },
        { layout: 'AZERTY', name: '_', code: 'Digit8', legacy: '\u007f', csi: 56 },
    ])('sends Control with the key that types $name on $layout', ({ layout, name, code, legacy, csi }) => {
        const typing = layout === 'Russian' ? ('other' as const) : ('latin' as const);
        expect(bytes(key(name, code, ctrl), { ...linux, typing })).toBe(legacy);
        expect(bytes(key(name, code, ctrl), { ...kitty, typing })).toBe(`${ESC}[${csi};5u`);
    });

    it('takes a mark at the place of a letter for that letter only while no Latin layout is in use', () => {
        // Hebrew has / where Q is, and Dvorak ; where Z is.
        expect(bytes(key('/', 'KeyQ', ctrl), { ...linux, typing: 'other' })).toBe('\u0011');
        expect(bytes(key('/', 'KeyQ', ctrl), linux)).toBe('\u0011');
        expect(encodeKey(key(';', 'KeyZ', ctrl), { ...linux, typing: 'latin' })).toEqual({ kind: 'none' });
        expect(bytes(key(';', 'KeyZ', ctrl), { ...kitty, typing: 'latin' })).toBe(`${ESC}[59;5u`);
        expect(bytes(key('ı', 'KeyI', ctrl), { ...linux, typing: 'latin' })).toBe('\t');
    });

    it('goes by the US place with Shift in the kitty protocol, as Linux may tell of another layout', () => {
        const shift = { shiftKey: true };
        // French is first and tells ; and ), while a US or a German keyboard is in use.
        const told = (unshifted: string): EncoderModes => ({ ...kitty, typing: 'latin', unshifted });
        expect(bytes(key('<', 'Comma', { altKey: true, ...shift }), told(';'))).toBe(`${ESC}[44;4u`);
        expect(bytes(key('_', 'Minus', { ctrlKey: true, ...shift }), told(')'))).toBe(`${ESC}[45;6u`);
        expect(bytes(key(';', 'Comma', { ctrlKey: true, ...shift }), told(';'))).toBe(`${ESC}[44;6u`);
    });

    it('takes a dead key for the US letter in its place in the kitty protocol, as Ethiopic has some', () => {
        expect(bytes(key('Dead', 'KeyA', ctrl), kitty)).toBe(`${ESC}[97;5u`);
        expect(bytes(key('Dead', 'KeyA', ctrl), { ...kitty, typing: 'latin' })).toBe(`${ESC}[97;5u`);
    });

    it('leaves the numeric keypad as it was', () => {
        const typing = 'latin' as const;
        expect(encodeKey(key('/', 'NumpadDivide', ctrl), { ...kitty, typing })).toEqual({ kind: 'none' });
        expect(encodeKey(key('+', 'NumpadAdd', { altKey: true }), { ...linux, typing })).toEqual({ kind: 'none' });
    });

    it('sends Alt with the mark the key types, but on macOS, where Option types others', () => {
        const alt = { altKey: true };
        const typing = 'latin' as const;
        expect(bytes(key('.', 'KeyE', alt), { ...linux, typing })).toBe(`${ESC}.`);
        expect(bytes(key('.', 'Comma', { altKey: true, shiftKey: true }), { ...linux, typing })).toBe(`${ESC}.`);
        expect(bytes(key('&', 'Digit1', alt), { ...linux, typing })).toBe(`${ESC}1`);
        expect(bytes(key('@', 'KeyL', alt), { ...normal, macOptionIsMeta: true, typing })).toBe(`${ESC}l`);
    });
});

/** A key of a layout, pressed with or without Shift, and what it types. */
interface LayoutKey {
    readonly code: string;
    readonly types: string;
    readonly shiftKey: boolean;
}

const LETTER = /^[a-zA-Z]$/;
const MARK = /^[!-/:-@[-`{-~]$/;
/** The marks with a control code of their own. */
const BRACKETS: Readonly<Record<string, string>> = { '[': ESC, '\\': '\u001c', ']': '\u001d' };

function layoutKeys(layout: string): readonly LayoutKey[] {
    return (LAYOUTS[layout] ?? []).flatMap((row, shifted) =>
        row.split(' ').map((types, at) => ({ code: LAYOUT_CODES[at] ?? '', types, shiftKey: shifted === 1 })),
    );
}

function csiOf(character: string, modifiers: number): string {
    return `${ESC}[${character.charCodeAt(0)};${modifiers}u`;
}

function controlOf(letter: string): string {
    return String.fromCharCode(letter.toUpperCase().charCodeAt(0) - 64);
}

/** The keys that send other bytes than the `wanted` ones with the modifiers `held`, each with what it types. */
function wrongKeys(
    keys: readonly LayoutKey[],
    held: Partial<KeyInput>,
    modes: EncoderModes,
    wanted: (pressed: LayoutKey) => string | undefined,
): string[] {
    return keys
        .filter((pressed) => {
            const { types, code, shiftKey } = pressed;
            return bytes(key(types, code, { ...held, shiftKey }), modes) !== wanted(pressed);
        })
        .map(({ types, code }) => `${types} at ${code}`);
}

/** The keys at the place of a US letter that send another mark in the kitty protocol than the one without Shift. */
function wrongWithShift(keys: readonly LayoutKey[], modes: EncoderModes): string[] {
    const alone = keys.filter(({ types, code, shiftKey }) => !shiftKey && MARK.test(types) && code.startsWith('Key'));
    return alone.flatMap(({ code, types: unshifted }) => {
        const pressed = keys.filter((other) => other.code === code && other.shiftKey && MARK.test(other.types));
        return wrongKeys(pressed, { ctrlKey: true }, { ...modes, unshifted }, () => csiOf(unshifted, 6));
    });
}

/** What the key in the same place of a US keyboard sends. */
function onUs(held: Partial<KeyInput>, modes: EncoderModes): (pressed: LayoutKey) => string | undefined {
    const us = layoutKeys('US');
    return ({ code, shiftKey }) => {
        const there = us.find((other) => other.code === code && other.shiftKey === shiftKey);
        return bytes(key(there?.types ?? '', code, { ...held, shiftKey }), { ...modes, typing: 'latin' });
    };
}

describe.each(Object.keys(LAYOUTS))('encodeKey on every key of the %s layout', (layout) => {
    const keys = layoutKeys(layout);
    const letters = keys.filter(({ types }) => LETTER.test(types));
    const latin = letters.some(({ shiftKey }) => !shiftKey);
    const linux = { ...normal, isMac: false };

    it.runIf(letters.length > 0).each([undefined, latin ? ('latin' as const) : ('other' as const)])(
        'sends the letter it types with Control, Alt and both (script known: %s)',
        (typing) => {
            const modes = { ...linux, typing };
            const alone = letters.filter(({ shiftKey }) => !shiftKey);
            const alt = { altKey: true };
            expect(wrongKeys(alone, { ctrlKey: true }, modes, ({ types }) => controlOf(types))).toEqual([]);
            expect(wrongKeys(letters, alt, modes, ({ types }) => `${ESC}${types}`)).toEqual([]);
            expect(
                wrongKeys(letters, { ...alt, ctrlKey: true }, modes, ({ types }) => `${ESC}${controlOf(types)}`),
            ).toEqual([]);
            const csi = ({ types, shiftKey }: LayoutKey): string => csiOf(types.toLowerCase(), shiftKey ? 4 : 3);
            expect(wrongKeys(letters, alt, { ...modes, kittyFlags: 1 }, csi)).toEqual([]);
        },
    );

    const marks = keys.filter(({ types, code }) => MARK.test(types) && !code.startsWith('Digit'));

    it.runIf(latin)('sends the mark it types with Alt, and with Control what that mark has', () => {
        const modes = { ...linux, typing: 'latin' as const };
        const alone = marks.filter(({ shiftKey }) => !shiftKey);
        const brackets = alone.filter(({ types }) => types in BRACKETS);
        expect(marks.length).toBeGreaterThan(0);
        expect(wrongKeys(marks, { altKey: true }, modes, ({ types }) => `${ESC}${types}`)).toEqual([]);
        expect(wrongKeys(brackets, { ctrlKey: true }, modes, ({ types }) => BRACKETS[types] ?? '')).toEqual([]);
        expect(
            wrongKeys(alone, { ctrlKey: true }, { ...modes, kittyFlags: 1 }, ({ types }) => csiOf(types, 5)),
        ).toEqual([]);
    });

    it.runIf(latin)('tells the kitty protocol the mark that the key types without Shift', () => {
        expect(wrongWithShift(keys, { ...linux, kittyFlags: 1, typing: 'latin' })).toEqual([]);
    });

    it.runIf(!latin)('sends the US letter in its place for a letter of its script', () => {
        const own = keys.filter(({ types, code, shiftKey }) => !shiftKey && code.startsWith('Key') && types !== '␀');
        const modes = { ...linux, typing: 'other' as const };
        const usLetter = ({ code }: LayoutKey): string => code.slice(3);
        expect(own).toHaveLength(26);
        expect(wrongKeys(own, { ctrlKey: true }, modes, (pressed) => controlOf(usLetter(pressed)))).toEqual([]);
        const meta = (pressed: LayoutKey): string => `${ESC}${usLetter(pressed).toLowerCase()}`;
        expect(wrongKeys(own, { altKey: true }, modes, meta)).toEqual([]);
    });

    it.runIf(!latin).each([
        { typing: 'other' as const, kittyFlags: 0 },
        { typing: 'other' as const, kittyFlags: 1 },
        { typing: undefined, kittyFlags: 0 },
        { typing: undefined, kittyFlags: 1 },
    ])('sends for a mark what a US keyboard has there (script known: $typing, protocol: $kittyFlags)', (given) => {
        const modes = { ...linux, ...given };
        const alone = marks.filter(({ shiftKey }) => !shiftKey);
        const control = { ctrlKey: true };
        const alt = { altKey: true };
        expect(wrongKeys(alone, control, modes, onUs(control, modes))).toEqual([]);
        expect(wrongKeys(marks, alt, modes, onUs(alt, modes))).toEqual([]);
    });
});

describe('encodeKey (ported from xterm.js Keyboard.ts)', () => {
    it('encodes editing keys', () => {
        expect(bytes(key('Enter'))).toBe('\r');
        expect(bytes(key('Enter', '', { altKey: true }))).toBe(`${ESC}\r`);
        expect(bytes(key('Backspace'))).toBe('\u007f');
        expect(bytes(key('Backspace', '', { ctrlKey: true }))).toBe('\b');
        expect(bytes(key('Backspace', '', { altKey: true }))).toBe(`${ESC}\u007f`);
        expect(bytes(key('Tab'))).toBe('\t');
        expect(bytes(key('Tab', '', { shiftKey: true }))).toBe(`${ESC}[Z`);
        expect(bytes(key('Escape'))).toBe(ESC);
        expect(bytes(key('Escape', '', { altKey: true }))).toBe(`${ESC}${ESC}`);
        expect(bytes(key('Insert'))).toBe(`${ESC}[2~`);
        expect(bytes(key('Insert', '', { shiftKey: true }))).toBeUndefined();
        expect(bytes(key('Delete'))).toBe(`${ESC}[3~`);
        expect(bytes(key('Delete', '', { ctrlKey: true }))).toBe(`${ESC}[3;5~`);
    });

    it('encodes cursor keys in normal and application mode, with modifiers', () => {
        expect(bytes(key('ArrowUp'))).toBe(`${ESC}[A`);
        expect(bytes(key('ArrowUp'), app)).toBe(`${ESC}OA`);
        expect(bytes(key('ArrowLeft', '', { shiftKey: true }))).toBe(`${ESC}[1;2D`);
        expect(bytes(key('ArrowRight', '', { ctrlKey: true, altKey: true }))).toBe(`${ESC}[1;7C`);
        expect(bytes(key('ArrowDown', '', { metaKey: true }))).toBeUndefined();
        expect(bytes(key('Home'))).toBe(`${ESC}[H`);
        expect(bytes(key('End'), app)).toBe(`${ESC}OF`);
        expect(bytes(key('Home', '', { ctrlKey: true }))).toBe(`${ESC}[1;5H`);
    });
});

describe('encodeKey navigation keys', () => {
    it('encodes page keys, and Shift+Page scrolls the view instead', () => {
        expect(bytes(key('PageUp'))).toBe(`${ESC}[5~`);
        expect(bytes(key('PageDown', '', { ctrlKey: true }))).toBe(`${ESC}[6;5~`);
        expect(encodeKey(key('PageUp', '', { shiftKey: true }), normal)).toEqual({ kind: 'page', direction: 'up' });
        expect(encodeKey(key('PageDown', '', { shiftKey: true }), normal)).toEqual({ kind: 'page', direction: 'down' });
    });

    it('encodes function keys', () => {
        expect(bytes(key('F1'))).toBe(`${ESC}OP`);
        expect(bytes(key('F4', '', { shiftKey: true }))).toBe(`${ESC}[1;2S`);
        expect(bytes(key('F5'))).toBe(`${ESC}[15~`);
        expect(bytes(key('F6', '', { ctrlKey: true }))).toBe(`${ESC}[17;5~`);
        expect(bytes(key('F12'))).toBe(`${ESC}[24~`);
    });

    it('encodes Ctrl with letters, space and the C0 punctuation keys', () => {
        expect(bytes(key('c', 'KeyC', { ctrlKey: true }))).toBe('\u0003');
        expect(bytes(key('z', 'KeyZ', { ctrlKey: true }))).toBe('\u001a');
        expect(bytes(key(' ', 'Space', { ctrlKey: true }))).toBe('\u0000');
        expect(bytes(key('[', 'BracketLeft', { ctrlKey: true }))).toBe(ESC);
        expect(bytes(key('\\', 'Backslash', { ctrlKey: true }))).toBe('\u001c');
        expect(bytes(key(']', 'BracketRight', { ctrlKey: true }))).toBe('\u001d');
        expect(bytes(key('3', 'Digit3', { ctrlKey: true }))).toBe(ESC);
        expect(bytes(key('8', 'Digit8', { ctrlKey: true }))).toBe('\u007f');
        expect(bytes(key('_', 'Minus', { ctrlKey: true, shiftKey: true }))).toBe('\u001f');
        expect(bytes(key('@', 'Digit2', { ctrlKey: true, shiftKey: true }))).toBe('\u0000');
    });

    it('treats Option as Meta only when asked, or off macOS', () => {
        expect(bytes(key('å', 'KeyA', { altKey: true }))).toBeUndefined();
        const meta = { ...normal, macOptionIsMeta: true };
        expect(bytes(key('a', 'KeyA', { altKey: true }), meta)).toBe(`${ESC}a`);
        expect(bytes(key('A', 'KeyA', { altKey: true, shiftKey: true }), meta)).toBe(`${ESC}A`);
        expect(bytes(key('.', 'Period', { altKey: true }), meta)).toBe(`${ESC}.`);
        expect(bytes(key('>', 'Period', { altKey: true, shiftKey: true }), meta)).toBe(`${ESC}>`);
        expect(bytes(key(' ', 'Space', { altKey: true }), { ...normal, isMac: false })).toBe(`${ESC} `);
        expect(bytes(key('Dead', 'KeyN', { altKey: true }), meta)).toBe(`${ESC}n`);
    });

    it('leaves printable keys and Cmd shortcuts to text input and the app', () => {
        expect(encodeKey(key('a', 'KeyA'), normal)).toEqual({ kind: 'none' });
        expect(encodeKey(key('é', 'KeyE'), normal)).toEqual({ kind: 'none' });
        expect(encodeKey(key('c', 'KeyC', { metaKey: true }), normal)).toEqual({ kind: 'none' });
        expect(encodeKey(key('Shift', 'ShiftLeft', { shiftKey: true }), normal)).toEqual({ kind: 'none' });
    });
});

describe('encodeKey with the kitty keyboard protocol disambiguate level (US-1.11, D-30)', () => {
    const kitty = { ...normal, kittyFlags: 1 };
    const linux = { ...kitty, isMac: false };

    it('sends modified Enter, Tab and Backspace as CSI u, and the plain keys as before', () => {
        expect(bytes(key('Enter', 'Enter', { shiftKey: true }), kitty)).toBe(`${ESC}[13;2u`);
        expect(bytes(key('Enter', 'Enter', { ctrlKey: true }), kitty)).toBe(`${ESC}[13;5u`);
        expect(bytes(key('Enter', 'Enter', { altKey: true }), kitty)).toBe(`${ESC}[13;3u`);
        expect(bytes(key('Enter', 'Enter'), kitty)).toBe('\r');
        expect(bytes(key('Tab', 'Tab', { shiftKey: true }), kitty)).toBe(`${ESC}[9;2u`);
        expect(bytes(key('Tab', 'Tab'), kitty)).toBe('\t');
        expect(bytes(key('Backspace', 'Backspace', { ctrlKey: true }), kitty)).toBe(`${ESC}[127;5u`);
        expect(bytes(key('Backspace', 'Backspace'), kitty)).toBe('\u007f');
    });

    it('sends Escape as CSI 27 u, so it can never be mistaken for the start of a sequence', () => {
        expect(bytes(key('Escape', 'Escape'), kitty)).toBe(`${ESC}[27u`);
        expect(bytes(key('Escape', 'Escape', { shiftKey: true }), kitty)).toBe(`${ESC}[27;2u`);
    });

    it('sends Ctrl and Alt combinations with the unshifted key code', () => {
        expect(bytes(key('c', 'KeyC', { ctrlKey: true }), kitty)).toBe(`${ESC}[99;5u`);
        expect(bytes(key('A', 'KeyA', { ctrlKey: true, shiftKey: true }), kitty)).toBe(`${ESC}[97;6u`);
        expect(bytes(key('!', 'Digit1', { ctrlKey: true, shiftKey: true }), kitty)).toBe(`${ESC}[49;6u`);
        expect(bytes(key('x', 'KeyX', { altKey: true }), linux)).toBe(`${ESC}[120;3u`);
        expect(bytes(key('a', 'KeyA', { ctrlKey: true, altKey: true }), linux)).toBe(`${ESC}[97;7u`);
        expect(bytes(key(' ', 'Space', { ctrlKey: true }), kitty)).toBe(`${ESC}[32;5u`);
    });

    it('leaves text keys, Option characters on the Mac and Cmd shortcuts alone', () => {
        expect(bytes(key('a', 'KeyA'), kitty)).toBeUndefined();
        expect(bytes(key('A', 'KeyA', { shiftKey: true }), kitty)).toBeUndefined();
        expect(bytes(key('≈', 'KeyX', { altKey: true }), kitty)).toBeUndefined();
        expect(bytes(key('Enter', 'Enter', { metaKey: true }), kitty)).toBeUndefined();
    });

    it('keeps the legacy function key forms, except F3 with modifiers, whose CSI R would read as a cursor report', () => {
        expect(bytes(key('ArrowUp', 'ArrowUp'), kitty)).toBe(`${ESC}[A`);
        expect(bytes(key('ArrowUp', 'ArrowUp', { shiftKey: true }), kitty)).toBe(`${ESC}[1;2A`);
        expect(bytes(key('F3', 'F3', { ctrlKey: true }), kitty)).toBe(`${ESC}[13;5~`);
        expect(bytes(key('F5', 'F5'), kitty)).toBe(`${ESC}[15~`);
    });

    it('changes nothing while no program asked for it', () => {
        expect(bytes(key('Enter', 'Enter', { shiftKey: true }))).toBe('\r');
        expect(bytes(key('Escape', 'Escape'))).toBe(ESC);
    });
});
