import type { EncoderModes, KeyInput } from './key-encoder';
import { letterOf, markOf } from './typed-key';

/** The kitty keyboard protocol's "disambiguate escape codes" flag (D-30). */
export const KITTY_DISAMBIGUATE = 0b1;

const ESC = '\u001b';
/** Keys that keep their legacy bytes unless modified, so `reset` still works after a program crashes. */
const LEGACY_WHEN_PLAIN: Readonly<Record<string, number>> = { Enter: 13, Tab: 9, Backspace: 127 };
const BASE_BY_CODE: Readonly<Record<string, string>> = {
    Space: ' ',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
};

/**
 * Encodes a key at the protocol's disambiguate level: Escape, and modified Enter, Tab and Backspace, as `CSI code;
 * modifiers u`, and Ctrl or Alt with a text key as `CSI unshifted-key; modifiers u`, by what the key types on the
 * user's layout. Returns `undefined` when the legacy encoding stands: plain text, functional keys and anything else the
 * level leaves alone.
 */
export function disambiguatedKey(input: KeyInput, modes: EncoderModes): string | undefined {
    const modifiers = modifierBits(input.shiftKey, input.altKey, input.ctrlKey);
    if (input.key === 'Escape') {
        return csiU(27, modifiers);
    }
    const plainCode = LEGACY_WHEN_PLAIN[input.key];
    if (plainCode !== undefined) {
        return modifiers === 0 ? undefined : csiU(plainCode, modifiers);
    }
    if (input.key === 'F3' && modifiers > 0) {
        return `${ESC}[13;${modifiers + 1}~`;
    }
    return textKey(input, modes);
}

function textKey(input: KeyInput, modes: EncoderModes): string | undefined {
    const base = baseKey(input, modes);
    const alt = input.altKey && (!modes.isMac || modes.macOptionIsMeta);
    if (base === undefined || (!input.ctrlKey && !alt)) {
        return undefined;
    }
    return csiU(base.codePointAt(0) ?? 0, modifierBits(input.shiftKey, alt, input.ctrlKey));
}

/**
 * The character a key types without Shift: a letter as {@link letterOf} finds it, a digit of the digit row, a mark of a
 * layout with Latin letters, or the US key in its place. Option on macOS hides the mark. With Shift the US key goes
 * first, as Linux may tell of another layout than the one in use; where it is a letter, only what the system tells is
 * left.
 */
function baseKey(input: KeyInput, modes: EncoderModes): string | undefined {
    const typing = modes.isMac && input.altKey ? undefined : modes.typing;
    const letter = letterOf(input, typing) ?? letterInPlace(input);
    if (letter !== undefined) {
        return letter.toLowerCase();
    }
    if (/^Digit[0-9]$/.test(input.code)) {
        return input.code.slice(5);
    }
    const inPlace = BASE_BY_CODE[input.code];
    if (typing !== 'latin') {
        return inPlace;
    }
    return input.shiftKey ? (inPlace ?? modes.unshifted) : (markOf(input) ?? inPlace);
}

/** The US letter in the place of a key that types no mark and no single character, such as a dead key. */
function letterInPlace(input: KeyInput): string | undefined {
    return markOf(input) === undefined ? /^Key([A-Z])$/.exec(input.code)?.[1] : undefined;
}

function modifierBits(shift: boolean, alt: boolean, ctrl: boolean): number {
    return (shift ? 1 : 0) | (alt ? 2 : 0) | (ctrl ? 4 : 0);
}

function csiU(code: number, modifiers: number): string {
    return modifiers === 0 ? `${ESC}[${code}u` : `${ESC}[${code};${modifiers + 1}u`;
}
