import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { DEFAULT_TERMINAL_APPEARANCE, type TerminalAppearance } from '../../shared/terminal-appearance';
import { THEMES } from '../ui/themes';
import { BLINK_IDLE_MS } from './cursor-blink';
import { TerminalView } from './terminal-view';

/** What is drawn in the cursor's cell: a shape, or nothing. */
type Drawn = 'block' | 'bar' | 'underline' | 'outline' | 'nothing';

/** An even number, so the centered grid starts on a whole pixel. */
const COLUMNS = 40;
const RENDERERS = ['WebGL', 'DOM'] as const;
/** Longer than the cursor stays shown or hidden while it blinks. */
const BLINK_MS = 1_500;
const views: TerminalView[] = [];

afterEach(() => {
    vi.restoreAllMocks();
    for (const view of views.splice(0)) {
        view.dispose();
    }
    document.body.replaceChildren();
});

/** A focused terminal at a prompt, drawn by WebGL, or by the DOM as where WebGL is missing. */
async function prompt(renderer: (typeof RENDERERS)[number], appearance: Partial<TerminalAppearance> = {}) {
    if (renderer === 'DOM') {
        const { getContext } = HTMLCanvasElement.prototype;
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
            this: HTMLCanvasElement,
            ...[type, options]: Parameters<typeof getContext>
        ) {
            return type === 'webgl2' ? null : getContext.call(this, type, options);
        } as typeof getContext);
    }
    const host = document.createElement('div');
    host.style.width = '800px';
    host.style.height = '400px';
    document.body.append(host);
    const view = new TerminalView({
        palette: THEMES.midnight.terminal,
        isMac: true,
        assistiveTechnology: () => false,
        onInput: () => true,
        onCredit: () => undefined,
        onResize: () => undefined,
        maxColumns: COLUMNS,
    });
    views.push(view);
    view.mount(host);
    await view.ready;
    expect(host.querySelector('.xterm-rows') === null).toBe(renderer === 'WebGL');
    vi.restoreAllMocks();
    view.setAppearance({ ...DEFAULT_TERMINAL_APPEARANCE, ...appearance });
    view.surface.focus();
    await print(view, '$ ');
    return { view, host };
}

async function print(view: TerminalView, text: string): Promise<void> {
    await view.write(new TextEncoder().encode(text));
    await frames();
}

function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

function pause(delayMs: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, delayMs));
}

