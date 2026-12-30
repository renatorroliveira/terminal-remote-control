import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { formatChord } from '../../shared/keymap';
import { pressedChord, watchKeyboardLayout } from './keyboard-layout';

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
