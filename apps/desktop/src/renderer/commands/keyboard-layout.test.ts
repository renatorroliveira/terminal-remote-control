import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { formatChord, type TypedScript } from '../../shared/keymap';
import { LAYOUT_CODES, LAYOUTS } from '../../shared/keymap-layouts.fixture';
import { pressedChord, scriptInUse, watchKeyboardLayout } from './keyboard-layout';

/** Option+Command with the key at `code`, which types `key` with them, as the chord it makes. */
function pressed(code: string, key: string): string | undefined {
    const chord = pressedChord(new KeyboardEvent('keydown', { code, key, altKey: true, metaKey: true }));
    return chord === undefined ? undefined : formatChord(chord);
}

function watch(layouts: readonly (ReadonlyMap<string, string> | Error)[]) {
    let next = 0;
    const getLayoutMap = vi.fn(() => {
        const found = layouts[Math.min(next, layouts.length - 1)] ?? new Error('no layout');
        next += 1;
        return found instanceof Error ? Promise.reject(found) : Promise.resolve(found);
    });
    const stop = watchKeyboardLayout(window, { getLayoutMap });
    onTestFinished(stop);
    return { getLayoutMap, stop };
}

const US = new Map([['KeyO', 'o']]);
const DVORAK = new Map([['KeyO', 'r']]);

describe('the keyboard layout behind Option chords (docs/design/keymap.md, rule 8)', () => {
    it('is looked up at the start, and again when a modifier is pressed, as the user may have switched it', async () => {
        const { getLayoutMap } = watch([US, DVORAK]);
        await expect.poll(() => pressed('KeyO', 'ø')).toBe('Option+Cmd+O');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', code: 'MetaLeft' }));
        await expect.poll(() => pressed('KeyO', '®')).toBe('Option+Cmd+R');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', code: 'MetaLeft', repeat: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', code: 'KeyS' }));
        expect(getLayoutMap).toHaveBeenCalledTimes(2);
        window.dispatchEvent(new FocusEvent('focus'));
        expect(getLayoutMap).toHaveBeenCalledTimes(3);
    });

    it('is where the key is on a US keyboard while the system tells no layout, and after the watch stops', async () => {
        const { stop } = watch([DVORAK, new Error('denied')]);
        await expect.poll(() => pressed('KeyO', '®')).toBe('Option+Cmd+R');
        stop();
        expect(pressed('KeyO', '®')).toBe('Option+Cmd+O');
        const failing = watch([new Error('denied')]);
        await expect.poll(() => failing.getLayoutMap.mock.settledResults[0]?.type).toBe('rejected');
        expect(pressed('KeyO', '®')).toBe('Option+Cmd+O');
    });
});

/** What the keys of a layout type by themselves, as the system would tell; nothing for a dead key. */
function mapOf(layout: string): Map<string, string> {
    const plain = LAYOUTS[layout]?.[0].split(' ') ?? [];
    return new Map(LAYOUT_CODES.flatMap((code, at) => (plain[at] === '␀' ? [] : [[code, plain[at] ?? ''] as const])));
}

function down(key: string, extra: KeyboardEventInit = {}): void {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ...extra }));
}

function up(key: string): void {
    window.dispatchEvent(new KeyboardEvent('keyup', { key }));
}

/** Types the keys that have `e`, `t` and `o` on a US keyboard, on the layout in use. */
function typeOn(layout: string): void {
    for (const code of ['KeyE', 'KeyT', 'KeyO']) {
        const key = mapOf(layout).get(code) ?? '';
        down(key, { code });
        up(key);
    }
}

/** The shortcut that Control and Shift make with a key of a layout. */
function withControlShift(layout: string, code: string): string | undefined {
    const key = LAYOUTS[layout]?.[1].split(' ')[LAYOUT_CODES.indexOf(code)] ?? '';
    const chord = pressedChord(new KeyboardEvent('keydown', { code, key, ctrlKey: true, shiftKey: true }));
    return chord && formatChord(chord);
}

/** The script told for the key at `code`, which types `key`. */
function scriptAt(code: string, key: string, shiftKey = false): TypedScript | undefined {
    return scriptInUse(new KeyboardEvent('keydown', { code, key, shiftKey }));
}

async function told(layout: string): Promise<void> {
    const { getLayoutMap } = watch([mapOf(layout)]);
    await getLayoutMap.mock.results[0]?.value;
}

const OTHER_SCRIPTS = ['Russian', 'Bulgarian', 'Greek', 'Hebrew', 'Arabic', 'Persian', 'Hindi', 'Thai', 'Korean'];

