import { afterEach, describe, expect, it, vi } from 'vitest';
import { cdp } from 'vitest/browser';
import { THEMES } from '../ui/themes';
import { TERMINAL_FONT_SIZE, TerminalView } from './terminal-view';

/** Text whose glyphs, from whatever font this system draws them with, are not as wide as the cells they take. */
const WIDE = '日本語日本語日本語日本語日本語';
const views: TerminalView[] = [];

afterEach(() => {
    vi.unstubAllGlobals();
    for (const view of views.splice(0)) {
        view.dispose();
    }
    document.body.replaceChildren();
});

async function terminalShowing(output: string, fontSize = TERMINAL_FONT_SIZE): Promise<TerminalView> {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:0;left:0;width:800px;height:300px';
    document.body.append(host);
    const view = new TerminalView({
        palette: THEMES.midnight.terminal,
        isMac: false,
        fontSize,
        assistiveTechnology: () => false,
        onInput: () => true,
        onCredit: () => undefined,
        onResize: () => undefined,
    });
    views.push(view);
    view.mount(host);
    await view.ready;
    view.surface.focus();
    await print(view, output);
    return view;
}

async function print(view: TerminalView, output: string): Promise<void> {
    await view.write(new TextEncoder().encode(output));
    await frames();
}

function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** The box of the drawn cell at a column of a row. */
function cellBox(view: TerminalView, column: number, row = 0) {
    const screen = view.terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect() ?? new DOMRect();
    const [width, height] = [screen.width / view.terminal.cols, screen.height / view.terminal.rows];
    return { left: screen.left + column * width, middle: screen.top + (row + 0.5) * height, width };
}

/** How many cells the caret the OS sees is from the drawn cursor. */
function caretOff(view: TerminalView): number {
    const { cursorX, cursorY } = view.terminal.buffer.active;
    const cell = cellBox(view, cursorX, cursorY);
    const caret = getSelection()?.getRangeAt(0).getBoundingClientRect();
    return ((caret?.left ?? 0) - cell.left) / cell.width;
}

function devTools(method: string, params: object): Promise<unknown> {
    return (cdp() as unknown as { send(method: string, params: object): Promise<unknown> }).send(method, params);
}

async function mouse(type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number): Promise<void> {
    const frame = window.frameElement?.getBoundingClientRect();
    await devTools('Input.dispatchMouseEvent', {
        type,
        x: x + (frame?.left ?? 0),
        y: y + (frame?.top ?? 0),
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
    });
}

describe('The text surface over the drawn cells, whatever the letters (A11Y-04.5, A11Y-06.2)', () => {
    it.each([
        ['Chinese and Japanese', WIDE],
        ['Korean', '한국어한국어한국어'],
        ['decomposed Korean, as macOS names files', '한국어'.normalize('NFD').repeat(3)],
        ['full-width forms among others', 'ＡＢＣ abc 、。「」'],
        ['ideographs outside the first plane', '𠮷𠮷𠮷𠮷'],
        ['emoji', '😀🚀✅⌚'.repeat(3)],
        ['emoji of several characters', '👩‍👩‍👧👍🏽🇯🇵👩🏽‍💻'.repeat(3)],
        ['emoji of one cell with a skin tone', '☝🏽✌🏽☝🏿'.repeat(3)],
        ['emoji that are letters by themselves', '❤️☀️✔️1️⃣'.repeat(3)],
        ['symbols', '─│┌█▒➜→✔✗\ue0b0…'.repeat(3)],
        ['combining marks', 'e\u0301x\u0302\u0323か\u3099'.repeat(3)],
        ['Greek, Cyrillic, Hebrew and Arabic', 'αβγ абв אבג سلام لا'],
        ['Thai and Lao', 'น้ำใจ กำลัง ນ້ຳ'],
        ['Hindi, Tamil and Burmese', 'क्षिति வணக்கம் မြန်မာ'],
    ])('has the caret on the cursor after %s', async (_script, text) => {
        const view = await terminalShowing(`${text} $ `);
        expect(view.terminal.buffer.active.cursorX).toBeGreaterThan(4);
        expect(Math.abs(caretOff(view))).toBeLessThan(0.1);
    });

    it('selects the drawn word a drag goes over, after wide characters', async () => {
        const view = await terminalShowing(`${WIDE} target`);
        const start = WIDE.length * 2 + 1;
        const { middle, width } = cellBox(view, start);
        await mouse('mousePressed', cellBox(view, start).left + 1, middle);
        await mouse('mouseMoved', cellBox(view, start + 3).left, middle);
        await mouse('mouseMoved', cellBox(view, start + 6).left - width / 5, middle);
        await mouse('mouseReleased', cellBox(view, start + 6).left - width / 5, middle);
        await frames();
        expect(view.terminal.getSelection()).toBe('target');
    });
});

describe('The text surface over the drawn cells, however they are drawn (A11Y-04.5, A11Y-07.4, A11Y-07.6)', () => {
    it('stays on them at another text size and letter spacing', async () => {
        const view = await terminalShowing(`${WIDE} $ `);
        view.setFontSize(TERMINAL_FONT_SIZE * 1.5);
        view.setAppearance({
            lineHeight: 1.2,
            letterSpacing: 3,
            cursorStyle: 'block',
            cursorWidth: 2,
            cursorBlink: false,
        });
        await expect.poll(() => Math.abs(caretOff(view))).toBeLessThan(0.1);
    });

    it('stays on them where the screen’s scale is not whole, as at 125 % on Windows', async () => {
        const { innerWidth: width, innerHeight: height, devicePixelRatio } = window.top ?? window;
        const scale = (deviceScaleFactor: number): Promise<unknown> =>
            devTools('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
        await scale(1.25);
        try {
            const view = await terminalShowing(`${'plain letters '.repeat(4)}${WIDE} $ `);
            expect(window.devicePixelRatio).toBe(1.25);
            expect(Math.abs(caretOff(view))).toBeLessThan(0.1);
        } finally {
            await scale(devicePixelRatio);
        }
    });

    it('still has plain letters on their cells where the browser refuses the font', async () => {
        vi.stubGlobal(
            'FontFace',
            class {
                readonly status = 'error';
                readonly loaded = Promise.reject(new Error('refused'));
            },
        );
        // A size no other test uses, whose font is not there yet.
        const view = await terminalShowing('plain letters $ ', 17);
        expect(getComputedStyle(view.surface).fontFamily).toBe(view.terminal.options.fontFamily);
        expect(Math.abs(caretOff(view))).toBeLessThan(0.1);
    });

    it('keeps each row one piece of plain text, which assistive technology reads as it is', async () => {
        const view = await terminalShowing(`${WIDE} 👍🏽 $ `);
        const row = view.surface.querySelector('[data-row="0"]');
        expect([...(row?.childNodes ?? [])].map((node) => node.nodeType)).toEqual([Node.TEXT_NODE]);
        expect(row?.textContent).toBe(`${WIDE} 👍🏽 $ `);
    });
});
