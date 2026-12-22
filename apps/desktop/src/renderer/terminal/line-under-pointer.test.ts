import { afterEach, describe, expect, it } from 'vitest';
import { cdp } from 'vitest/browser';
import { ReviewField } from './review-field';

const ROW = 20;
const COLUMN = 10;
let field: ReviewField | undefined;

afterEach(() => {
    field?.close();
    document.body.replaceChildren();
});

/** Waits until the page has drawn what changed. */
function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** Review mode over `lines`, in a monospaced field of 20 px rows at the page's corner. */
async function open(lines: readonly string[]) {
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;inset:0 auto auto 0;width:400px;height:200px;font:16px/${ROW}px monospace`;
    host.style.setProperty('--trc-terminal-padding', '0px');
    document.body.append(host);
    const text = () => ({ lines, firstRows: lines.map((_, index) => index), cursorLine: 0 });
    field = new ReviewField(host, text, {
        onClose: () => undefined,
        onNewOutput: () => undefined,
        lineUnderPointer: true,
    });
    field.open('Review');
    await frames();
    return { host, element: field.element, line: () => host.querySelector('div') };
}

type Mouse = 'mouseMoved' | 'mousePressed' | 'mouseReleased' | 'mouseWheel';

/** Moves or presses the real mouse at a point of this test's frame. */
async function mouse(type: Mouse, x: number, y: number, extra: Readonly<Record<string, unknown>> = {}): Promise<void> {
    const frame = window.frameElement?.getBoundingClientRect();
    const session = cdp() as unknown as { send(method: string, params: object): Promise<unknown> };
    const pressed = type === 'mousePressed' || type === 'mouseReleased';
    await session.send('Input.dispatchMouseEvent', {
        type,
        x: x + (frame?.left ?? 0),
        y: y + (frame?.top ?? 0),
        ...(pressed ? { button: 'left', clickCount: 1 } : {}),
        ...extra,
    });
    await frames();
}

const selected = (element: HTMLTextAreaElement): string =>
    element.value.slice(element.selectionStart, element.selectionEnd);

describe('LineUnderPointer: the review field’s row under the pointer as text (A11Y-06.5, A11Y-13.4)', () => {
    it('lays the row’s own text exactly over it, one row at a time, and nothing on an empty row', async () => {
        const { line } = await open(['first line', 'second line', '', 'fourth']);
        await mouse('mouseMoved', 30, ROW + 5);
        const laid = line();
        expect(laid?.textContent).toBe('second line');
        expect(laid?.getBoundingClientRect()).toMatchObject({ left: 0, top: ROW, height: ROW });
        expect(document.elementFromPoint(30, ROW + 5)).toBe(laid);
        await mouse('mouseMoved', 60, ROW + 9);
        expect(line()).toBe(laid);
        await mouse('mouseMoved', 30, 5);
        expect(line()?.textContent).toBe('first line');
        await mouse('mouseMoved', 30, 2 * ROW + 5);
        expect(line()).toBeNull();
        await mouse('mouseMoved', 30, 4 * ROW + 5);
        expect(line()).toBeNull();
    });

    it('lays only the part of a wrapped line that its row shows', async () => {
        const { line, element } = await open(['w'.repeat(90)]);
        await mouse('mouseMoved', 30, 5);
        const width = (line()?.getBoundingClientRect().width ?? 0) / (line()?.textContent?.length ?? 1);
        await mouse('mouseMoved', 30, ROW + 5);
        const [columns, rest] = [Math.floor(element.clientWidth / width), line()?.textContent?.length];
        expect(rest).toBe(Math.min(columns, 90 - columns));
        expect(line()?.getBoundingClientRect().top).toBe(ROW);
    });

    it('gives the press that hits the row to the field: the caret, then a drag, then Shift+click', async () => {
        const { element, line } = await open(['first line', 'second line']);
        element.blur();
        await mouse('mouseMoved', 2, ROW + 5);
        expect(line()).not.toBeNull();
        await mouse('mousePressed', 2, ROW + 5, { buttons: 1 });
        expect(document.activeElement).toBe(element);
        expect([element.selectionStart, element.selectionEnd]).toEqual([11, 11]);
        expect(line()).toBeNull();
        await mouse('mouseMoved', 390, ROW + 5, { button: 'left', buttons: 1 });
        await mouse('mouseReleased', 390, ROW + 5);
        expect(selected(element)).toBe('second line');
        await new Promise((resolve) => setTimeout(resolve, 1_100));
        await mouse('mouseMoved', 1, 5);
        expect(line()).not.toBeNull();
        await mouse('mousePressed', 1, 5, { buttons: 1, modifiers: 8 });
        await mouse('mouseReleased', 1, 5, { modifiers: 8 });
        expect([selected(element), element.selectionDirection]).toEqual(['first line\n', 'backward']);
    });

    it('leaves the second press of a double-click to the field, which selects the word', async () => {
        const { element } = await open(['first line', 'second line']);
        await mouse('mouseMoved', 20, ROW + 5);
        await mouse('mousePressed', 20, ROW + 5, { buttons: 1 });
        await mouse('mouseReleased', 20, ROW + 5);
        await mouse('mouseMoved', 21, ROW + 5);
        await mouse('mousePressed', 21, ROW + 5, { buttons: 1, clickCount: 2 });
        await mouse('mouseReleased', 21, ROW + 5, { clickCount: 2 });
        expect(selected(element).trim()).toBe('second');
    });

    it('scrolls the field for a wheel turn on the row, and goes away', async () => {
        const { element, line } = await open(Array.from({ length: 60 }, (_, index) => `line ${index}`));
        await mouse('mouseMoved', COLUMN, ROW + 5);
        const before = element.scrollTop;
        await mouse('mouseWheel', COLUMN, ROW + 5, { deltaX: 0, deltaY: 3 * ROW });
        await expect.poll(() => element.scrollTop).toBe(before + 3 * ROW);
        expect(line()).toBeNull();
    });

    it('goes away on a key and when review mode closes', async () => {
        const { host, element, line } = await open(['first line']);
        await mouse('mouseMoved', 30, 5);
        element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        expect(line()).toBeNull();
        await mouse('mouseMoved', 40, 5);
        field?.close();
        expect(host.childElementCount).toBe(0);
    });
});
