import { describe, expect, it, vi } from 'vitest';
import { type ContentViewHolder, letPointerReachPage } from './pointer-hit-test';

function windowWithContentView(): { window: ContentViewHolder; setVisible: ReturnType<typeof vi.fn> } {
    const setVisible = vi.fn();
    return { window: { contentView: { setVisible } } as unknown as ContentViewHolder, setVisible };
}

describe('letPointerReachPage (A11Y-06.5)', () => {
    it("hides Windows' empty content view, where NVDA's and JAWS' hit tests stopped", () => {
        const { window, setVisible } = windowWithContentView();
        letPointerReachPage(window, 'win32');
        expect(setVisible).toHaveBeenCalledExactlyOnceWith(false);
    });

    it.each(['darwin', 'linux'] as const)('leaves the content view alone on %s', (platform) => {
        const { window, setVisible } = windowWithContentView();
        letPointerReachPage(window, platform);
        expect(setVisible).not.toHaveBeenCalled();
    });
});
