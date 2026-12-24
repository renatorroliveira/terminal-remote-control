import { UnicodeGraphemesAddon } from '@xterm/addon-unicode-graphemes';
import type { IUnicodeVersionProvider, Terminal } from '@xterm/xterm';
import { fontFile, type GlyphRange, type Ligature } from './font-file';

/** The font's glyphs by their numbers, which differ only in their width; 0 stands for characters the font lacks. */
const NARROW = 1;
const WIDE = 2;
/** A mark on the letter before it, or a part of the emoji before it, with no cell of its own. */
const NOTHING = 3;
const JOINER = 4;
/** A character of one cell that can be a part of an emoji. */
const PICTURE = 5;
/** The two parts, a mark and a letter, that the browser takes the Thai and Lao vowel "am" apart into. */
const AM_MARK = 6;
const AM_LETTER = 7;
/** A skin tone, which makes the emoji before it take two cells whatever it took. */
const TONE = 8;

/** As many units as a font may have, as the rounding of one letter's width adds up over a row. */
const UNITS_PER_EM = 16_384;
/** The widest a glyph can be, in units: the format has 16 bits for it. */
const WIDEST = 0xffff;
/** Intel One Mono's, so that the caret and selections are as high as in the font the terminal is drawn with. */
const ASCENT = Math.round(1.09 * UNITS_PER_EM);
const DESCENT = Math.round(0.29 * UNITS_PER_EM);

/**
 * Glyphs with a width of their own together: an emoji of one cell with a skin tone takes two; what a joiner adds to an
 * emoji takes none, nor does "am", whose mark goes before a tone's.
 */
const LIGATURES: readonly Ligature[] = [
    { glyphs: [PICTURE, TONE], into: WIDE },
    { glyphs: [JOINER, WIDE], into: NOTHING },
    { glyphs: [JOINER, PICTURE], into: NOTHING },
    { glyphs: [AM_MARK, NOTHING, AM_LETTER], into: NOTHING },
    { glyphs: [AM_MARK, AM_LETTER], into: NOTHING },
];
/** The characters with a glyph of their own. */
const SPECIAL: ReadonlyMap<number, number> = new Map([
    [0x200d, JOINER],
    [0x0e4d, AM_MARK],
    [0x0e32, AM_LETTER],
    [0x0ecd, AM_MARK],
    [0x0eb2, AM_LETTER],
    ...[0x1f3fb, 0x1f3fc, 0x1f3fd, 0x1f3fe, 0x1f3ff].map((tone): [number, number] => [tone, TONE]),
]);
/** Asks for the character before it as an emoji, which takes two cells whatever the character. */
const EMOJI_SELECTOR = 0xfe0f;
const LETTER = 0x61;
/**
 * The characters that differ from their neighbors. Between them lie the surrogates, which are no characters, and the
 * joined forms of Arabic letters, left to other fonts, as the browser would write two letters as one with them.
 */
const VARIED: readonly Span[] = [
    [0x20, 0xd7ff],
    [0xe000, 0xfb4f],
    [0xfe00, 0xfe6f],
    [0xff00, 0x1ffff],
];
/** Where all emoji are: asking whether a character is one takes the longest. */
const WITH_EMOJI: readonly Span[] = [
    [0x20, 0x32ff],
    [0x1f000, 0x1ffff],
];
/** The characters that are all alike: rare ideographs, parts of flags, and those that icon fonts give a meaning. */
const ALIKE: readonly Span[] = [
    [0x20000, 0x3fffd],
    [0xe0020, 0xe01ef],
    [0xf0000, 0x10fffd],
];

type Span = readonly [first: number, last: number];

interface Glyphs {
    readonly characters: readonly GlyphRange[];
    readonly emoji: readonly number[];
}

let glyphs: Glyphs | undefined;
const families = new Map<number, string | undefined>();

