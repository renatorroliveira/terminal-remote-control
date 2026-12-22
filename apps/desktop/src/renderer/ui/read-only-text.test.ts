import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { keepReadOnly } from './read-only-text';

function field(value: string): HTMLTextAreaElement {
    const element = document.createElement('textarea');
    element.value = value;
    document.body.append(element);
    keepReadOnly(element);
    element.focus();
    element.setSelectionRange(0, 0);
    return element;
}

describe('keepReadOnly (A11Y-03, WCAG 2.1.1)', () => {
    afterEach(() => document.body.replaceChildren());

    it('is read-only to assistive technology, and not to Chromium, whose arrow keys then work', async () => {
        const element = field('first\nsecond');
        expect(element.getAttribute('aria-readonly')).toBe('true');
        expect(element.readOnly).toBe(false);
        await userEvent.keyboard('{ArrowDown}{Shift>}{ArrowRight}{ArrowRight}{/Shift}');
        expect([element.selectionStart, element.selectionEnd]).toEqual([6, 8]);
    });

    it('refuses typing, deleting, a line break, a cut and an undo', async () => {
        const element = field('kept');
        await userEvent.keyboard(
            'x{Enter}{Delete}{End}{Backspace}{Control>}a{/Control}{Control>}x{/Control}{Control>}z{/Control}',
        );
        expect(element.value).toBe('kept');
    });

    it('puts back what an input method wrote, with the caret where it was', () => {
        const element = field('kept');
        element.setSelectionRange(2, 2);
        element.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertCompositionText' }));
        element.setRangeText('かな', 2, 2, 'end');
        element.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText' }));
        expect([element.value, element.selectionStart, element.selectionEnd]).toEqual(['kept', 2, 2]);
    });

    it('takes no field, or one it has already', () => {
        const element = field('kept');
        expect(() => keepReadOnly(null)).not.toThrow();
        keepReadOnly(element);
        expect(element.getAttribute('aria-readonly')).toBe('true');
    });
});
