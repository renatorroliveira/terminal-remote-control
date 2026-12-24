import { afterEach, describe, expect, it } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { THEMES } from '../ui/themes';
import { TERMINAL_FONT_SIZE, TerminalView } from './terminal-view';

/** What the app's own style sheet sets for every page. */
const TOKENS = {
    '--trc-focus-ring-width': '2px',
    '--trc-focus-ring-offset': '2px',
    '--trc-color-focus-ring': THEMES.midnight.ui.focusRing,
    '--trc-color-terminal-background': THEMES.midnight.terminal.background,
    '--trc-color-background': THEMES.midnight.ui.background,
    '--trc-color-text': THEMES.midnight.ui.text,
};
/** In the middle of the focus ring, which is drawn in the 6 px around the terminal. */
const RING = 3;
const MIDDLE = 200;
const views: TerminalView[] = [];

afterEach(async () => {
    await forcedColors('none');
    for (const view of views.splice(0)) {
        view.dispose();
    }
    document.body.replaceChildren();
    document.body.removeAttribute('style');
});

function devTools(method: string, params: object): Promise<unknown> {
    return (cdp() as unknown as { send(method: string, params: object): Promise<unknown> }).send(method, params);
}

function forcedColors(value: 'active' | 'none'): Promise<unknown> {
    return devTools('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value }] });
}

function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** Review mode over a terminal that fills a frame of 400 by 300 at the page's corner. */
async function reviewing(lineUnderPointer = false) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:0;left:0;width:400px;height:300px';
    for (const [token, value] of Object.entries(TOKENS)) {
        host.style.setProperty(token, value);
    }
    host.style.lineHeight = '1.5';
    document.body.append(host);
    const view = new TerminalView({
        palette: THEMES.midnight.terminal,
        isMac: false,
        lineUnderPointer,
        assistiveTechnology: () => false,
        onInput: () => true,
        onCredit: () => undefined,
        onResize: () => undefined,
    });
    views.push(view);
    view.mount(host);
    await view.ready;
    await view.write(new TextEncoder().encode('first line\r\nsecond line'));
    view.toggleReview();
    await frames();
    return { host, view, review: document.activeElement as HTMLTextAreaElement };
}

/** How bright the pixel at a point of the page is, as WCAG counts it. */
async function luminanceAt(x: number, y: number): Promise<number> {
    const image = new Image();
    image.src = `data:image/png;base64,${await page.screenshot({ element: document.documentElement, save: false })}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    const [red = 0, green = 0, blue = 0] = [...(context?.getImageData(x, y, 1, 1).data ?? [])].map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: number, other: number): number {
    return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
}

describe('How review mode looks (A11Y-06.6, A11Y-07.4)', () => {
    it.each(['none', 'active'] as const)(
        'has a focus ring of 3 to 1 or more while focused, forced colors: %s',
        async (forced) => {
            await forcedColors(forced);
            const { review } = await reviewing();
            const ring = await luminanceAt(MIDDLE, RING);
            review.blur();
            await frames();
            expect(contrast(ring, await luminanceAt(MIDDLE, RING))).toBeGreaterThanOrEqual(3);
        },
    );

    it('shows its text in the terminal’s font and size, and follows both', async () => {
        const { view, review } = await reviewing();
        const look = () => {
            const { fontFamily, fontSize, lineHeight } = getComputedStyle(review);
            return { fontFamily, fontSize, spaced: Number.parseFloat(lineHeight) > Number.parseFloat(fontSize) };
        };
        const { fontFamily } = view.terminal.options;
        expect(look()).toEqual({ fontFamily, fontSize: `${TERMINAL_FONT_SIZE}px`, spaced: true });
        view.setFontSize(TERMINAL_FONT_SIZE * 2);
        expect(look()).toEqual({ fontFamily, fontSize: `${TERMINAL_FONT_SIZE * 2}px`, spaced: true });
    });

    it('keeps the caret where it was in view while the text size changes', async () => {
        const { view, review } = await reviewing();
        await view.write(new TextEncoder().encode('\r\nmore'.repeat(300)));
        review.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, bubbles: true }));
        view.setFontSize(TERMINAL_FONT_SIZE * 2);
        expect(review.scrollTop).toBe(review.scrollHeight - review.clientHeight);
        view.setFontSize(TERMINAL_FONT_SIZE);
        expect(review.scrollTop).toBe(review.scrollHeight - review.clientHeight);
    });

    it('lays the line under the pointer on Windows in the same font', async () => {
        const { host, view, review } = await reviewing(true);
        view.setFontSize(TERMINAL_FONT_SIZE * 2);
        review.scrollTop = 0;
        await frames();
        const box = review.getBoundingClientRect();
        const frame = window.frameElement?.getBoundingClientRect();
        const [x, y] = [box.left + 30 + (frame?.left ?? 0), box.top + 10 + (frame?.top ?? 0)];
        await devTools('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await expect.poll(() => review.nextElementSibling?.textContent).toBe('first line');
        const line = review.nextElementSibling as HTMLElement;
        expect(host.contains(line)).toBe(true);
        expect(getComputedStyle(line).font).toBe(getComputedStyle(review).font);
        expect(getComputedStyle(line).fontSize).toBe(`${TERMINAL_FONT_SIZE * 2}px`);
    });
});
