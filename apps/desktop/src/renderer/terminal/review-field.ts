import { keepReadOnly } from '../ui/read-only-text';
import type { BufferText } from './buffer-text';
import { LineUnderPointer } from './line-under-pointer';
import {
    type FieldSelection,
    isBefore,
    ReviewPage,
    type ReviewPosition,
    type ReviewSelection,
    selectedText,
    selectionBetween,
} from './review-page';
import styles from './terminal-view.module.css';

export { REVIEW_PAGE_LINES, type ReviewPosition } from './review-page';

/** The keys that move the caret, or with Shift an end of the selection. */
const CARET_KEYS: ReadonlySet<string> = new Set([
    'ArrowLeft',
    'ArrowUp',
    'ArrowRight',
    'ArrowDown',
    'Home',
    'End',
    'PageUp',
    'PageDown',
]);
/** The end of the text these keys go to with Command, and those with Control. */
const COMMAND_ENDS: Readonly<Record<string, TextEnd | undefined>> = { ArrowUp: 'start', ArrowDown: 'end' };
const CONTROL_ENDS: Readonly<Record<string, TextEnd | undefined>> = { Home: 'start', End: 'end' };
/** The line break of copied text, as the browser and xterm.js copy it. */
const COPIED_LINE_BREAK = navigator.platform.startsWith('Win') ? '\r\n' : '\n';
const TEXT_START: ReviewPosition = { line: 0, column: 0 };

type TextEnd = 'start' | 'end';

/** What review mode reads: the buffer's text, and how much of what it read before is gone. */
export interface ReviewText extends BufferText {
    /** How many of the first lines of the last reading the buffer has dropped since; none without it. */
    readonly dropped?: number;
}

/** What review mode reports. */
export interface ReviewFieldOptions {
    /** The user pressed Escape. */
    readonly onClose: () => void;
    /** Output arrived while review mode was open: once, until the user goes to the end (A11Y-03.5). */
    readonly onNewOutput: () => void;
    /** The user selected this text, or a command did for them (P-130); not called for what find selects. */
    readonly onSelected?: ((text: string) => void) | undefined;
    /** A copy took this many lines, of which the OS sees only `seen` selected, those on the page (A11Y-04.7). */
    readonly onCopyCapped?: (lines: number, seen: number) => void;
    /** Whether the pointer needs the row under it as text of the page's own to be read, as on Windows (A11Y-13.4). */
    readonly lineUnderPointer?: boolean;
    /** Whether Shift+Home and Shift+End select to the ends of the whole text, as in macOS' text fields. */
    readonly isMac?: boolean;
}

/**
 * Review mode (A11Y-03): the scrollback and screen as a read-only, multi-line text field that screen readers, braille
 * displays and the keyboard read with their usual text commands. It holds a page of logical lines around the caret
 * and loads the next page as the caret nears an edge; Command+Up and Command+Down (Control+Home and End) reach the
 * start and the end of the whole buffer. Output that arrives while it is open never moves it.
 *
 * What is selected can be longer than the page. The field's own selection, which the OS and assistive technology see,
 * is the part of it on the page (A11Y-04.7); the whole is kept here, follows whatever changes the field's, and is what
 * a copy takes (A11Y-04.6).
 */
export class ReviewField {
    /** The text field. */
    readonly element: HTMLTextAreaElement;
    readonly #host: HTMLElement;
    readonly #read: () => ReviewText;
    readonly #options: ReviewFieldOptions;
    readonly #cleanups: (() => void)[] = [];
    #lines: readonly string[] = [];
    #page = new ReviewPage([], 0);
    #selection: ReviewSelection = selectionBetween(TEXT_START, TEXT_START);
    /** The field's selection as this last set or read it. */
    #known: FieldSelection | undefined;
    /** Whether the mouse button is down, and whether what it selects starts afresh there. */
    #pressed = false;
    #startsAfresh = false;
    /** Whether the browser is about to select everything. */
    #selectsAll = false;
    #noticed = false;
    /** The selection last reported, or that Find made, while it lasts. */
    #reported: string | undefined;