/**
 * The name of a font whose letters are exactly as wide as the cells they take in the terminal, for a cell of
 * `cellWidth` ems, or undefined where the browser does not take the font. It draws nothing: it is for the Accessible Text
 * Surface, whose text nobody sees, and puts the caret, the selection and the text under the pointer where the terminal
 * draws them (A11Y-04.5, A11Y-06.2, A11Y-06.4).
 *
 * The fonts a system draws Chinese, Japanese and Korean, emoji and symbols with have widths of their own, which no one
 * letter spacing evens out. An element around each run of such letters could have its own, but would break a row's text
 * into pieces for assistive technology, and takes several times as long.
 */
export function cellFontFamily(cellWidth: number): string | undefined {
    const advance = Math.round(cellWidth * UNITS_PER_EM);
    if (!families.has(advance)) {
        families.set(advance, advance * 2 > WIDEST ? undefined : addFont(advance));
    }
    return families.get(advance);
}

function addFont(advance: number): string | undefined {
    glyphs ??= readGlyphs(cellCounter());
    const name = `Intel One Mono Cells ${advance}`;
    const file = fontFile({
        name,
        unitsPerEm: UNITS_PER_EM,
        ascent: ASCENT,
        descent: DESCENT,
        advances: [advance, advance, advance * 2, 0, 0, advance, 0, advance, 0],
        characters: glyphs.characters,
        variation: { selector: EMOJI_SELECTOR, characters: glyphs.emoji, glyph: WIDE },
        ligatures: LIGATURES,
    });
    const font = new FontFace(name, file);
    // A font given as bytes is ready at once, or was refused.
    if (font.status !== 'loaded') {
        font.loaded.catch(() => undefined);
        return undefined;
    }
    document.fonts.add(font);
    return `"${name}"`;
}

/** What the terminal counts characters' cells with, which its addon registers. */
function cellCounter(): IUnicodeVersionProvider | undefined {
    const counters: IUnicodeVersionProvider[] = [];
    const unicode = {
        activeVersion: '',
        versions: [],
        register: (counter: IUnicodeVersionProvider) => counters.push(counter),
    };
    new UnicodeGraphemesAddon().activate({ unicode } as unknown as Terminal);
    return counters.find(({ version }) => version === unicode.activeVersion);
}

/** Reads the glyph of every character, and which characters can be emoji. */
function readGlyphs(counter: IUnicodeVersionProvider | undefined): Glyphs {
    const afterLetter = counter?.charProperties(LETTER, 0) ?? 0;
    const cellsOf = (character: number): number => {
        const properties = counter?.charProperties(character, afterLetter) ?? 0;
        // As xterm.js packs them: whether the character shares the cell of the one before it, then its own cells.
        const shares = (properties & 1) === 1;
        return shares ? NOTHING : ((properties >> 1) & 3) === 2 ? WIDE : NARROW;
    };
    const emoji = readEmoji();
    const characters: { first: number; last: number; glyph: number }[] = [];
    for (const character of charactersIn(VARIED)) {
        const cells = SPECIAL.get(character) ?? cellsOf(character);
        const glyph = cells === NARROW && emoji.has(character) ? PICTURE : cells;
        const range = characters.at(-1);
        if (range?.glyph === glyph && range.last === character - 1) {
            range.last = character;
        } else {
            characters.push({ first: character, last: character, glyph });
        }
    }
    characters.push(...ALIKE.map(([first, last]) => ({ first, last, glyph: cellsOf(first) })));
    return { characters, emoji: [...emoji] };
}

function readEmoji(): ReadonlySet<number> {
    const emoji = new Set<number>();
    for (const character of charactersIn(WITH_EMOJI)) {
        if (/\p{Emoji}/u.test(String.fromCodePoint(character))) {
            emoji.add(character);
        }
    }
    return emoji;
}

function* charactersIn(spans: readonly Span[]): Generator<number> {
    for (const [first, last] of spans) {
        for (let character = first; character <= last; character += 1) {
            yield character;
        }
    }
}
