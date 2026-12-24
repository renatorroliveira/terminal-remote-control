/** How many logical lines review mode holds at once (A11Y-03.2, S3a). */
export const REVIEW_PAGE_LINES = 500;
/** How close to a page edge the caret gets before the next page loads. */
const EDGE_LINES = 50;

/** A place in review mode's text: a logical line, counted from the buffer's first, and a column in it. */
export interface ReviewPosition {
    readonly line: number;
    readonly column: number;
}

/** A selection in review mode's text by its ends in reading order, which are one place when it is only a caret. */
export interface ReviewSelection {
    readonly start: ReviewPosition;
    readonly end: ReviewPosition;
    /** Whether the start is the end that moves. */
    readonly backward: boolean;
}

/** The field's own selection, by offsets in the page's text. */
export type FieldSelection = Pick<HTMLTextAreaElement, 'selectionStart' | 'selectionEnd' | 'selectionDirection'>;

/** The part of the text that review mode's field holds: up to {@link REVIEW_PAGE_LINES} lines around one of them. */
export class ReviewPage {
    /** The page's text as the field has it. */
    readonly text: string;
    readonly #lines: readonly string[];
    readonly #first: number;
    /** Where each line starts in the page's text. */
    readonly #offsets: readonly number[];

    /** The page of `lines` with `line` in its middle, or as near to it as the ends of the text allow. */
    constructor(lines: readonly string[], line: number) {
        const centered = line - Math.floor(REVIEW_PAGE_LINES / 2);
        this.#lines = lines;
        this.#first = Math.max(0, Math.min(centered, lines.length - REVIEW_PAGE_LINES));
        const page = lines.slice(this.#first, this.#first + REVIEW_PAGE_LINES);
        const offsets: number[] = [];
        let offset = 0;
        for (const text of page) {
            offsets.push(offset);
            offset += text.length + 1;
        }
        this.#offsets = offsets;
        this.text = page.join('\n');
    }

    /** Whether a place is on the page. */
    holds({ line }: ReviewPosition): boolean {
        return line >= this.#first && line < this.#end;
    }

    /** Whether a place is off the page, or so near an edge that more text lies beyond, that another page should load. */
    outgrownBy({ line }: ReviewPosition): boolean {
        const nearTop = line - this.#first < EDGE_LINES && this.#first > 0;
        const nearBottom = this.#end - line <= EDGE_LINES && this.#end < this.#lines.length;
        return nearTop || nearBottom;
    }

    /** The offset in the page's text of a place; one off the page is at the end of the page nearest to it. */
    offsetOf({ line, column }: ReviewPosition): number {
        if (line < this.#first) {
            return 0;
        }
        if (line >= this.#end) {
            return this.text.length;
        }
        const length = this.#lines[line]?.length ?? 0;
        return (this.#offsets[line - this.#first] ?? 0) + Math.min(column, length);
    }

    /** The place at an offset in the page's text. */
    positionAt(offset: number): ReviewPosition {
        let index = 0;
        while (index + 1 < this.#offsets.length && (this.#offsets[index + 1] ?? 0) <= offset) {
            index += 1;
        }
        return { line: this.#first + index, column: offset - (this.#offsets[index] ?? 0) };
    }

    /**
     * The selection the field's own stands for. An end at the page's edge that stood for one of `before` further on
     * goes on standing for it.
     */
    selectionOf(
        { selectionStart, selectionEnd, selectionDirection }: FieldSelection,
        before: ReviewSelection | undefined,
    ): ReviewSelection {
        const [start, end] = [this.positionAt(selectionStart), this.positionAt(selectionEnd)];
        const selects = selectionStart < selectionEnd;
        const goesOnUp = selects && selectionStart === 0 && before !== undefined && isBefore(before.start, start);
        const goesOnDown =
            selects && selectionEnd === this.text.length && before !== undefined && isBefore(end, before.end);
        return {
            start: goesOnUp ? before.start : start,
            end: goesOnDown ? before.end : end,
            backward: selectionDirection === 'backward',
        };
    }

    get #end(): number {
        return this.#first + this.#offsets.length;
    }
}

/** Whether a place comes before another. */
export function isBefore(one: ReviewPosition, other: ReviewPosition): boolean {
    return one.line < other.line || (one.line === other.line && one.column < other.column);
}

/** The selection from the end that stays, `anchor`, to the one that moves. */
export function selectionBetween(anchor: ReviewPosition, focus: ReviewPosition): ReviewSelection {
    return isBefore(focus, anchor)
        ? { start: focus, end: anchor, backward: true }
        : { start: anchor, end: focus, backward: false };
}

/** The selected part of `lines`, with `lineBreak` between them. */
export function selectedText(lines: readonly string[], { start, end }: ReviewSelection, lineBreak: string): string {
    if (start.line === end.line) {
        return (lines[start.line] ?? '').slice(start.column, end.column);
    }
    const first = (lines[start.line] ?? '').slice(start.column);
    const last = (lines[end.line] ?? '').slice(0, end.column);
    return [first, ...lines.slice(start.line + 1, end.line), last].join(lineBreak);
}