    /** A review field for `host`, reading the buffer with `read`. */
    constructor(host: HTMLElement, read: () => ReviewText, options: ReviewFieldOptions) {
        this.#host = host;
        this.#read = read;
        this.#options = options;
        this.element = createField();
    }

    /** Whether review mode is open. */
    get isOpen(): boolean {
        return this.element.isConnected;
    }

    /** Opens review mode named `label`, with the caret on the line that holds the terminal cursor (A11Y-03.3). */
    open(label: string): void {
        const text = this.#read();
        const caret = { line: text.cursorLine, column: 0 };
        this.#lines = text.lines;
        this.#noticed = false;
        this.element.setAttribute('aria-label', label);
        this.#host.append(this.element);
        this.#listen();
        this.#select(selectionBetween(caret, caret), caret);
        this.element.focus();
    }

    /** Closes review mode. */
    close(): void {
        for (const cleanup of this.#cleanups.splice(0)) {
            cleanup();
        }
        this.element.remove();
    }

    /** Moves keyboard focus to the field. */
    focus(): void {
        this.element.focus();
    }

    /** Makes a change to how the text looks, such as its size, after which the caret is where it was in view. */
    restyle(change: () => void): void {
        if (!this.isOpen) {
            change();
            return;
        }
        this.#follow();
        this.#keepInView(movingEnd(this.#selection), change);
    }

    /** Records output that arrived: a notice once, until the user goes to the end (A11Y-03.5). */
    output(): void {
        if (this.isOpen && !this.#noticed) {
            this.#noticed = true;
            this.#options.onNewOutput();
        }
    }

    /** Selects columns `start` to `end` of a line, loading its page, as find does (A11Y-03.6). */
    select(line: number, start: number, end: number): void {
        this.#lines = this.#read().lines;
        this.#select(selectionBetween({ line, column: start }, { line, column: end }), { line, column: start });
        this.#reported = this.#selectionKey();
    }

    /** Selects from `anchor` to `focus`, each a line and a column, loading the anchor's page (US-5.2.1). */
    selectLines(anchor: ReviewPosition, focus: ReviewPosition): void {
        this.#lines = this.#read().lines;
        this.#select(selectionBetween(anchor, focus), anchor);
        this.#report();
    }

    /** The line the caret is on, or where the selection starts, counted from the buffer's first line. */
    caretLine(): number {
        this.#follow();
        return this.#selection.start.line;
    }

    #listen(): void {
        const stop = new AbortController();
        const { signal } = stop;
        const { element } = this;
        // Before the field takes it over: the line under the pointer, which lies over the field, does so by itself.
        this.#host.addEventListener('mousedown', (event) => this.#press(event), { signal, capture: true });
        window.addEventListener('mouseup', () => this.#release(), { signal });
        // Dragging the selected text itself away ends without a mouseup.
        element.addEventListener('dragend', () => this.#release(), { signal });
        element.addEventListener('keydown', (event) => this.#key(event), { signal });
        element.addEventListener('keyup', () => this.#selected(), { signal });
        element.addEventListener('selectstart', () => this.#selectionStarts(), { signal });
        for (const type of ['select', 'selectionchange', 'keyup', 'mouseup'] as const) {
            element.addEventListener(type, () => this.#follow(), { signal });
        }
        for (const type of ['copy', 'cut'] as const) {
            element.addEventListener(type, (event) => this.#copy(event), { signal });
        }
        if (this.#options.lineUnderPointer === true) {
            this.#cleanups.push(new LineUnderPointer(element).listen());
        }
        this.#cleanups.push(() => stop.abort());
    }

    #press({ button, shiftKey }: MouseEvent): void {
        if (button === 0) {
            this.#follow();
            this.#pressed = true;
            this.#startsAfresh = !shiftKey;
        }
    }

    #release(): void {
        this.#pressed = false;
        this.#selected();
    }

    /** Select All starts a selection too, and makes it right after this event; a press with the mouse is no Select All. */
    #selectionStarts(): void {
        this.#selectsAll = !this.#pressed;
    }

    #selected(): void {
        if (document.activeElement === this.element) {
            this.#follow();
            this.#report();
        }
    }

    /** Reports the selection unless it is the one reported last: PRIMARY may hold another app's since (P-130). */
    #report(): void {
        const selection = this.#selectionKey();
        if (selection !== undefined && selection !== this.#reported) {
            this.#options.onSelected?.(selectedText(this.#lines, this.#selection, '\n'));
        }
        this.#reported = selection;
    }

    /** Where the selection starts and ends in the buffer's text, or undefined when it is empty. */
    #selectionKey(): string | undefined {
        const { start, end } = this.#selection;
        return isBefore(start, end) ? `${start.line}:${start.column}/${end.line}:${end.column}` : undefined;
    }

