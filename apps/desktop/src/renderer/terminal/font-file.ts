/** Characters in a row that all have the same glyph. */
export interface GlyphRange {
    readonly first: number;
    readonly last: number;
    readonly glyph: number;
}

/** A font whose glyphs draw nothing and differ only in how far the text goes on after them. */
export interface BlankFont {
    readonly name: string;
    readonly unitsPerEm: number;
    /** How far a line goes above and below its baseline, in units of the em. */
    readonly ascent: number;
    readonly descent: number;
    /** How far the text goes on after each glyph; the first glyph stands for characters the font lacks. */
    readonly advances: readonly number[];
    /** The glyph of each character, in the characters' order. */
    readonly characters: readonly GlyphRange[];
    /** The glyph that each of `characters`, in their order, has with the variation selector after it. */
    readonly variation: { readonly selector: number; readonly characters: readonly number[]; readonly glyph: number };
    /** Glyphs that become one where they follow each other, longer rows of them first. */
    readonly ligatures: readonly Ligature[];
}

/** A row of glyphs that becomes one. */
export interface Ligature {
    readonly glyphs: readonly [first: number, ...rest: number[]];
    readonly into: number;
}

type Bytes = readonly number[];

const VERSION_1 = 0x00010000;
const HEAD_MAGIC = 0x5f0f3cf5;
/** Windows' numbers for itself, for all of Unicode and for American English. */
const WINDOWS = 3;
const ALL_UNICODE = 10;
const ENGLISH = 0x409;
const TABLE_RECORD_BYTES = 16;

