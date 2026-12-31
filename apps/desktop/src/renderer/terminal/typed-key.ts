import type { TypedScript } from '../../shared/keymap';
import type { KeyInput } from './key-encoder';

/**
 * The letter a key press names: its key when that is a Latin letter, else the letter of the physical key it sits on, as
 * a non-Latin layout's shortcuts use. A key that types a mark is no letter while a layout with Latin letters is in use,
 * as `;` on Dvorak, where a US keyboard has Z.
 */
export function letterOf(input: KeyInput, typing?: TypedScript): string | undefined {
    if (/^[a-zA-Z]$/.test(input.key)) {
        return input.key;
    }
    if (typing === 'latin' && markOf(input) !== undefined) {
        return undefined;
    }
    return /^Key[A-Z]$/.test(input.code) && input.key !== 'Dead' && input.key.length === 1
        ? input.code.slice(3, 4)
        : undefined;
}

/**
 * The ASCII mark a key types; none in the digit row, whose keys are the digits whatever mark the layout has there, nor on
 * the numeric keypad, whose keys are others than those of the marks.
 */
export function markOf(input: KeyInput): string | undefined {
    return /^[!-/:-@[-`{-~]$/.test(input.key) && !/^(?:Digit|Numpad)/.test(input.code) ? input.key : undefined;
}