/** Reads the screen: which pixels of the cursor's cell have the cursor's color, and how wide a bar at its left is. */
async function drawn(view: TerminalView): Promise<{ readonly shape: Drawn; readonly barWidth: number }> {
    const screen = view.terminal.element?.querySelector<HTMLElement>('.xterm-screen');
    if (screen === null || screen === undefined) {
        throw new Error('The terminal is not open.');
    }
    const image = new Image();
    image.src = `data:image/png;base64,${await page.screenshot({ element: screen, save: false })}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    const [width, height] = [image.width / view.terminal.cols, image.height / view.terminal.rows];
    const { cursorX, cursorY } = view.terminal.buffer.active;
    const isCursor = (x: number, y: number): boolean => {
        const at = context?.getImageData(cursorX * width + x, cursorY * height + y, 1, 1).data ?? [];
        return [0, 173, 44].every((channel, index) => Math.abs((at[index] ?? -255) - channel) <= 12);
    };
    const [middle, center] = [Math.floor(width / 2), Math.floor(height / 2)];
    const barWidth = Array.from({ length: width }, (_, x) => isCursor(x, center)).indexOf(false);
    const shape = shapeOf({
        left: isCursor(0, center),
        center: isCursor(middle, center),
        // Not its right edge: without WebGL a cell can end between two pixels, as on Windows.
        top: isCursor(middle, 0),
        bottom: isCursor(middle, height - 1),
    });
    return { shape, barWidth };
}

function shapeOf(edges: Readonly<Record<'left' | 'center' | 'top' | 'bottom', boolean>>): Drawn {
    if (edges.center) {
        return 'block';
    }
    if (edges.top) {
        return 'outline';
    }
    return edges.left ? 'bar' : edges.bottom ? 'underline' : 'nothing';
}

/** The shapes seen while time passes. */
async function drawnDuring(view: TerminalView, durationMs: number): Promise<ReadonlySet<Drawn>> {
    const seen = new Set<Drawn>();
    const end = performance.now() + durationMs;
    while (performance.now() < end) {
        seen.add((await drawn(view)).shape);
        await pause(100);
    }
    return seen;
}

/**
 * The shapes seen of a cursor that should blink. A slow computer may take a single picture in the time of a blink, so this
 * looks until it has seen both, or nearly until the cursor stops blinking by itself.
 */
async function drawnBlinking(view: TerminalView): Promise<ReadonlySet<Drawn>> {
    const seen = new Set<Drawn>();
    const end = performance.now() + BLINK_IDLE_MS - 500;
    while (seen.size < 2 && performance.now() < end) {
        seen.add((await drawn(view)).shape);
        await pause(100);
    }
    return seen;
}

describe.each(RENDERERS)('The focused terminal’s cursor, drawn by %s (A11Y-07.8, US-1.11)', (renderer) => {
    it('has the shape and the bar width the user chose, and an outline without the focus', async () => {
        const { view } = await prompt(renderer);
        expect((await drawn(view)).shape).toBe('block');
        view.setAppearance({ ...DEFAULT_TERMINAL_APPEARANCE, cursorStyle: 'underline' });
        await frames();
        expect((await drawn(view)).shape).toBe('underline');
        view.setAppearance({ ...DEFAULT_TERMINAL_APPEARANCE, cursorStyle: 'bar', cursorWidth: 4 });
        await frames();
        expect(await drawn(view)).toEqual({ shape: 'bar', barWidth: 4 });
        view.surface.blur();
        await frames();
        expect((await drawn(view)).shape).toBe('outline');
    });

    it('takes the shape a program asks for, until the program or a reset gives the user’s back', async () => {
        const { view } = await prompt(renderer, { cursorStyle: 'underline' });
        await print(view, '\u001b[6 q');
        expect((await drawn(view)).shape).toBe('bar');
        await print(view, '\u001b[2 q');
        expect((await drawn(view)).shape).toBe('block');
        view.surface.blur();
        await frames();
        expect((await drawn(view)).shape).toBe('outline');
        view.surface.focus();
        for (const back of ['\u001b[0 q', '\u001b[!p', '\u001bc']) {
            await print(view, `\u001b[2 q${back}`);
            expect((await drawn(view)).shape).toBe('underline');
        }
        await print(view, '\u001b[2 q');
        view.restart();
        await print(view, '$ ');
        expect((await drawn(view)).shape).toBe('underline');
    });

    it('blinks while the user wants it, in the program’s shape too, but not while the OS reduces motion', async () => {
        const { view } = await prompt(renderer, { cursorStyle: 'bar', cursorBlink: true });
        expect(await drawnBlinking(view)).toEqual(new Set(['bar', 'nothing']));
        await print(view, '\u001b[1 q');
        view.setReducedMotion(true);
        await frames();
        expect(await drawnDuring(view, BLINK_MS)).toEqual(new Set(['block']));
    });
});

describe('A blinking cursor and what programs ask for (A11Y-08.1)', () => {
    it('never blinks for a program when the user turned blinking off', async () => {
        const { view } = await prompt('WebGL');
        await print(view, '\u001b[5 q\u001b[?12h');
        expect(await drawnDuring(view, BLINK_MS)).toEqual(new Set(['bar']));
    });

    it('stays still when a program asks for a steady cursor', async () => {
        const { view } = await prompt('WebGL', { cursorBlink: true });
        await print(view, '\u001b[4 q');
        expect(await drawnDuring(view, BLINK_MS)).toEqual(new Set(['underline']));
    });

    it('stops, shown, 5 seconds after the last key, whatever a program asks for since', async () => {
        const { view } = await prompt('WebGL', { cursorBlink: true });
        await pause(BLINK_IDLE_MS);
        await print(view, '\u001b[1 q\u001b[?12h');
        expect(await drawnDuring(view, BLINK_MS)).toEqual(new Set(['block']));
        view.surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
        view.surface.dispatchEvent(
            new InputEvent('beforeinput', { inputType: 'insertText', data: 'a', bubbles: true, cancelable: true }),
        );
        expect(await drawnBlinking(view)).toEqual(new Set(['block', 'nothing']));
    });
});
