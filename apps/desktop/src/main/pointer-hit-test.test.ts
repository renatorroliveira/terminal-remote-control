import { describe, expect, it, vi } from 'vitest';
import { type ContentViewHolder, letPointerReachPage } from './pointer-hit-test';

function windowWithContentView(): { window: ContentViewHolder; setVisible: ReturnType<typeof vi.fn> } {
    const setVisible = vi.fn();
    return { window: { contentView: { setVisible } } as unknown as ContentViewHolder, setVisible };
}

describe('letPointerReachPage (A11Y-06.5)', () => {
    it.each(['win32', 'linux'] as const)('hides the empty content view, where hit tests stopped, on %s', (platform) => {
        const { window, setVisible } = windowWithContentView();
        letPointerReachPage(window, platform);
        expect(setVisible).toHaveBeenCalledExactlyOnceWith(false);
    });

    it('leaves the content view alone on macOS', () => {
        const { window, setVisible } = windowWithContentView();
        letPointerReachPage(window, 'darwin');
        expect(setVisible).not.toHaveBeenCalled();
    });
});
