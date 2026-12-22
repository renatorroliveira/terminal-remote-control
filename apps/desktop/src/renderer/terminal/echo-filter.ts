/** How long a typed character waits for its echo. */
const ECHO_TIMEOUT_MS = 2_000;
/** The most typed characters kept waiting for their echo. */
const MOST_PENDING = 4_096;
const ERASE_KEYS: ReadonlySet<string> = new Set(['\u007f', '\b']);
/** The bytes of Delete, which removes text typed after the cursor, whose echo came long ago. */
const DELETE_KEY = '\u001b[3~';
const C0_END = 0x1f;
const DELETE = 0x7f;
const C1_END = 0x9f;

interface TypedCharacter {
    readonly character: string;
    readonly at: number;
}

/**
 * Remembers what the user typed so the shell's echo of it is not spoken again: the screen reader already echoed
 * the keys by its own typing-echo settings (A11Y-01.4, R9).
 */
export class EchoFilter {
    readonly #now: () => number;
    #typed: TypedCharacter[] = [];

    /** A filter on the clock `now`, in milliseconds. */
    constructor(now: () => number) {
        this.#now = now;
    }

    /**
     * Records input sent to the process: printable text waits for its echo, and Backspace forgets the last character. A
     * correction is both, first the keys that delete, then its text (A11Y-09.6).
     */
    typed(input: string): void {
        const text = this.#erased(input);
        if (hasControlCharacter(text)) {
            return;
        }
        const at = this.#now();
        this.#forgetOld();
        for (const character of characters(text)) {
            this.#typed.push({ character, at });
        }
        this.#typed.splice(0, Math.max(0, this.#typed.length - MOST_PENDING));
    }

    /** Forgets what the deleting keys `input` starts with erase, and returns the rest. */
    #erased(input: string): string {
        let start = 0;
        while (ERASE_KEYS.has(input.charAt(start)) || input.startsWith(DELETE_KEY, start)) {
            if (ERASE_KEYS.has(input.charAt(start))) {
                this.#typed.pop();
                start += 1;
            } else {
                start += DELETE_KEY.length;
            }
        }
        return input.slice(start);
    }

    /** How many typed characters wait for their echo. */
    get pending(): number {
        return this.#typed.length;
    }

    /**
     * Removes the echo of typed characters from the start of `text`; typing it does not match is forgotten. New text
     * comes trimmed, so a typed space may have no echo in it.
     */
    strip(text: string): string {
        this.#forgetOld();
        const output = characters(text);
        let echoed = 0;
        let used = 0;
        while (echoed < output.length) {
            const match = this.#echoOf(output[echoed] ?? '', used);
            if (match === undefined) {
                break;
            }
            used = match + 1;
            echoed += 1;
        }
        this.#typed = echoed === 0 && output.length > 0 ? [] : this.#typed.slice(used);
        return output.slice(echoed).join('');
    }

    /** Where the typing `character` echoes is, from `start` on past typed spaces, if it is there. */
    #echoOf(character: string, start: number): number | undefined {
        for (let index = start; index < this.#typed.length; index += 1) {
            const typed = this.#typed[index]?.character ?? '';
            if (typed === character) {
                return index;
            }
            if (typed.trim() !== '') {
                return undefined;
            }
        }
        return undefined;
    }

    #forgetOld(): void {
        const oldest = this.#now() - ECHO_TIMEOUT_MS;
        this.#typed = this.#typed.filter((entry) => entry.at >= oldest);
    }
}

function hasControlCharacter(text: string): boolean {
    for (const character of text) {
        const code = character.codePointAt(0) ?? 0;
        if (code <= C0_END || (code >= DELETE && code <= C1_END)) {
            return true;
        }
    }
    return false;
}

const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function characters(text: string): readonly string[] {
    return Array.from(SEGMENTER.segment(text), (segment) => segment.segment);
}
