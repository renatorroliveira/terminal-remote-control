import { SelectionAutoScroll } from './selection-autoscroll';
import styles from './terminal-view.module.css';

/** How long after a press no line is laid, so a double-click's second press goes to the field itself. */
const PRESS_PAUSE_MS = 1_000;

/** A row of the field's text as laid out: where it starts and ends in the text, and where it is on screen. */
interface Row {
    readonly start: number;
    readonly end: number;
    readonly top: number;
    readonly height: number;
}

/**
 * Lets NVDA's and JAWS' mouse tracking read a multi-line text field on Windows (A11Y-06.5, A11Y-13.4). They ask
 * IAccessible2 for the character under the pointer, which Chromium finds only in text of the page's own, never in a text
 * field's (`AXPlatformNodeWin::get_offsetAtPoint`, Chromium 156). So while the pointer rests on the field with no button
 * down, the row under it is laid over the field as such text, unseen. It goes at the first press, scroll or edit; the
 * press that hit it, which Chromium no longer gives to the field, places the caret and selects as one in the field does.
 * Drop this once Chromium answers for text fields.
 */
export class LineUnderPointer {
    readonly #field: HTMLTextAreaElement;
    readonly #autoScroll: SelectionAutoScroll;
    #line: HTMLElement | undefined;
    #row: Row | undefined;
    #pressedAt = Number.NEGATIVE_INFINITY;

