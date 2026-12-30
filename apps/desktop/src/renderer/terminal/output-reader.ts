import type { IBuffer, IDisposable, IMarker, Terminal } from '@xterm/xterm';
import { logicalEnd, logicalLine, logicalStart } from './buffer-lines';

/** New output since the last read (A11Y-02.2). */
export interface OutputDelta {
    /** New text on the line the cursor was on at the last read, such as an echo or a command's first output. */
    readonly continued: string;
    /** The logical lines after it, up to the cursor's line, without blank ones and at most `limit` with `continued`. */
    readonly lines: readonly string[];
    /** How many lines have new text, `continued` included and counting past `limit`. */
    readonly count: number;
}

/** How to read. */
export interface ReadOptions {
    /** The most pieces of text to collect, `continued` included; lines past it are only counted. */
    readonly limit: number;
    /** Whether the user is editing the line: a rewritten line is then read from its first change. */
    readonly editing: boolean;
}

interface NormalMark {
    readonly marker: IMarker;
    readonly text: string;
}

/** A line of the shell's screen while a full-screen program covers it, where nothing can be marked. */
interface CoveredLine {
    readonly line: number;
    readonly text: string;
}

interface CursorLine {
    readonly row: number;
    readonly text: string;
}

const NOTHING: OutputDelta = { continued: '', lines: [], count: 0 };
const CURSOR_VISIBILITY = 25;
const ERASE_BELOW = 0;
const ERASE_SCREEN = 2;

/**
 * Reads a terminal's new output as logical lines: soft-wrapped rows joined, with the final text of lines that were
 * overwritten, redrawn or edited (A11Y-02.2). In a full-screen program it reads the line at the cursor when the
 * cursor moves to another line or that line changes, and nothing while the program hides the cursor (A11Y-02.5).
 */
export class OutputReader {
    readonly #terminal: Terminal;
    readonly #disposables: readonly IDisposable[];
    #mark: NormalMark | undefined;
    /**
     * Set once a program cleared the screen, which loses the mark: the top row of the screen, where what it prints next
     * starts. The erasing drops every marker on the rows, so the row is marked at the first line break after it.
     */
    #cleared: IMarker | 'unmarked' | undefined;
    /** Where the shell's output was skipped to while a full-screen program had the terminal; marked when that ends. */
    #covered: CoveredLine | undefined;
    /** Whether a program put the cursor in the top left corner by its position, and has not moved it by lines since. */
    #homed = false;
    #cursorLine: CursorLine | undefined;
    #cursorVisible = true;

