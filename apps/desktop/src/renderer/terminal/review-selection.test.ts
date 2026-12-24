import { afterEach, describe, expect, it } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import { REVIEW_PAGE_LINES, ReviewField, type ReviewFieldOptions } from './review-field';

/** Real keys and a real mouse in review mode, whose field holds one page of a longer buffer (A11Y-03.8, A11Y-04). */
const ROW = 20;
const ROWS = 10;
const PAGES = 4;
const TOTAL = REVIEW_PAGE_LINES * PAGES;
/** What a copy puts between lines. */
const EOL = navigator.platform.startsWith('Win') ? '\r\n' : '\n';
let field: ReviewField | undefined;

afterEach(() => {
    field?.close();
    document.body.replaceChildren();
});

interface Review {
    readonly element: HTMLTextAreaElement;
    readonly field: ReviewField;
    readonly buffer: { lines: string[]; dropped: number };
    readonly capped: { readonly lines: number; readonly seen: number }[];
}

/** Review mode over numbered lines, with the caret at the start of `cursorLine`. */
async function open(
    cursorLine: number,
    options: Pick<ReviewFieldOptions, 'isMac' | 'lineUnderPointer'> = {},
): Promise<Review> {
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;inset:0 auto auto 0;width:400px;height:${ROWS * ROW}px;font:16px/${ROW}px monospace`;
    host.style.setProperty('--trc-terminal-padding', '0px');
    document.body.append(host);
    const buffer = { lines: numbered(0, TOTAL), dropped: 0 };
    const capped: Review['capped'] = [];
    const read = () => {
        const { lines, dropped } = buffer;
        buffer.dropped = 0;
        return { lines, dropped, firstRows: lines.map((_, index) => index), cursorLine };
    };
    const review = new ReviewField(host, read, {
        ...options,
        onClose: () => undefined,
        onNewOutput: () => undefined,
        onCopyCapped: (lines, seen) => capped.push({ lines, seen }),
    });
    field = review;
    review.open('Review');
    await frames();
    return { element: review.element, field: review, buffer, capped };
}

function numbered(from: number, to: number): string[] {
    return Array.from({ length: to - from }, (_, index) => `line ${from + index}`);
}

function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

async function press(keys: string, times = 1): Promise<void> {
    for (let count = 0; count < times; count += 1) {
        await userEvent.keyboard(keys);
    }
    await frames();
}

/** What Copy, or Cut, puts on the clipboard: the page's own text, unless the browser is left to copy the selection. */
function copied({ element }: Review, type: 'copy' | 'cut' = 'copy'): string {
    const data = new DataTransfer();
    const event = new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData: data });
    element.dispatchEvent(event);
    return event.defaultPrevented ? data.getData('text/plain') : seen(element);
}

/** The selected text the OS and assistive technology get: the field's own selection. */
function seen(element: HTMLTextAreaElement): string {
    return element.value.slice(element.selectionStart, element.selectionEnd);
}

function lineAt(element: HTMLTextAreaElement, offset: number): string {
    const start = element.value.lastIndexOf('\n', offset - 1) + 1;
    return element.value.slice(start).split('\n')[0] ?? '';
}

/** Whether the line at an offset is on the part of the field that shows; the browser itself may cut a row's margin. */
function shows(element: HTMLTextAreaElement, offset: number): boolean {
    const row = element.value.slice(0, offset).split('\n').length - 1;
    const top = row * ROW - element.scrollTop;
    return top > -ROW / 4 && top + ROW < element.clientHeight + ROW / 4;
}

async function mouse(
    type: 'mouseMoved' | 'mousePressed' | 'mouseReleased',
    x: number,
    y: number,
    down = type !== 'mouseReleased',
): Promise<void> {
    const frame = window.frameElement?.getBoundingClientRect();
    const session = cdp() as unknown as { send(method: string, params: object): Promise<unknown> };
    await session.send('Input.dispatchMouseEvent', {
        type,
        x: x + (frame?.left ?? 0),
        y: y + (frame?.top ?? 0),
        button: type === 'mouseMoved' && !down ? 'none' : 'left',
        buttons: down ? 1 : 0,
        clickCount: 1,
    });
}

describe('Selecting with the keyboard in review mode, past the page it holds (A11Y-03.8, A11Y-04.6)', () => {
    it('extends down over page after page, and copies all of it', async () => {
        const review = await open(0);
        await press('{Shift>}{PageDown}{/Shift}', Math.ceil((REVIEW_PAGE_LINES * 1.5) / (ROWS - 2)));
        const text = copied(review);
        const lines = text.split(EOL);
        expect(lines.length).toBeGreaterThan(REVIEW_PAGE_LINES * 1.5);
        expect(lines.slice(0, -1)).toEqual(numbered(0, lines.length - 1));
        expect(text.endsWith(seen(review.element).replaceAll('\n', EOL))).toBe(true);
        expect(shows(review.element, review.element.selectionEnd)).toBe(true);
    });

    it('extends up over page after page, and keeps the end where the selection began', async () => {
        const review = await open(TOTAL - 1);
        await press('{End}');
        await press('{Shift>}{PageUp}{/Shift}', Math.ceil((REVIEW_PAGE_LINES * 1.5) / (ROWS - 2)));
        const lines = copied(review).split(EOL);
        expect(lines.length).toBeGreaterThan(REVIEW_PAGE_LINES * 1.5);
        expect(lines.slice(1)).toEqual(numbered(TOTAL - lines.length + 1, TOTAL));
        expect(shows(review.element, review.element.selectionStart)).toBe(true);
    });

    it('extends to the end and to the start of the whole buffer from where the selection began', async () => {
        const review = await open(700);
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        expect(copied(review)).toBe(numbered(700, TOTAL).join(EOL));
        expect(lineAt(review.element, review.element.selectionEnd)).toBe(`line ${TOTAL - 1}`);
        expect(shows(review.element, review.element.selectionEnd)).toBe(true);
        await press('{Control>}{Shift>}{Home}{/Shift}{/Control}');
        expect(copied(review)).toBe(`${numbered(0, 700).join(EOL)}${EOL}`);
        expect(shows(review.element, 0)).toBe(true);
    });

    it('goes on from the end that moves, a line more or less', async () => {
        const review = await open(700);
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        await press('{Shift>}{ArrowUp}{/Shift}');
        expect(copied(review).split(EOL).slice(0, -1)).toEqual(numbered(700, TOTAL - 2));
    });

    it('takes the Command keys, and Shift+Home and Shift+End, to the ends of the buffer on macOS', async () => {
        const review = await open(700, { isMac: true });
        await press('{Meta>}{Shift>}{ArrowDown}{/Shift}{/Meta}');
        expect(copied(review)).toBe(numbered(700, TOTAL).join(EOL));
        await press('{ArrowRight}');
        await press('{Shift>}{Home}{/Shift}');
        expect(copied(review)).toBe(numbered(0, TOTAL).join(EOL));
    });

    it('leaves the caret at the end of the selection an arrow key points to, however far away', async () => {
        const review = await open(700);
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        await press('{ArrowLeft}');
        expect(review.element.selectionStart).toBe(review.element.selectionEnd);
        expect(lineAt(review.element, review.element.selectionStart)).toBe('line 700');
        expect(shows(review.element, review.element.selectionStart)).toBe(true);
    });
});

describe('Select All in review mode (A11Y-04.1, A11Y-04.7)', () => {
    it('selects the whole buffer, of which the OS sees the page, and says how much Copy took', async () => {
        const review = await open(700);
        document.execCommand('selectAll');
        await frames();
        expect(review.element.value.split('\n')).toHaveLength(REVIEW_PAGE_LINES);
        expect(seen(review.element)).toBe(review.element.value);
        expect(copied(review)).toBe(numbered(0, TOTAL).join(EOL));
        expect(copied(review, 'cut')).toBe(numbered(0, TOTAL).join(EOL));
        expect(review.capped).toEqual([
            { lines: TOTAL, seen: REVIEW_PAGE_LINES },
            { lines: TOTAL, seen: REVIEW_PAGE_LINES },
        ]);
    });

    it('says how many of the copied lines assistive technology sees, when they fill only a part of the page', async () => {
        const review = await open(700);
        await press('{Shift>}{ArrowDown}{/Shift}', 420);
        const visible = seen(review.element).split('\n').length;
        copied(review);
        expect(visible).toBeLessThan(421);
        expect(review.capped).toEqual([{ lines: 421, seen: visible }]);
    });

    it('works from a selection that already fills the page, and from the keyboard', async () => {
        const review = await open(700);
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        document.execCommand('selectAll');
        await frames();
        expect(copied(review)).toBe(numbered(0, TOTAL).join(EOL));
        await press('{ArrowRight}');
        expect(lineAt(review.element, review.element.selectionEnd)).toBe(`line ${TOTAL - 1}`);
        await press('{Control>}a{/Control}');
        expect(copied(review)).toBe(numbered(0, TOTAL).join(EOL));
    });

    it('works after a press of another button, whose release a menu can keep from the page', async () => {
        const review = await open(700);
        review.element.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true }));
        document.execCommand('selectAll');
        await frames();
        expect(copied(review)).toBe(numbered(0, TOTAL).join(EOL));
    });

    it('leaves a selection within the page to the browser, with nothing to say', async () => {
        const review = await open(700);
        await press('{Shift>}{ArrowDown}{/Shift}');
        expect(copied(review)).toBe('line 700\n');
        expect(review.capped).toEqual([]);
    });
});

describe('Selecting with the mouse in review mode (A11Y-04.1)', () => {
    it.each([
        { pointer: 'over the field', lineUnderPointer: false },
        { pointer: 'over the line laid under it on Windows', lineUnderPointer: true },
    ])('keeps the start of a drag that scrolls on to other pages, begun $pointer', async ({ lineUnderPointer }) => {
        const review = await open(REVIEW_PAGE_LINES, { lineUnderPointer });
        const { element } = review;
        element.scrollTop = element.scrollHeight;
        await frames();
        const first = lineAt(element, element.value.split('\n').slice(0, -ROWS).join('\n').length + 1);
        await mouse('mouseMoved', 1, ROW / 2, false);
        await frames();
        await mouse('mousePressed', 1, ROW / 2);
        await mouse('mouseMoved', 60, ROWS * ROW - 5);
        await expect
            .poll(
                async () => {
                    await mouse('mouseMoved', 60 + (Date.now() % 2), ROWS * ROW + 30);
                    return copied(review).split(EOL).length;
                },
                { timeout: 14_000, interval: 50 },
            )
            .toBeGreaterThan(REVIEW_PAGE_LINES / 2 + 20);
        await mouse('mouseReleased', 60, ROWS * ROW + 30);
        await frames();
        const lines = copied(review).split(EOL);
        expect(lines[0]).toBe(first);
        const from = Number(first.slice('line '.length));
        expect(lines.slice(0, -1)).toEqual(numbered(from, from + lines.length - 1));
    });

    it('starts anew at a click, and extends to a Shift+click', async () => {
        const review = await open(700);
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        await mouse('mousePressed', 1, ROW / 2);
        await mouse('mouseReleased', 1, ROW / 2);
        await frames();
        expect(copied(review)).toBe('');
        const clicked = lineAt(review.element, review.element.selectionStart);
        await press('{Shift>}{ArrowDown}{/Shift}');
        expect(copied(review)).toBe(`${clicked}${EOL}`.replaceAll(EOL, '\n'));
    });
});

describe('Selecting while output drops the oldest lines (A11Y-03.5, A11Y-04.5)', () => {
    it('extends to the newest line from the line where the selection began', async () => {
        const review = await open(700);
        review.buffer.lines = numbered(300, TOTAL + 300);
        review.buffer.dropped = 300;
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        expect(copied(review)).toBe(numbered(700, TOTAL + 300).join(EOL));
    });

    it('starts at the first line left when the one where it began is gone', async () => {
        const review = await open(700);
        review.buffer.lines = numbered(900, TOTAL + 900);
        review.buffer.dropped = 900;
        await press('{Control>}{Shift>}{End}{/Shift}{/Control}');
        expect(copied(review)).toBe(numbered(900, TOTAL + 900).join(EOL));
    });
});
