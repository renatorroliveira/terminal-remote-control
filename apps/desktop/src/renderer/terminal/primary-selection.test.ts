import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrimarySelection } from './primary-selection';

type Tracking = 'none' | 'vt200';

/** A view, and a terminal of which only the selection and the mouse mode matter. */
function setUp() {
    const root = document.createElement('div');
    const surface = document.createElement('div');
    root.append(surface);
    document.body.replaceChildren(root);
    const state: { selection: string; tracking: Tracking } = { selection: '', tracking: 'none' };
    const terminal = {
        getSelection: () => state.selection,
        hasSelection: () => state.selection !== '',
        get modes() {
            return { mouseTrackingMode: state.tracking };
        },
    };
    const select = vi.fn<(text: string) => void>();
    const primary = new PrimarySelection({ terminal: terminal as never, root, select });
    const stop = primary.listen();
    const at = (event: Event, time: number): Event => {
        Object.defineProperty(event, 'timeStamp', { value: time });
        return event;
    };
    const release = (button: number, shiftKey = false): void => {
        surface.dispatchEvent(at(new MouseEvent('mouseup', { bubbles: true, button, shiftKey }), 1_000));
    };
    /** Whether a paste this long after the last click is let through. */
    const pastes = (afterMs: number): boolean =>
        surface.dispatchEvent(at(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 1_000 + afterMs));
    return { primary, state, select, stop, release, pastes };
}

describe('PrimarySelection (US-7.1.2, A11Y-04.2, P-130)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('writes the terminal’s selection once it stops changing', () => {
        const { primary, state, select } = setUp();
        state.selection = 'one';
        primary.changed();
        vi.advanceTimersByTime(100);
        state.selection = 'one\ntwo';
        primary.changed();
        vi.advanceTimersByTime(1_000);
        expect(select.mock.calls).toEqual([['one\ntwo']]);
    });

    it('keeps what PRIMARY holds when the selection ends', () => {
        const { primary, state, select, release } = setUp();
        state.selection = 'gone';
        primary.changed();
        state.selection = '';
        release(0);
        vi.advanceTimersByTime(1_000);
        expect(select).not.toHaveBeenCalled();
    });

    it('writes a selection xterm made itself, as by Shift+drag while a program takes the mouse', () => {
        const { state, select, release } = setUp();
        state.tracking = 'vt200';
        state.selection = 'from the program';
        release(0, true);
        vi.advanceTimersByTime(1_000);
        expect(select.mock.calls).toEqual([['from the program']]);
    });

    it('leaves the middle click to a program that takes the mouse, and pastes with Shift', () => {
        const { state, release, pastes } = setUp();
        state.tracking = 'vt200';
        release(1);
        expect(pastes(5)).toBe(false);
        release(1, true);
        expect(pastes(5)).toBe(true);
    });

    it('lets a middle click paste while no program takes the mouse, and a later paste always', () => {
        const { state, release, pastes } = setUp();
        release(1);
        expect(pastes(5)).toBe(true);
        state.tracking = 'vt200';
        release(1);
        expect(pastes(1_000)).toBe(true);
    });

    it('stops listening, and drops a selection it has not written', () => {
        const { primary, state, select, stop, release, pastes } = setUp();
        state.selection = 'late';
        primary.changed();
        stop();
        vi.advanceTimersByTime(1_000);
        expect(select).not.toHaveBeenCalled();
        state.tracking = 'vt200';
        release(1);
        expect(pastes(5)).toBe(true);
    });
});