    /** A reader of `terminal`'s buffers. */
    constructor(terminal: Terminal) {
        this.#terminal = terminal;
        this.#disposables = [
            terminal.parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => this.#cursorMode(params, true)),
            terminal.parser.registerCsiHandler({ prefix: '?', final: 'l' }, (params) =>
                this.#cursorMode(params, false),
            ),
            terminal.parser.registerCsiHandler({ final: 'J' }, (params) => this.#erase(params[0])),
            terminal.parser.registerEscHandler({ final: 'c' }, () => this.#clear()),
            terminal.parser.registerCsiHandler({ final: 'H' }, (params) =>
                this.#moved(params.every((at) => at === 0 || at === 1)),
            ),
            terminal.parser.registerCsiHandler({ final: 'A' }, () => this.#moved(false)),
            terminal.onLineFeed(() => {
                this.#moved(false);
                this.#markCleared();
            }),
            // The lines may wrap anew, which moves the one the shell's output was skipped to.
            terminal.onResize(() => {
                if (this.#covered !== undefined) {
                    this.#skipCovered();
                }
            }),
            terminal.buffer.onBufferChange((buffer) => this.#uncover(buffer)),
        ];
    }

    /** What changed since the last read or skip. */
    read(options: ReadOptions): OutputDelta {
        const buffer = this.#terminal.buffer.active;
        if (buffer.type === 'alternate') {
            return this.#readCursorLine(buffer, options.editing);
        }
        this.#cursorLine = undefined;
        return this.#readNormal(buffer, options);
    }

    /**
     * Forgets what changed: the next read starts from the cursor's line as it is now. Returns the new text on the line
     * the cursor was on, where the echo of typing arrives, so that echo can still be accounted for.
     */
    skip(): string {
        const buffer = this.#terminal.buffer.active;
        if (buffer.type === 'alternate') {
            const before = this.#cursorLine;
            const now = { row: buffer.cursorY, text: rowText(buffer, buffer.cursorY) };
            this.#cursorLine = now;
            this.#skipCovered();
            return before?.row === now.row ? lineChange(before.text, now.text, true) : '';
        }
        const start = logicalStart(buffer, buffer.baseY + buffer.cursorY);
        const marked = this.#cleared === undefined ? this.#markLine(buffer, start) : -1;
        const change = marked < 0 ? '' : lineChange(this.#mark?.text ?? '', logicalLine(buffer, marked).text, true);
        this.#remark(buffer, start, logicalLine(buffer, start).text);
        return change;
    }

    /** Stops tracking the terminal. */
    dispose(): void {
        this.#mark?.marker.dispose();
        this.#forgetCleared();
        for (const disposable of this.#disposables) {
            disposable.dispose();
        }
    }

    #readNormal(buffer: IBuffer, options: ReadOptions): OutputDelta {
        const cursor = logicalStart(buffer, buffer.baseY + buffer.cursorY);
        const cleared = this.#clearedLine(buffer, cursor);
        const markLine = cleared === undefined ? this.#markLine(buffer, cursor) : -1;
        const collector = new LineCollector(options.limit);
        let row = cleared ?? (markLine < 0 ? cursor : markLine);
        if (markLine >= 0) {
            const line = logicalLine(buffer, row);
            collector.continue(lineChange(this.#mark?.text ?? '', line.text, options.editing));
            row = line.next;
        }
        while (row <= cursor) {
            if (collector.full) {
                collector.count((buffer.getLine(row)?.translateToString(true) ?? '') !== '');
                row = logicalEnd(buffer, row);
            } else {
                const line = logicalLine(buffer, row);
                collector.add(line.text);
                row = line.next;
            }
        }
        this.#remark(buffer, cursor, logicalLine(buffer, cursor).text);
        return collector.delta();
    }

    #markLine(buffer: IBuffer, cursor: number): number {
        const marker = this.#mark?.marker;
        const line = marker === undefined || marker.isDisposed ? -1 : logicalStart(buffer, marker.line);
        return line > cursor ? -1 : line;
    }

    /** Skips what the shell printed before the full-screen program that has the terminal, which would be read after it. */
    #skipCovered(): void {
        const shell = this.#terminal.buffer.normal;
        const line = logicalStart(shell, shell.baseY + shell.cursorY);
        this.#covered = { line, text: logicalLine(shell, line).text };
        this.#forgetCleared();
    }

    #uncover(buffer: IBuffer): void {
        if (buffer.type === 'normal' && this.#covered !== undefined) {
            this.#remark(buffer, this.#covered.line, this.#covered.text);
        }
        this.#covered = undefined;
    }

    /** The row output starts at since the screen was cleared; the cursor's when that one left the scrollback. */
    #clearedLine(buffer: IBuffer, cursor: number): number | undefined {
        if (this.#cleared === undefined) {
            return undefined;
        }
        if (this.#cleared === 'unmarked') {
            return Math.min(buffer.baseY, cursor);
        }
        return this.#cleared.isDisposed ? cursor : Math.min(this.#cleared.line, cursor);
    }

    /** Notes a program that clears the screen: all of it, or from its top down, as `clear` does on some hosts. */
    #erase(part: number | number[] | undefined): boolean {
        return part === ERASE_SCREEN || (part === ERASE_BELOW && this.#isHome()) ? this.#clear() : false;
    }

    /**
     * Whether a program went to the top left corner to clear from there. A shell that draws its prompt again gets there by
     * going up lines, or is there with the mark still on that row.
     */
    #isHome(): boolean {
        const { cursorX, cursorY, baseY } = this.#terminal.buffer.active;
        const marker = this.#mark?.marker;
        const onTop = marker !== undefined && !marker.isDisposed && marker.line === baseY;
        return this.#homed && cursorX === 0 && cursorY === 0 && !onTop;
    }

