/**
 * Terminal key encoding, ported from xterm.js `src/common/input/Keyboard.ts` (MIT License; Copyright (c) 2014 The
 * xterm.js authors, Copyright (c) 2012-2013 Christopher Jeffrey). It covers the keys that never produce text input;
 * printable characters, IME and dictation arrive through `beforeinput` instead (D-22). It reads `event.key` and
 * `event.code` rather than the deprecated `keyCode`, with the same output. Programs that turn on the kitty keyboard
 * protocol's disambiguation get its encodings first (D-30).
 */
import type { TypedScript } from '../../shared/keymap';
import { disambiguatedKey, KITTY_DISAMBIGUATE } from './kitty-keys';
import { letterOf, markOf } from './typed-key';

/** The parts of a keyboard event the encoder reads. */
export interface KeyInput {
    readonly key: string;
    readonly code: string;
    readonly altKey: boolean;
    readonly ctrlKey: boolean;
    readonly shiftKey: boolean;
    readonly metaKey: boolean;
    /** Whether AltGr is held, which on Windows also sets Control and Alt. */
    readonly altGraph?: boolean;
}

/** Terminal modes and preferences that change the encoding. */
export interface EncoderModes {
    /** DECCKM: cursor keys send `ESC O` instead of `ESC [`. */
    readonly applicationCursorKeys: boolean;
    /** Option acts as Meta on macOS; off by default, so Option types characters. */
    readonly macOptionIsMeta: boolean;
    readonly isMac: boolean;
    /** The kitty keyboard protocol flags the program asked for; only disambiguation is honored (D-30). */
    readonly kittyFlags: number;
    /** Which script the layout in use types with this key, as far as is known. */
    readonly typing?: TypedScript | undefined;
    /** The ASCII mark this key types without Shift, as far as the system tells. */
    readonly unshifted?: string | undefined;
}

/** What a key does in the terminal. */
export type KeyAction =
    | { readonly kind: 'send'; readonly bytes: string }
    | { readonly kind: 'page'; readonly direction: 'up' | 'down' }
    | { readonly kind: 'none' };

const ESC = '\u001b';
const NONE: KeyAction = { kind: 'none' };
const CURSOR_FINALS: Readonly<Record<string, string>> = {
    ArrowUp: 'A',
    ArrowDown: 'B',
    ArrowRight: 'C',
    ArrowLeft: 'D',
    Home: 'H',
    End: 'F',
};
const SS3_FUNCTION_FINALS: Readonly<Record<string, string>> = { F1: 'P', F2: 'Q', F3: 'R', F4: 'S' };
const TILDE_CODES: Readonly<Record<string, number>> = {
    F5: 15,
    F6: 17,
    F7: 18,
    F8: 19,
    F9: 20,
    F10: 21,
    F11: 23,
    F12: 24,
};
const CONTROL_BY_CODE: Readonly<Record<string, string>> = {
    Space: '\u0000',
    Digit3: ESC,
    Digit4: '\u001c',
    Digit5: '\u001d',
    Digit6: '\u001e',
    Digit7: '\u001f',
    Digit8: '\u007f',
    BracketLeft: ESC,
    Backslash: '\u001c',
    BracketRight: '\u001d',
};
/** The marks with a control code, which go before the US key in a place. */
const CONTROL_BY_MARK: Readonly<Record<string, string>> = { '[': ESC, '\\': '\u001c', ']': '\u001d' };
const SHIFTED_BY_CODE: Readonly<Record<string, readonly [string, string]>> = {
    Digit0: ['0', ')'],
    Digit1: ['1', '!'],
    Digit2: ['2', '@'],
    Digit3: ['3', '#'],
    Digit4: ['4', '$'],
    Digit5: ['5', '%'],
    Digit6: ['6', '^'],
    Digit7: ['7', '&'],
    Digit8: ['8', '*'],
    Digit9: ['9', '('],
    Semicolon: [';', ':'],
    Equal: ['=', '+'],
    Comma: [',', '<'],
    Minus: ['-', '_'],
    Period: ['.', '>'],
    Slash: ['/', '?'],
    Backquote: ['`', '~'],
    BracketLeft: ['[', '{'],
    Backslash: ['\\', '|'],
    BracketRight: [']', '}'],
    Quote: ["'", '"'],
};

/** Encodes a key press for the terminal, or `none` when the key is text input or belongs to the app. */
export function encodeKey(input: KeyInput, modes: EncoderModes): KeyAction {
    if (input.metaKey || (!modes.isMac && (typesWithAltGraph(input) || copiesOrPastes(input)))) {
        return NONE;
    }
    const kitty = (modes.kittyFlags & KITTY_DISAMBIGUATE) === 0 ? undefined : disambiguatedKey(input, modes);
    if (kitty !== undefined) {
        return send(kitty);
    }
    const special = specialKey(input, modifierCode(input), modes);
    if (special !== undefined) {
        return special;
    }
    return send(combinationBytes(input, modes));
}

function specialKey(input: KeyInput, modifiers: number, modes: EncoderModes): KeyAction | undefined {
    const cursor = CURSOR_FINALS[input.key];
    if (cursor !== undefined) {
        return send(
            modifiers > 0
                ? `${ESC}[1;${modifiers + 1}${cursor}`
                : `${ESC}${modes.applicationCursorKeys ? 'O' : '['}${cursor}`,
        );
    }
    const ss3 = SS3_FUNCTION_FINALS[input.key];
    if (ss3 !== undefined) {
        return send(modifiers > 0 ? `${ESC}[1;${modifiers + 1}${ss3}` : `${ESC}O${ss3}`);
    }
    const tilde = TILDE_CODES[input.key];
    if (tilde !== undefined) {
        return send(withModifiers(tilde, modifiers));
    }
    return editingKey(input, modifiers);
}