    /** Copies a selection that is longer than the page whole; the browser copies any other. */
    #copy(event: ClipboardEvent): void {
        this.#follow();
        const { start, end } = this.#selection;
        if (event.clipboardData === null || (this.#page.holds(start) && this.#page.holds(end))) {
            return;
        }
        event.preventDefault();
        event.clipboardData.setData('text/plain', selectedText(this.#lines, this.#selection, COPIED_LINE_BREAK));
        this.#options.onCopyCapped?.(end.line - start.line + 1, this.#linesSeen());
    }

    /** How many of the selected lines are on the page. */
    #linesSeen(): number {
        const { selectionStart, selectionEnd } = this.element;
        return selectionStart === selectionEnd
            ? 0
            : this.#page.positionAt(selectionEnd).line - this.#page.positionAt(selectionStart).line + 1;
    }

    #key(event: KeyboardEvent): void {
        const end = this.#textEndOf(event);
        if (event.key === 'Escape') {
            event.preventDefault();
            this.#options.onClose();
        } else if (end !== undefined) {
            event.preventDefault();
            this.#goTo(end, event.shiftKey);
        } else if (CARET_KEYS.has(event.key)) {
            this.#prepareFor(event);
        }
    }

    /** The end of the whole text a key goes to, or with Shift selects to. */
    #textEndOf({ key, altKey, ctrlKey, metaKey, shiftKey }: KeyboardEvent): TextEnd | undefined {
        const onCommand = metaKey && !altKey ? COMMAND_ENDS[key] : undefined;
        const onControl = ctrlKey || (shiftKey && this.#options.isMac === true) ? CONTROL_ENDS[key] : undefined;
        return onCommand ?? onControl;
    }

    /**
     * Loads the page with the end of the selection that a key is about to move, or that it leaves the caret at, so that
     * the browser starts from there, however far from the page shown that end is.
     */
    #prepareFor({ key, shiftKey }: KeyboardEvent): void {
        this.#startsAfresh = false;
        this.#follow();
        const { start, end } = this.#selection;
        const back = key === 'ArrowLeft' || key === 'ArrowUp';
        const on = key === 'ArrowRight' || key === 'ArrowDown';
        const from = shiftKey || !(back || on) ? movingEnd(this.#selection) : back ? start : end;
        if (!this.#page.holds(from)) {
            this.#load(from);
        }
    }