/** The bytes of a font as an OpenType file. */
export function fontFile(font: BlankFont): ArrayBuffer {
    // In the order of their names, which the format asks for.
    const tables: readonly (readonly [tag: string, bytes: Bytes])[] = [
        ['GSUB', substitutions(font.ligatures)],
        ['OS/2', windowsMetrics(font)],
        ['cmap', characterMap(font)],
        ['glyf', u32(0)],
        ['head', header(font)],
        ['hhea', horizontalHeader(font)],
        ['hmtx', font.advances.flatMap((advance) => u16(advance, 0))],
        ['loca', u16(...Array.from({ length: font.advances.length + 1 }, () => 0))],
        ['maxp', [...u32(VERSION_1), ...u16(font.advances.length, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]],
        ['name', names(font.name)],
        ['post', [...u32(0x00030000, 0), ...u16(0, 0), ...u32(1, 0, 0, 0, 0)]],
    ];
    const power = Math.floor(Math.log2(tables.length));
    const searched = 2 ** power * TABLE_RECORD_BYTES;
    const directory = [
        ...u32(VERSION_1),
        ...u16(tables.length, searched, power, tables.length * TABLE_RECORD_BYTES - searched),
    ];
    const body: number[] = [];
    const start = directory.length + tables.length * TABLE_RECORD_BYTES;
    for (const [tag, bytes] of tables) {
        const padded = [...bytes, ...Array.from({ length: -bytes.length & 3 }, () => 0)];
        directory.push(...ascii(tag), ...u32(checksum(padded), start + body.length, bytes.length));
        for (const byte of padded) {
            body.push(byte);
        }
    }
    return Uint8Array.from([...directory, ...body]).buffer;
}

function header({ unitsPerEm }: BlankFont): Bytes {
    const [flags, dates, box] = [0x0003, u32(0, 0, 0, 0), u16(0, 0, 0, 0)];
    return [
        ...u32(VERSION_1, VERSION_1, 0, HEAD_MAGIC),
        ...u16(flags, unitsPerEm),
        ...dates,
        ...box,
        ...u16(0, 8, 2, 0, 0),
    ];
}

function horizontalHeader({ ascent, descent, advances }: BlankFont): Bytes {
    const caret = [1, 0, 0];
    return [
        ...u32(VERSION_1),
        ...u16(ascent, -descent, 0, Math.max(...advances), 0, 0, 0, ...caret, 0, 0, 0, 0, 0, advances.length),
    ];
}

function windowsMetrics({ ascent, descent, advances }: BlankFont): Bytes {
    const [weight, width, useTypographicMetrics] = [400, 5, 0x00c0];
    return [
        ...u16(4, advances[1] ?? 0, weight, width, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
        ...Array.from({ length: 10 }, () => 0),
        ...u32(0, 0, 0, 0),
        ...ascii('TRC '),
        ...u16(useTypographicMetrics, 0x20, 0xffff, ascent, -descent, 0, ascent, descent),
        ...u32(0, 0),
        ...u16(0, 0, 0, 0x20, 2),
    ];
}

function names(name: string): Bytes {
    const text = [...name].flatMap((letter) => u16(letter.charCodeAt(0)));
    const [family, full, postScript] = [1, 4, 6];
    const records = [family, full, postScript].flatMap((kind) => u16(WINDOWS, 1, ENGLISH, kind, text.length, 0));
    return [...u16(0, 3, 6 + records.length), ...records, ...text];
}

/** The glyphs of characters, many to one (format 13), and of characters with a variation selector (format 14). */
function characterMap({ characters, variation }: BlankFont): Bytes {
    const groups = characters.flatMap(({ first, last, glyph }) => u32(first, last, glyph));
    const map = [...u16(13, 0), ...u32(16 + groups.length, 0, characters.length), ...groups];
    const varied = variation.characters.flatMap((character) => [...u24(character), ...u16(variation.glyph)]);
    const selected = [...u32(variation.characters.length), ...varied];
    const selectors = [...u32(1), ...u24(variation.selector), ...u32(0, 21)];
    const variations = [...u16(14), ...u32(6 + selectors.length + selected.length), ...selectors, ...selected];
    const start = 4 + 2 * 8;
    return [
        ...u16(0, 2),
        ...u16(0, 5),
        ...u32(start),
        ...u16(WINDOWS, ALL_UNICODE),
        ...u32(start + variations.length),
        ...variations,
        ...map,
    ];
}

/** The ligatures, in the feature that text is always composed with, for every script. */
function substitutions(ligatures: readonly Ligature[]): Bytes {
    const firsts = [...new Set(ligatures.map(({ glyphs }) => glyphs[0]))].sort((left, right) => left - right);
    const sets = firsts.map((first) =>
        listOf(
            ligatures
                .filter(({ glyphs }) => glyphs[0] === first)
                .map(({ glyphs, into }) => u16(into, glyphs.length, ...glyphs.slice(1))),
        ),
    );
    const start = 6 + firsts.length * 2;
    const coverage = start + sets.reduce((sum, bytes) => sum + bytes.length, 0);
    const subtable = [
        ...u16(1, coverage, firsts.length),
        ...offsetsOf(sets, start),
        ...sets.flat(),
        ...u16(1, firsts.length, ...firsts),
    ];
    const lookups = listOf([[...u16(4, 0, 1, 8), ...subtable]]);
    const features = [...u16(1), ...ascii('ccmp'), ...u16(8), ...u16(0, 1, 0)];
    const scripts = [...u16(1), ...ascii('DFLT'), ...u16(8), ...u16(4, 0), ...u16(0, 0xffff, 1, 0)];
    return [...u32(VERSION_1), ...offsetsOf([scripts, features, lookups], 10), ...scripts, ...features, ...lookups];
}

/** A list as the format keeps them: how many entries, where each starts, and the entries. */
function listOf(entries: readonly Bytes[]): Bytes {
    return [...u16(entries.length), ...offsetsOf(entries, 2 + entries.length * 2), ...entries.flat()];
}

/** Where each of the entries starts when they follow each other from `start`. */
function offsetsOf(entries: readonly Bytes[], start: number): Bytes {
    let offset = start;
    return entries.flatMap((entry) => {
        const bytes = u16(offset);
        offset += entry.length;
        return bytes;
    });
}

function checksum(bytes: Bytes): number {
    let sum = 0;
    for (let at = 0; at < bytes.length; at += 4) {
        const word = bytes.slice(at, at + 4).reduce((value, byte) => value * 256 + byte, 0);
        sum = (sum + word) % 2 ** 32;
    }
    return sum;
}

function ascii(text: string): Bytes {
    return [...text].map((letter) => letter.charCodeAt(0));
}

function u16(...values: readonly number[]): Bytes {
    return values.flatMap((value) => [(value >> 8) & 0xff, value & 0xff]);
}

function u24(value: number): Bytes {
    return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function u32(...values: readonly number[]): Bytes {
    return values.flatMap((value) => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]);
}