function editingKey(input: KeyInput, modifiers: number): KeyAction | undefined {
    const altPrefix = input.altKey ? ESC : '';
    switch (input.key) {
        case 'Enter':
            return send(`${altPrefix}\r`);
        case 'Escape':
            return send(`${altPrefix}${ESC}`);
        case 'Backspace':
            return send(`${altPrefix}${input.ctrlKey ? '\b' : '\u007f'}`);
        case 'Tab':
            return send(input.shiftKey ? `${ESC}[Z` : '\t');
        case 'Insert':
            return input.shiftKey || input.ctrlKey ? NONE : send(`${ESC}[2~`);
        case 'Delete':
            return send(withModifiers(3, modifiers));
        case 'PageUp':
        case 'PageDown':
            return pageKey(input, modifiers);
        default:
            return undefined;
    }
}

function pageKey(input: KeyInput, modifiers: number): KeyAction {
    const up = input.key === 'PageUp';
    if (input.shiftKey) {
        return { kind: 'page', direction: up ? 'up' : 'down' };
    }
    const code = up ? 5 : 6;
    return send(input.ctrlKey ? withModifiers(code, modifiers) : `${ESC}[${code}~`);
}

function combinationBytes(input: KeyInput, modes: EncoderModes): string | undefined {
    if (input.ctrlKey && !input.shiftKey && !input.altKey) {
        return controlCharacter(input, modes);
    }
    if (input.altKey && (!modes.isMac || modes.macOptionIsMeta)) {
        return metaBytes(input, modes);
    }
    if (input.ctrlKey && input.key === '_') {
        return '\u001f';
    }
    return input.ctrlKey && input.key === '@' ? '\u0000' : undefined;
}

function controlCharacter(input: KeyInput, modes: EncoderModes): string | undefined {
    const letter = letterOf(input, modes.typing);
    if (letter !== undefined) {
        return String.fromCharCode(letter.toUpperCase().charCodeAt(0) - 64);
    }
    // In another script the user knows the key by its US mark: Hebrew's types ] where [ is.
    const mark = modes.typing === 'latin' ? markOf(input) : undefined;
    return CONTROL_BY_MARK[mark ?? ''] ?? CONTROL_BY_CODE[input.code];
}

function metaBytes(input: KeyInput, modes: EncoderModes): string | undefined {
    // Option types other characters on macOS, so there the mark says nothing of the key.
    const mark = modes.isMac || modes.typing !== 'latin' ? undefined : markOf(input);
    if (mark !== undefined) {
        return `${ESC}${mark}`;
    }
    // A letter goes first: some layouts have one at the place of a US mark, as Dvorak has S at that of the semicolon.
    const letter = letterOf(input) ?? deadKeyLetter(input);
    if (letter !== undefined) {
        return `${ESC}${metaLetter(letter, input)}`;
    }
    const shifted = SHIFTED_BY_CODE[input.code];
    if (shifted !== undefined) {
        return `${ESC}${shifted[input.shiftKey ? 1 : 0]}`;
    }
    if (input.code !== 'Space') {
        return undefined;
    }
    return `${ESC}${input.ctrlKey ? '\u0000' : ' '}`;
}

function metaLetter(letter: string, input: KeyInput): string {
    if (input.ctrlKey) {
        return String.fromCharCode(letter.toUpperCase().charCodeAt(0) - 64);
    }
    return input.shiftKey ? letter.toUpperCase() : letter.toLowerCase();
}

function deadKeyLetter(input: KeyInput): string | undefined {
    return input.key === 'Dead' && input.code.startsWith('Key') ? input.code.slice(3, 4) : undefined;
}

/**
 * Whether a Control+Alt press off macOS types a character with AltGr, such as `@` or `\` on a German keyboard, which
 * then arrives as text (D-67): AltGr is held, or the key gives a character that is no Latin letter or digit and not
 * what its key gives on a US keyboard. A Latin letter is the layout's own, so Ctrl+Alt+letter stays Meta with Control
 * on Dvorak or Colemak too, and Ctrl+Alt+[ on a US keyboard is still sent.
 */
function typesWithAltGraph(input: KeyInput): boolean {
    if (!input.ctrlKey || !input.altKey || [...input.key].length !== 1) {
        return false;
    }
    if (input.altGraph === true) {
        return true;
    }
    if (/^[a-zA-Z0-9]$/.test(input.key)) {
        return false;
    }
    return /^Key[A-Z]$/.test(input.code) || SHIFTED_BY_CODE[input.code]?.includes(input.key) !== true;
}

/** Whether a press is Ctrl+Shift+C or Ctrl+Shift+V, Windows' copy and paste, which stay the app's in every mode (P-86). */
function copiesOrPastes(input: KeyInput): boolean {
    const letter = input.ctrlKey && input.shiftKey && !input.altKey ? letterOf(input)?.toLowerCase() : undefined;
    return letter === 'c' || letter === 'v';
}

function modifierCode(input: KeyInput): number {
    return (input.shiftKey ? 1 : 0) | (input.altKey ? 2 : 0) | (input.ctrlKey ? 4 : 0);
}

function withModifiers(code: number, modifiers: number): string {
    return modifiers > 0 ? `${ESC}[${code};${modifiers + 1}~` : `${ESC}[${code}~`;
}

function send(bytes: string | undefined): KeyAction {
    return bytes === undefined ? NONE : { kind: 'send', bytes };
}
