import type { IMarker, Terminal } from '@xterm/xterm';
import { logicalEnd, logicalLine, logicalStart } from './buffer-lines';

/** The active buffer as logical lines (A11Y-03.4). */
export interface BufferText {
    /** Each logical line, soft-wrapped rows joined and trailing blanks trimmed. */
    readonly lines: readonly string[];
    /** The buffer row each line starts on. */
    readonly firstRows: readonly number[];
    /** The line that holds the terminal cursor (A11Y-03.3). */
    readonly cursorLine: number;
}

/** Reads the active buffer, scrollback and screen, as logical lines. */
export function bufferText(terminal: Terminal): BufferText {
    const buffer = terminal.buffer.active;
    const cursorRow = logicalStart(buffer, buffer.baseY + buffer.cursorY);
    const lines: string[] = [];
    const firstRows: number[] = [];
    let cursorLine = 0;
    for (let row = 0; row < buffer.length; row = logicalEnd(buffer, row)) {
        if (row === cursorRow) {
            cursorLine = lines.length;
        }
        firstRows.push(row);
        lines.push(logicalLine(buffer, row).text);
    }
    return { lines, firstRows, cursorLine };
}

/** One reading of the buffer, and how it moved since the one before. */
export interface BufferReading extends BufferText {
    /** How many of the first lines of the last reading are gone, as a full scrollback drops its oldest lines. */
    readonly dropped: number;
}

/**
 * Reads the active buffer again and again, and tells how far its lines moved up in between, so that a place in one
 * reading can be found in the next. It holds the place of one line in the terminal until it is released.
 */
export class BufferReader {
    readonly #terminal: Terminal;
    #last: { readonly marker: IMarker; readonly line: number; readonly count: number } | undefined;
    #emptied = false;

    /** A reader of `terminal`'s active buffer. */
    constructor(terminal: Terminal) {
        this.#terminal = terminal;
    }

    /** Reads the buffer as it is now. */
    read(): BufferReading {
        const text = bufferText(this.#terminal);
        const dropped = this.#droppedFrom(text);
        this.release();
        this.#emptied = false;
        const { baseY, cursorY } = this.#terminal.buffer.active;
        // The newest row of the scrollback: programs insert and delete lines on the screen, below it.
        const row = Math.max(0, baseY - 1);
        const marker = this.#terminal.registerMarker(row - baseY - cursorY);
        this.#last = { marker, line: lineOfRow(text, row), count: text.lines.length };
        return { ...text, dropped };
    }

    /** Records that the terminal was reset, which leaves nothing of the last reading. */
    reset(): void {
        this.#emptied = true;
    }

    /** Forgets the last reading. */
    release(): void {
        this.#last?.marker.dispose();
        this.#last = undefined;
    }

    #droppedFrom(text: BufferText): number {
        const last = this.#last;
        if (last === undefined) {
            return 0;
        }
        return this.#emptied || last.marker.isDisposed
            ? last.count
            : Math.max(0, last.line - lineOfRow(text, last.marker.line));
    }
}

/** The line that holds a buffer row. */
function lineOfRow({ firstRows }: BufferText, row: number): number {
    return Math.max(
        0,
        firstRows.findLastIndex((first) => first <= row),
    );
}
