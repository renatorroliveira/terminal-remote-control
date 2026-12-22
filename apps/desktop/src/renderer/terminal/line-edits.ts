import type { Terminal } from '@xterm/xterm';
import { cellLine, logicalEnd, logicalLine, logicalStart } from './buffer-lines';
import { columnToOffset } from './text-geometry';

/** An edit of the line at the cursor: characters to delete on either side of it, then text to type (A11Y-09.6). */
export interface LineEdit {
    readonly before: number;
    readonly after: number;
    readonly text: string;
}

/** What an input method, dictation or an on-screen keyboard is about to do to the text surface. */
export type SurfaceEdit =
    /** Typing or a single delete at the cursor, which the event itself describes. */
    | { readonly kind: 'plain' }
    /** A change to text beside the cursor. */
    | { readonly kind: 'edit'; readonly edit: LineEdit }
    /** A change to other text, which no key a program reads can make. */
    | { readonly kind: 'elsewhere' };

const PLAIN: SurfaceEdit = { kind: 'plain' };
const ELSEWHERE: SurfaceEdit = { kind: 'elsewhere' };
const NOTHING: SurfaceEdit = { kind: 'edit', edit: { before: 0, after: 0, text: '' } };
const DELETE_BEFORE = '\u007f';
const DELETE_AFTER = '\u001b[3~';

/** The bytes that make `edit` at the cursor of a program's line editor. */
export function editBytes({ before, after, text }: LineEdit): string {
    return `${DELETE_BEFORE.repeat(before)}${DELETE_AFTER.repeat(after)}${text}`;
}

/** The text surface's rows, as {@link LineEdits} reads them. */
export interface EditedRows {
    readonly terminal: Terminal;
    /** The element that shows a buffer row, when one does. */
    readonly element: (row: number) => HTMLElement | undefined;
    /** All the text the surface shows. */
    readonly text: () => string;
    /** The row and the text offset a point of the DOM is at. */
    readonly point: (node: Node, offset: number) => { readonly row: number; readonly offset: number } | undefined;
    /** Whether the user made the surface's selection in the terminal, with the pointer, Find or a command. */
    readonly userSelected: () => boolean;
}

interface CursorLine {
    readonly text: string;
    /** The cursor's offset in the text. */
    readonly cursor: number;
    /** Where each of its rows starts in the text. */
    readonly starts: ReadonlyMap<number, number>;
}

/** What the surface held as an input method started composing in it. */
interface Composition {
    readonly line: CursorLine;
    readonly text: string;
    /** What composing over the selected text means, where that needs no look at what became of the line. */
    readonly settled: SurfaceEdit | undefined;
    /** Whether the rows only then came to show what the terminal has. */
    readonly redrawn: boolean;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Reads what an edit of the text surface means for the process (A11Y-09.6). An input method that corrects a word, or
 * dictation told to delete it, first selects that text or starts a composition over it, and Chromium then changes the
 * DOM, which only mirrors the terminal: the process needs the same change as keys, or none, never the new text alone.
 */
export class LineEdits {
    readonly #rows: EditedRows;
    #composition: Composition | undefined;
    /** How much text before the cursor Chromium has deleted from the DOM since the rows last followed the terminal. */
    #deleted = 0;
    /** The cursor's line as the terminal had it when the rows last followed it. */
    #shown: string | undefined;

    /** Reads edits of `rows`. */
    constructor(rows: EditedRows) {
        this.#rows = rows;
    }

    /** Whether an input method is composing, during which the rows must stay as they are. */
    get composing(): boolean {
        return this.#composition !== undefined;
    }

    /** The rows show the terminal's text again. */
    synced(): void {
        this.#deleted = 0;
        this.#shown = this.#terminalLine();
    }

    /**
     * What inserting `text` in the surface does to the line: it replaces text beside the cursor that an input method or
     * assistive technology selected, and is refused over other text they did. What the user selected in the terminal
     * stays, wherever it is, as in every terminal.
     */
    insertion(text: string): SurfaceEdit {
        return this.#rows.userSelected() ? PLAIN : this.#change(text);
    }

    /** What deleting the surface's selection does to the line; Chromium deletes it from the DOM whatever is done here. */
    deletion(): SurfaceEdit {
        const change = this.#change('');
        if (change.kind === 'edit') {
            this.#deleted += this.#selected()?.before ?? 0;
        }
        return change;
    }

    /**
     * An input method starts composing, over the text it selected or found at the cursor, if any. With nothing selected,
     * `redraw` first brings the rows up to date, the cursor's among them, for the text to be put at the cursor.
     */
    startComposition(redraw: () => void): void {
        const shown = this.#rows.text();
        const over = hasRange() ? this.insertion('') : undefined;
        if (over === undefined) {
            redraw();
        }
        const text = this.#rows.text();
        this.#composition = {
            line: this.#cursorLine(),
            text,
            settled: over?.kind === 'edit' ? undefined : over,
            redrawn: text !== shown,
        };
    }