    #moved(home: boolean): boolean {
        this.#homed = home;
        return false;
    }

    #clear(): boolean {
        if (this.#terminal.buffer.active.type === 'normal') {
            this.#forgetCleared();
            this.#cleared = 'unmarked';
        }
        return false;
    }

    #markCleared(): void {
        const buffer = this.#terminal.buffer.active;
        if (this.#cleared === 'unmarked' && buffer.type === 'normal') {
            this.#cleared = this.#terminal.registerMarker(-buffer.cursorY);
        }
    }

    #forgetCleared(): void {
        if (this.#cleared !== 'unmarked') {
            this.#cleared?.dispose();
        }
        this.#cleared = undefined;
    }

    #readCursorLine(buffer: IBuffer, editing: boolean): OutputDelta {
        if (!this.#cursorVisible) {
            this.#cursorLine = undefined;
            return NOTHING;
        }
        const now = { row: buffer.cursorY, text: rowText(buffer, buffer.cursorY) };
        const before = this.#cursorLine;
        this.#cursorLine = now;
        const collector = new LineCollector(1);
        if (before === undefined || before.row !== now.row) {
            collector.add(now.text);
        } else {
            collector.continue(lineChange(before.text, now.text, editing));
        }
        return collector.delta();
    }

    #remark(buffer: IBuffer, line: number, text: string): void {
        this.#mark?.marker.dispose();
        this.#forgetCleared();
        const marker = this.#terminal.registerMarker(line - (buffer.baseY + buffer.cursorY));
        this.#mark = { marker, text };
    }

    #cursorMode(params: readonly (number | number[])[], visible: boolean): boolean {
        if (params.includes(CURSOR_VISIBILITY)) {
            this.#cursorVisible = visible;
        }
        return false;
    }
}

/** Gathers pieces of text up to a limit, and counts every line with text. */
class LineCollector {
    readonly #limit: number;
    readonly #lines: string[] = [];
    #continued = '';
    #count = 0;

    constructor(limit: number) {
        this.#limit = limit;
    }

    get full(): boolean {
        return this.#lines.length + (this.#continued === '' ? 0 : 1) >= this.#limit;
    }

    continue(text: string): void {
        this.#continued = text.trim();
        this.count(this.#continued !== '');
    }

    add(text: string): void {
        const trimmed = text.trim();
        if (trimmed !== '' && !this.full) {
            this.#lines.push(trimmed);
        }
        this.count(trimmed !== '');
    }

    count(hasText: boolean): void {
        this.#count += hasText ? 1 : 0;
    }

    delta(): OutputDelta {
        return { continued: this.#continued, lines: this.#lines, count: this.#count };
    }
}

/** The new text of a line that changed from `before` to `after`. */
function lineChange(before: string, after: string, editing: boolean): string {
    if (after.startsWith(before)) {
        return after.slice(before.length);
    }
    if (before.startsWith(after)) {
        return '';
    }
    return editing ? after.slice(commonPrefixLength(before, after)) : after;
}

function commonPrefixLength(a: string, b: string): number {
    let length = 0;
    while (length < a.length && a[length] === b[length]) {
        length += 1;
    }
    return length;
}

function rowText(buffer: IBuffer, row: number): string {
    return buffer.getLine(buffer.baseY + row)?.translateToString(true) ?? '';
}