    /** Goes to an end of the whole buffer, or selects to it from the end of the selection that stays. */
    #goTo(textEnd: TextEnd, select: boolean): void {
        this.#follow();
        const stays = this.#stayingEnd(textEnd);
        const { lines, dropped = 0 } = this.#read();
        this.#lines = lines;
        this.#noticed = this.#noticed && textEnd === 'start';
        const to = textEnd === 'start' ? TEXT_START : endOf(lines);
        const from = stays.line < dropped ? TEXT_START : { line: stays.line - dropped, column: stays.column };
        this.#select(selectionBetween(select ? from : to, to), to);
    }

    /** The end that stays as the user selects to an end of the text; on macOS a selection only grows by that. */
    #stayingEnd(textEnd: TextEnd): ReviewPosition {
        const { start, end, backward } = this.#selection;
        const endStays = this.#options.isMac === true ? textEnd === 'start' : backward;
        return endStays ? end : start;
    }

    #select(selection: ReviewSelection, around: ReviewPosition): void {
        this.#selection = selection;
        this.#load(around);
    }

    /** Takes over what changed the field's selection, and loads the next page as the end that moved nears an edge. */
    #follow(): void {
        if (this.#takeFieldSelection() && this.#page.outgrownBy(movingEnd(this.#selection))) {
            this.#load(movingEnd(this.#selection));
        }
    }

    /**
     * Takes over the field's selection if the user or assistive technology changed it; true if an end of it moved. What
     * lies off the page stays selected with it, unless the pointer began anew.
     */
    #takeFieldSelection(): boolean {
        const own = fieldSelection(this.element);
        const all = this.#selectsAll && own.selectionStart === 0 && own.selectionEnd === this.#page.text.length;
        this.#selectsAll = false;
        if (all) {
            this.#known = own;
            this.#selection = selectionBetween(TEXT_START, endOf(this.#lines));
            this.#report();
            return false;
        }
        if (isSame(own, this.#known)) {
            return false;
        }
        this.#known = own;
        this.#selection = this.#page.selectionOf(own, this.#startsAfresh ? undefined : this.#selection);
        this.#startsAfresh = false;
        return true;
    }

    /** Loads the page around a place, which stays in view, and selects what of the selection is on it. */
    #load(around: ReviewPosition): void {
        const { element } = this;
        this.#keepInView(around, () => {
            this.#page = new ReviewPage(this.#lines, around.line);
            element.value = this.#page.text;
            const { start, end, backward } = this.#selection;
            element.setSelectionRange(
                this.#page.offsetOf(start),
                this.#page.offsetOf(end),
                backward ? 'backward' : 'forward',
            );
        });
        this.#known = fieldSelection(element);
    }

    /**
     * Makes a change that moves the text, and scrolls so that a place stays where it was in view, or comes into view:
     * the browser leaves the field scrolled as far as before.
     */
    #keepInView(place: ReviewPosition, change: () => void): void {
        const inView = this.#placeInView(place);
        change();
        this.element.scrollTop = this.#bottomOf(place) - inView;
    }

    /** How far down the view of the field the row that shows a place ends, or the middle when it is not in view. */
    #placeInView(place: ReviewPosition): number {
        const { clientHeight, scrollTop } = this.element;
        const row = Number.parseFloat(getComputedStyle(this.element).lineHeight) || 0;
        const bottom = this.#page.holds(place) ? this.#bottomOf(place) - scrollTop : 0;
        return bottom > 0 && bottom < clientHeight + row
            ? Math.min(Math.max(bottom, row), clientHeight)
            : clientHeight / 2;
    }

    /** How far below the top of the page's text the row that shows a place ends, which lines that wrap move down. */
    #bottomOf(place: ReviewPosition): number {
        const ruler = this.element.cloneNode() as HTMLTextAreaElement;
        ruler.style.cssText += `;visibility:hidden;height:0;width:${this.element.offsetWidth}px`;
        ruler.setAttribute('aria-hidden', 'true');
        ruler.value = this.#page.text.slice(0, this.#page.offsetOf(place));
        this.element.after(ruler);
        const { scrollHeight } = ruler;
        ruler.remove();
        return scrollHeight;
    }
}

function movingEnd({ start, end, backward }: ReviewSelection): ReviewPosition {
    return backward ? start : end;
}

function fieldSelection({ selectionStart, selectionEnd, selectionDirection }: FieldSelection): FieldSelection {
    return { selectionStart, selectionEnd, selectionDirection };
}

function isSame(one: FieldSelection, other: FieldSelection | undefined): boolean {
    return (
        one.selectionStart === other?.selectionStart &&
        one.selectionEnd === other.selectionEnd &&
        one.selectionDirection === other.selectionDirection
    );
}

function endOf(lines: readonly string[]): ReviewPosition {
    const line = Math.max(0, lines.length - 1);
    return { line, column: lines[line]?.length ?? 0 };
}

function createField(): HTMLTextAreaElement {
    const field = document.createElement('textarea');
    keepReadOnly(field);
    field.dataset['review'] = '';
    field.spellcheck = false;
    field.className = styles['review'] ?? '';
    field.setAttribute('autocapitalize', 'off');
    field.setAttribute('autocorrect', 'off');
    return field;
}