    /** The composition ended with `text`: what it did to the line since it started. */
    endComposition(text: string): SurfaceEdit {
        const composition = this.#composition;
        this.#composition = undefined;
        if (composition === undefined) {
            return PLAIN;
        }
        if (composition.settled !== undefined) {
            // Giving up a composition leaves the text it was over alone, whoever selected that.
            return text === '' ? PLAIN : composition.settled;
        }
        const { line, redrawn } = composition;
        const now = [...line.starts.keys()].map((row) => this.#rows.element(row)?.textContent ?? '').join('');
        const [head, tail] = [line.text.slice(0, line.cursor), line.text.slice(line.cursor)];
        if (now === line.text) {
            return outsideTheLine(composition.text, this.#rows.text(), text);
        }
        if (now === `${head}${text}${tail}`) {
            return PLAIN;
        }
        // An input method that means other text than the cursor's names it by its place, which a redraw changes.
        return redrawn || !now.endsWith(tail)
            ? ELSEWHERE
            : { kind: 'edit', edit: headEdit(head, now.slice(0, now.length - tail.length)) };
    }

    #change(text: string): SurfaceEdit {
        if (!hasRange()) {
            return PLAIN;
        }
        const selected = this.#selected();
        return selected === undefined
            ? ELSEWHERE
            : { kind: 'edit', edit: { before: selected.beforeCount, after: selected.afterCount, text } };
    }

    /**
     * How much of the selection lies on each side of the cursor, or undefined when it does not touch it, or lies in text
     * the terminal has changed since the rows showed it.
     */
    #selected() {
        const selection = getSelection();
        if (selection === null || selection.rangeCount === 0) {
            return undefined;
        }
        if (this.#shown !== this.#terminalLine()) {
            return undefined;
        }
        const range = selection.getRangeAt(0);
        const line = this.#cursorLine();
        const start = this.#offset(line, range.startContainer, range.startOffset);
        const end = this.#offset(line, range.endContainer, range.endOffset);
        if (start === undefined || end === undefined || start > line.cursor || end < line.cursor) {
            return undefined;
        }
        return {
            before: line.cursor - start,
            beforeCount: count(line.text.slice(start, line.cursor)),
            afterCount: count(line.text.slice(line.cursor, end)),
        };
    }

    #offset(line: CursorLine, node: Node, offset: number): number | undefined {
        const point = this.#rows.point(node, offset);
        const start = point === undefined ? undefined : line.starts.get(point.row);
        return point === undefined || start === undefined ? undefined : start + point.offset;
    }

    /** The logical line the cursor is on, as the terminal has it, and the cursor in it. */
    #terminalLine(): string {
        const buffer = this.#rows.terminal.buffer.active;
        const cursorRow = buffer.baseY + buffer.cursorY;
        return `${cursorRow}:${buffer.cursorX}:${logicalLine(buffer, logicalStart(buffer, cursorRow)).text}`;
    }

    /** The logical line the cursor is on, as the DOM shows it. */
    #cursorLine(): CursorLine {
        const { terminal, element } = this.#rows;
        const buffer = terminal.buffer.active;
        const cursorRow = buffer.baseY + buffer.cursorY;
        const starts = new Map<number, number>();
        let text = '';
        for (let row = logicalStart(buffer, cursorRow); row < logicalEnd(buffer, cursorRow); row += 1) {
            starts.set(row, text.length);
            text += element(row)?.textContent ?? '';
        }
        const column = columnToOffset(cellLine(buffer, cursorRow), buffer.cursorX, terminal.cols);
        return { text, cursor: (starts.get(cursorRow) ?? 0) + column - this.#deleted, starts };
    }
}

function hasRange(): boolean {
    return getSelection()?.isCollapsed === false;
}

/**
 * What a composition of `text` that left the cursor's line alone did, from the surface's text before and after it.
 * Chromium composes in the row above when the cursor's is empty, which only adds the text; an input method may also have
 * replaced a word elsewhere, or confirmed one as it was.
 */
function outsideTheLine(before: string, after: string, text: string): SurfaceEdit {
    if (after === before) {
        return before.includes(text) ? NOTHING : PLAIN;
    }
    return adds(before, after, text) ? PLAIN : ELSEWHERE;
}

/** Whether `after` is `before` with `text` put in somewhere. */
function adds(before: string, after: string, text: string): boolean {
    let at = text === '' ? -1 : after.indexOf(text);
    while (at >= 0) {
        if (`${after.slice(0, at)}${after.slice(at + text.length)}` === before) {
            return true;
        }
        at = after.indexOf(text, at + 1);
    }
    return false;
}

/** The edit at the end of `previous` that turns it into `next`. */
function headEdit(previous: string, next: string): LineEdit {
    const [from, to] = [characters(previous), characters(next)];
    let same = 0;
    while (same < from.length && same < to.length && from[same] === to[same]) {
        same += 1;
    }
    return { before: from.length - same, after: 0, text: to.slice(same).join('') };
}

function count(text: string): number {
    return characters(text).length;
}

/** The characters a line editor deletes one at a time: a letter with its accents, or an emoji, is one. */
function characters(text: string): readonly string[] {
    return [...graphemes.segment(text)].map(({ segment }) => segment);
}