    /** Follows the pointer over `field`. */
    constructor(field: HTMLTextAreaElement) {
        this.#field = field;
        this.#autoScroll = new SelectionAutoScroll({
            bounds: () => field.getBoundingClientRect(),
            rowHeight: () => this.#rowHeight(),
            scrollSelection: (lines, clientX) => this.#scrollSelection(lines, clientX),
        });
    }

    /** Starts following the pointer over the element that holds the field; returns the function that stops. */
    listen(): () => void {
        const host = this.#field.parentElement ?? this.#field;
        const stop = new AbortController();
        const { signal } = stop;
        const drop = (): void => this.#drop();
        host.addEventListener('pointermove', (event) => this.#moved(event), { signal });
        host.addEventListener('pointerleave', drop, { signal });
        host.addEventListener('mousedown', (event) => this.#pressed(event, signal), { signal, capture: true });
        host.addEventListener('wheel', (event) => this.#wheel(event), { signal, capture: true, passive: false });
        for (const type of ['scroll', 'keydown', 'input'] as const) {
            this.#field.addEventListener(type, drop, { signal });
        }
        return () => {
            stop.abort();
            this.#autoScroll.stop();
            this.#drop();
        };
    }

    #moved(event: PointerEvent): void {
        if (event.buttons !== 0 || event.timeStamp - this.#pressedAt < PRESS_PAUSE_MS) {
            this.#drop();
            return;
        }
        const row = this.#rowAt(event.clientX, event.clientY);
        const shown = this.#row;
        if (row !== undefined && shown?.start === row.start && shown.end === row.end && shown.top === row.top) {
            return;
        }
        this.#drop();
        if (row !== undefined && row.end > row.start) {
            this.#lay(row);
        }
    }

    /** Lays the row's text over it in a new element, as a screen reader takes one it knows for the line it read. */
    #lay(row: Row): void {
        const line = document.createElement('div');
        line.className = styles['lineUnderPointer'] ?? '';
        line.textContent = this.#field.value.slice(row.start, row.end);
        const host = this.#field.offsetParent?.getBoundingClientRect();
        line.style.top = `${row.top - (host?.top ?? 0)}px`;
        line.style.left = `${this.#field.offsetLeft}px`;
        line.style.lineHeight = `${row.height}px`;
        this.#field.after(line);
        this.#line = line;
        this.#row = row;
    }

    #drop(): void {
        this.#line?.remove();
        this.#line = undefined;
        this.#row = undefined;
    }

    #pressed(event: MouseEvent, signal: AbortSignal): void {
        this.#pressedAt = event.timeStamp;
        const onLine = event.target === this.#line && this.#line !== undefined;
        this.#drop();
        if (!onLine || event.button !== 0) {
            return;
        }
        event.preventDefault();
        const offset = this.#offsetAt(event.clientX, event.clientY);
        this.#field.focus();
        if (event.shiftKey) {
            this.#selectTo(offset);
        } else {
            this.#field.setSelectionRange(offset, offset);
        }
        this.#followDrag(signal);
    }

    /** Extends the selection with the pointer until the button is up. */
    #followDrag(signal: AbortSignal): void {
        const drag = new AbortController();
        const during = { signal: AbortSignal.any([signal, drag.signal]) };
        const end = (): void => {
            drag.abort();
            this.#autoScroll.stop();
        };
        window.addEventListener(
            'mousemove',
            (event) => {
                if ((event.buttons & 1) === 0) {
                    end();
                    return;
                }
                this.#selectTo(this.#offsetAt(event.clientX, event.clientY));
                this.#autoScroll.move(event.clientX, event.clientY);
            },
            during,
        );
        window.addEventListener('mouseup', end, during);
        window.addEventListener('blur', end, during);
    }

    /** Selects from the end that stays, which review mode moves with its text as it loads another page. */
    #selectTo(offset: number): void {
        const { selectionStart, selectionEnd, selectionDirection } = this.#field;
        const anchor = selectionDirection === 'backward' ? selectionEnd : selectionStart;
        this.#field.setSelectionRange(
            Math.min(anchor, offset),
            Math.max(anchor, offset),
            offset < anchor ? 'backward' : 'forward',
        );
    }

    #scrollSelection(lines: number, clientX: number): void {
        const { top, bottom } = this.#field.getBoundingClientRect();
        this.#field.scrollBy(0, lines * this.#rowHeight());
        this.#selectTo(this.#offsetAt(clientX, lines < 0 ? top : bottom));
    }

    /** Gives a wheel turn on the line to the field, which Chromium would not scroll for it. */
    #wheel(event: WheelEvent): void {
        if (this.#line === undefined || event.target !== this.#line) {
            return;
        }
        event.preventDefault();
        this.#drop();
        const { height } = this.#field.getBoundingClientRect();
        const unit = [1, this.#rowHeight(), height][event.deltaMode] ?? 1;
        this.#field.scrollBy(0, event.deltaY * unit);
    }

    /** The row of text under the point; rows are all as tall as the field's line height. */
    #rowAt(x: number, y: number): Row | undefined {
        const { left, right, top: fieldTop, bottom } = this.#field.getBoundingClientRect();
        if (x < left || x >= right || y < fieldTop || y >= bottom) {
            return undefined;
        }
        const height = this.#rowHeight();
        const scrolled = fieldTop - this.#field.scrollTop;
        const top = scrolled + Math.floor((y - scrolled) / height) * height;
        const start = this.#caretAt(left, y);
        const end = this.#caretAt(left + this.#field.clientWidth - 1, y);
        const caret = start?.getClientRect();
        if (start === undefined || end === undefined || !caret) {
            return undefined;
        }
        // Below the last row the caret stays at the start of that row. At the start of a wrapped row it may show at the
        // end of the row above instead, which is the same place in the text.
        const above = caret.bottom <= top && caret.left <= left + 1;
        return above ? undefined : { start: start.offset, end: end.offset, top, height };
    }

    #rowHeight(): number {
        return Number.parseFloat(getComputedStyle(this.#field).lineHeight) || 1;
    }

    #offsetAt(x: number, y: number): number {
        const { left, right, top, bottom } = this.#field.getBoundingClientRect();
        const inside = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high - 1);
        return this.#caretAt(inside(x, left, right), inside(y, top, bottom))?.offset ?? this.#field.selectionEnd;
    }

    /** Where a press at the point would put the field's caret, with the line out of the way. */
    #caretAt(x: number, y: number): CaretPosition | undefined {
        this.#line?.style.setProperty('pointer-events', 'none');
        const caret = document.caretPositionFromPoint(x, y);
        this.#line?.style.removeProperty('pointer-events');
        return caret?.offsetNode === this.#field ? caret : undefined;
    }
}