describe('the layout in use while the system tells of the first (docs/design/keymap.md, rule 8)', () => {
    it('is a second one with Latin letters once the user typed a letter that the first has elsewhere', async () => {
        await told('Dvorak');
        const comma = (): string | undefined => withControlShift('US', 'Comma');
        expect(comma()).toBe('Ctrl+Shift+W');
        // Dvorak has the a in the same place, so that says nothing.
        down('a', { code: 'KeyA' });
        expect(comma()).toBe('Ctrl+Shift+W');
        typeOn('US');
        expect(comma()).toBe('Ctrl+Shift+,');
        // It stays so when the user types on the first one between.
        typeOn('Dvorak');
        expect(comma()).toBe('Ctrl+Shift+,');
    });

    it.each(OTHER_SCRIPTS)('is another script just after a switch from Latin letters: %s', async (layout) => {
        await told('US');
        typeOn('US');
        const letters = 'TWFPSKOGLMAQ'.split('');
        expect(letters.map((letter) => withControlShift(layout, `Key${letter}`))).toEqual(
            letters.map((letter) => `Ctrl+Shift+${letter}`),
        );
    });

    it('is another script for a mark that the first has elsewhere, as Hebrew has at W and mirrors the brackets', async () => {
        await told('US');
        typeOn('US');
        expect([scriptAt('KeyW', "'"), scriptAt('BracketLeft', ']'), scriptAt('BracketLeft', '}', true)]).toEqual([
            undefined,
            undefined,
            undefined,
        ]);
        expect(scriptAt('BracketLeft', '[')).toBe('latin');
        typeOn('Hebrew');
        expect(scriptAt('BracketLeft', '[')).toBe('other');
    });

    it('is a second one once the user typed a letter that the first has nowhere, as ç beside a US layout', async () => {
        await told('US');
        typeOn('Brazilian');
        const bracket = (): TypedScript | undefined => scriptAt('BracketRight', '[');
        expect(bracket()).toBeUndefined();
        down('ç', { code: 'Semicolon' });
        expect(bracket()).toBe('latin');
    });

    it('is no second one for letters typed with AltGr or Shift, of which the system does not tell, nor for marks', async () => {
        await told('US');
        // Polish and Swiss German have these letters there, and Hebrew has that mark where a US keyboard has Q.
        down('ą', { code: 'KeyA', modifierAltGraph: true });
        down('è', { code: 'BracketLeft', shiftKey: true });
        down('/', { code: 'KeyQ' });
        typeOn('US');
        expect([scriptAt('Slash', '.'), scriptAt('KeyW', "'")]).toEqual([undefined, undefined]);
    });

    it('is unknown for a key that the system tells nothing of, unless a US keyboard has no such key', async () => {
        await told('German');
        typeOn('German');
        expect(scriptAt('Backquote', ';')).toBeUndefined();
        // The key of / on a Brazilian keyboard, beside the right Shift.
        expect(scriptAt('IntlRo', '/')).toBe('latin');
    });

    it('is the one told where the key types the mark told, also before any letter was typed', async () => {
        await told('French AZERTY');
        expect([scriptAt('Comma', ';'), scriptAt('Comma', '.', true), scriptAt('KeyQ', '@')]).toEqual([
            'latin',
            'latin',
            undefined,
        ]);
    });
});

describe('the script typed by someone who uses two layouts with Latin letters and another script', () => {
    const alone = (...keys: readonly string[]): void => {
        for (const key of keys) {
            down(key);
        }
        for (const key of keys) {
            up(key);
        }
    };
    const ways = [
        { how: 'the window gets the focus', act: () => window.dispatchEvent(new FocusEvent('focus')) },
        { how: 'a key switches it', act: () => down('GroupNext') },
        { how: 'Caps Lock is pressed', act: () => down('CapsLock') },
        { how: 'the Windows or Super key is pressed', act: () => down('Meta') },
        { how: 'Ctrl+Space is pressed', act: () => down(' ', { ctrlKey: true }) },
        { how: 'Alt+Shift is pressed and released', act: () => alone('Alt', 'Shift') },
        { how: 'Ctrl+Shift is pressed and released', act: () => alone('Control', 'Shift') },
        // The system keeps the Space of some switches.
        { how: 'a modifier key is pressed and released', act: () => alone('Control') },
    ];
    const settings = (): string | undefined => withControlShift('US', 'Comma');

    it.each(ways)('may be another once $how, until the next letter', async ({ act }) => {
        await told('Dvorak');
        typeOn('Russian');
        typeOn('US');
        expect(settings()).toBe('Ctrl+Shift+,');
        act();
        expect(settings()).toBe('Ctrl+Shift+W');
        typeOn('US');
        expect(settings()).toBe('Ctrl+Shift+,');
    });

    it.each(ways)('stays when $how, for someone who has typed no other script', async ({ act }) => {
        await told('Dvorak');
        typeOn('US');
        act();
        expect(settings()).toBe('Ctrl+Shift+,');
    });

    it.each([
        { what: 'a shortcut with Control', held: ['Control'], key: 'c' },
        { what: 'a capital', held: ['Shift'], key: 'A' },
        { what: 'a key with Alt and Shift', held: ['Alt', 'Shift'], key: '.' },
    ])('outlives $what', async ({ held, key }) => {
        await told('Dvorak');
        typeOn('Russian');
        typeOn('US');
        for (const modifier of held) {
            down(modifier);
        }
        const modifiers = { ctrlKey: held.includes('Control'), altKey: held.includes('Alt') };
        down(key, { ...modifiers, shiftKey: held.includes('Shift') });
        up(key);
        for (const modifier of held) {
            up(modifier);
        }
        expect(settings()).toBe('Ctrl+Shift+,');
    });

    it('outlives a letter released after the modifier key was pressed', async () => {
        await told('Dvorak');
        typeOn('Russian');
        typeOn('US');
        down('o', { code: 'KeyO' });
        down('Control');
        up('o');
        expect(settings()).toBe('Ctrl+Shift+,');
    });
});
