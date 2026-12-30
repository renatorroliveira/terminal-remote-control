import type { IBufferRange, Terminal } from '@xterm/xterm';
import type { BufferCell } from './buffer-lines';
import { LineEdits } from './line-edits';
import { SelectionAutoScroll } from './selection-autoscroll';
import { type CellLine, columnToOffset, minimalEdit, offsetToColumn, rowsToRender } from './text-geometry';
import type { UpdateScheduler } from './update-scheduler';
import { trimTrailingSpace } from './word-selection';

/** The cell size the ATS rows are laid out with, in CSS pixels. */
export interface CellSize {
    readonly width: number;
    readonly height: number;
}

type DomPoint = readonly [Node, number];

/** The secondary mouse button. */
const SECONDARY = 2;

/** How many selected lines the OS sees at most (A11Y-04.7, S3a). */
export const SELECTION_CAP = 5_000;

/** How the surface lays out its rows, and who hears of selections. */
export interface AtsSurfaceOptions {
    /** Whether the cursor's row is the surface's own text. */
    readonly cursorRowInline: boolean;
    /**
     * The user, or assistive technology for them, selected terminal text; given only where selecting alone copies, to the
     * PRIMARY selection.
     */
    readonly onSelected?: (() => void) | undefined;
}

/**
 * The Accessible Text Surface's content: one text node per rendered row, the DOM selection mirrored with xterm's in
 * both directions, and a collapsed caret at the terminal cursor (A11Y-04, A11Y-06, S2 rules). A pointer selection
 * dragged past the top or bottom edge scrolls the terminal and grows with it.
 *
 * A blank row between text, and the cursor's, holds a line break, which makes it as high as the others: without one the
 * pointer went through it to the surface, which has no text there. The rows below the text hold none, or a drag there
 * would select line breaks, which a middle click pastes as Return. No caret and no end of a selection may lie in a blank
 * row's empty text node, as Chromium then tells assistive technology that nothing is selected (A11Y-04.1,
 * docs/known-issues/chromium). The rows below the text are hidden from it, as Chromium has Select All cover them too, and
 * macOS and UI Automation then give a placeholder character for each.
 *
 * With `cursorRowInline`, for AT-SPI2, the cursor's row is inline and ends in a line break, so its text and the caret
 * are the focused surface's own. In a block of its own, as the other rows are, the caret would move in an element
 * without the focus, which GNOME Magnifier ignores, and have no bounds at the row's end (A11Y-13.3, S10). The other rows
 * stay blocks: Orca itself speaks what is inserted into the focused element after Return, so with every row inline it
 * would read all output beside the announcer, whatever the user muted (A11Y-02, R9). Drop it once GNOME Magnifier follows
 * a caret outside the focused element.
 */
export class AtsSurface {
    readonly #terminal: Terminal;
    readonly #element: HTMLElement;
    readonly #cursorRowInline: boolean;
    readonly #onSelected: (() => void) | undefined;
    readonly #rows = new Map<number, HTMLElement>();
    #cell: CellSize = { width: 0, height: 0 };
    /** The DOM selection the surface knows of: the last it made, or took over from the browser. */
    #knownSelection: string | undefined;
    /** The DOM selection the user made in the terminal, with the pointer, Find or a command, while it lasts. */
    #userSelection: string | undefined;
    /** The terminal selection that follows one assistive technology made in the DOM. */
    #assistiveSelection: string | undefined;
    #pointerSelecting = false;
    /** What input methods do to the rows. */
    readonly edits: LineEdits;

    /** Binds the surface element to a terminal. */
    constructor(terminal: Terminal, element: HTMLElement, options: AtsSurfaceOptions) {
        this.#terminal = terminal;
        this.#element = element;
        this.#cursorRowInline = options.cursorRowInline;
        this.#onSelected = options.onSelected;
        this.edits = new LineEdits({
            terminal,
            element: (row) => this.#rows.get(row),
            text: () => this.#element.textContent,
            point: (node, offset) => {
                const [text, inText] = inRowText(node, offset);
                const row = rowOf(text);
                return row === undefined ? undefined : { row, offset: inText };
            },
            userSelected: () => this.#userSelection !== undefined && this.#userSelection === currentSelection(),
        });
    }

    /**
     * Starts mirroring DOM selection changes into the terminal and tracking pointer drags; a double-clicked word keeps
     * no trailing space.
     */
    listen(scheduler: UpdateScheduler): () => void {
        const autoScroll = new SelectionAutoScroll({
            bounds: () => this.#element.getBoundingClientRect(),
            rowHeight: () => this.#cell.height,
            scrollSelection: (lines, clientX) => this.#scrollSelection(lines, clientX),
        });
        const cleanups = [
            listenTo(document, { selectionchange: () => this.#takeDomSelection() }),
            listenTo(window, this.#dragHandlers(autoScroll, scheduler)),
            listenTo(this.#element, this.#surfaceHandlers()),
        ];
        return () => {
            autoScroll.stop();
            for (const cleanup of cleanups) {
                cleanup();
            }
        };
    }

    #dragHandlers(autoScroll: SelectionAutoScroll, scheduler: UpdateScheduler): Handlers {
        const end = (): void => {
            autoScroll.stop();
            if (this.#pointerSelecting) {
                this.#takeDomSelection();
                this.#pointerSelecting = false;
                this.#userSelection = currentSelection();
                scheduler.request();
            }
        };
        return {
            pointermove: (event) => {
                if (this.#pointerSelecting) {
                    autoScroll.move(event.clientX, event.clientY);
                }
            },
            pointerup: end,
            // The system took the pointer, as for a touch that scrolls or a pen that leaves: no release follows.
            pointercancel: end,
        };
    }

    #surfaceHandlers(): Handlers {
        return {
            pointerdown: (event) => {
                if (event.button === 0) {
                    this.#pointerSelecting = true;
                    if (startsSelection(event)) {
                        this.#dropSelection();
                    }
                }
            },
            // A blank row has no word to select, only its line break, which Chromium would put in the PRIMARY selection.
            mousedown: (event) => {
                if (
                    event.detail > 1 &&
                    this.#onSelected !== undefined &&
                    this.#isBlankAt(event.clientX, event.clientY)
                ) {
                    event.preventDefault();
                }
            },
            // A drag selects, and never moves text: dropped on the terminal, that was typed into the program.
            dragstart: (event) => event.preventDefault(),
            dblclick: () => {
                const selection = document.getSelection();
                if (selection !== null) {
                    trimTrailingSpace(selection);
                    this.#userSelection = currentSelection();
                }
            },
            // Where opening the context menu selects the word under the pointer, as on macOS, the user chose it too.
            contextmenu: (event) => {
                if (event.button === SECONDARY) {
                    this.#userSelection = currentSelection();
                }
            },
            // Edit > Select All starts a selection at the surface itself, and makes it right after this event; assistive
            // technology starts one at the text it selects, and an input method selects with no such event.
            selectstart: (event) => {
                if (event.target === this.#element) {
                    setTimeout(() => {
                        this.#userSelection = currentSelection();
                        this.#assistiveSelection = undefined;
                    });
                }
            },
            // A press moves the caret to where the user pointed; focus from anywhere else only leaves one at the start.
            // Assistive technology that selects here gives focus too, before the browser reports the selection.
            focus: () => {
                if (!this.#pointerSelecting && getSelection()?.isCollapsed === true) {
                    this.#knowOwnChanges();
                }
            },
        };
    }

    /**
     * Drops the selection before the browser handles a press, as a press outside it does: Chromium keeps one that is
     * pressed, for a drag of its text, so no new selection could start in it.
     */
    #dropSelection(): void {
        const selection = getSelection();
        if (selection !== null && !selection.isCollapsed && this.#element.contains(selection.anchorNode)) {
            selection.removeAllRanges();
        }
    }

    /** Sets the cell size the rows are positioned with. */
    setCellSize(cell: CellSize): void {
        this.#cell = cell;
        this.#element.style.lineHeight = `${cell.height}px`;
    }

    /** The buffer cell under a point on the screen, or undefined outside the grid. */
    cellAt(clientX: number, clientY: number): BufferCell | undefined {
        const { width, height } = this.#cell;
        if (width <= 0 || height <= 0) {
            return undefined;
        }
        const box = this.#element.getBoundingClientRect();
        const column = Math.floor((clientX - box.left) / width);
        const line = Math.floor((clientY - box.top) / height);
        const inside = column >= 0 && column < this.#terminal.cols && line >= 0 && line < this.#terminal.rows;
        return inside ? { row: this.#terminal.buffer.active.viewportY + line, column } : undefined;
    }

    /**
     * Brings the rows, the selection and the caret up to date with the terminal; not while an input method composes in
     * them, which a change to their text would end (A11Y-09.4).
     */
    update(): void {
        if (this.edits.composing) {
            return;
        }
        this.#takeDomSelection();
        const buffer = this.#terminal.buffer.active;
        const cursorRow = buffer.baseY + buffer.cursorY;
        const wanted = rowsToRender({
            viewportY: buffer.viewportY,
            rows: this.#terminal.rows,
            selection: this.#selectedRows(),
            cap: SELECTION_CAP,
        });
        const reshape = this.#mayReshapeRows();
        const last = this.#lastTextRow();
        this.#removeRowsExcept(new Set(wanted));
        let previous: HTMLElement | undefined;
        for (const row of wanted) {
            const node = this.#rowNode(row, this.#cursorRowInline && row === cursorRow, reshape);
            const within = row <= last || row === cursorRow;
            this.#setRowText(node, this.#rowText(row, row === cursorRow ? buffer.cursorX : undefined), within);
            node.style.top = `${(row - buffer.viewportY) * this.#cell.height}px`;
            const expected = previous === undefined ? this.#element.firstChild : previous.nextSibling;
            if (expected !== node) {
                this.#element.insertBefore(node, expected);
            }
            previous = node;
        }
        this.#hideRowsBelow(last, cursorRow);
        this.edits.synced();
        this.#knowOwnChanges();
        this.syncSelection();
    }

    /**
     * Hides the empty rows below the text from assistive technology, but not while the selection lies in them alone:
     * Chromium would move its ends out of a hidden row, to one that is not selected.
     */
    #hideRowsBelow(last: number, cursorRow: number): void {
        const selected = this.#selectedRows();
        const hides = selected === undefined || selected.startRow <= last;
        for (const [row, node] of this.#rows) {
            hideFromAssistiveTechnology(node, hides && row > last && row !== cursorRow);
        }
    }

    /** Writes the terminal's selection into the DOM, or the caret at the cursor, unless the DOM leads right now. */
    syncSelection(): void {
        if (document.activeElement !== this.#element || this.#pointerSelecting) {
            return;
        }
        const position = this.#terminal.getSelectionPosition();
        if (position !== undefined) {
            this.#showTerminalSelection(position);
            return;
        }
        const current = getSelection();
        if (current !== null && !current.isCollapsed && this.#element.contains(current.anchorNode)) {
            return;
        }
        this.placeCaret();
    }

    #showTerminalSelection({ start, end }: IBufferRange): void {
        const endRow = Math.min(end.y, start.y + SELECTION_CAP - 1);
        const from = this.#domPoint(start.y, start.x);
        const to = this.#domPoint(endRow, end.x);
        if (from !== undefined && to !== undefined) {
            this.#setDomSelection(from, to);
            const assistive = this.#terminalSelection() === this.#assistiveSelection;
            this.#userSelection = assistive ? undefined : currentSelection();
        }
    }

    /** Collapses the DOM selection at the terminal cursor in one change. */
    placeCaret(): void {
        const buffer = this.#terminal.buffer.active;
        const caret = this.#domPoint(buffer.baseY + buffer.cursorY, buffer.cursorX);
        if (caret !== undefined) {
            this.#setDomSelection(caret, caret);
        }
    }

    /**
     * Rebuilds every row node, after an IME composition may have changed the DOM. On a blank screen Chromium composes
     * beside the rows, where the text would stay for good, read as the terminal's.
     */
    resetRows(): void {
        const rows = new Set<Node>(this.#rows.values());
        for (const node of this.#rows.values()) {
            node.replaceChildren(...emptyRow());
        }
        for (const node of [...this.#element.childNodes].filter((child) => !rows.has(child))) {
            node.remove();
        }
        this.edits.synced();
        this.#knowOwnChanges();
    }

    /**
     * Notes where the surface's own changes to the rows left the DOM selection. They move it when a row it is in goes or
     * its text changes, and taken for the user's that would clear or change what is selected in the terminal.
     */
    #knowOwnChanges(): void {
        const selection = getSelection();
        if (selection !== null && selection.anchorNode !== null && this.#element.contains(selection.anchorNode)) {
            this.#knownSelection = keyOf(selection);
        }
    }

    #scrollSelection(lines: number, clientX: number): void {
        this.#terminal.scrollLines(lines);
        this.update();
        const { viewportY } = this.#terminal.buffer.active;
        const row = lines > 0 ? viewportY + this.#terminal.rows - 1 : viewportY;
        const column = Math.floor(
            (clientX - this.#element.getBoundingClientRect().left) / Math.max(1, this.#cell.width),
        );
        const point = this.#domPoint(row, Math.max(0, Math.min(column, this.#terminal.cols)));
        const selection = getSelection();
        if (point !== undefined && selection?.anchorNode && this.#element.contains(selection.anchorNode)) {
            selection.extend(point[0], point[1]);
            this.#userSelection = currentSelection();
            this.#mirrorRange(selection.getRangeAt(0));
        }
    }

    #terminalSelection(): string | undefined {
        const position = this.#terminal.getSelectionPosition();
        return position === undefined
            ? undefined
            : `${position.start.y}:${position.start.x}/${position.end.y}:${position.end.x}`;
    }

    #selectedRows(): { startRow: number; endRow: number } | undefined {
        const position = this.#terminal.getSelectionPosition();
        return position === undefined ? undefined : { startRow: position.start.y, endRow: position.end.y };
    }

    #removeRowsExcept(wanted: ReadonlySet<number>): void {
        for (const [row, node] of this.#rows) {
            if (!wanted.has(row)) {
                node.remove();
                this.#rows.delete(row);
            }
        }
    }

    /**
     * Whether a row may give way to one of the other shape now: only while the caret matters, as a row takes the DOM
     * selection in it along, which a drag or a selection kept without the focus still needs.
     */
    #mayReshapeRows(): boolean {
        return (
            document.activeElement === this.#element &&
            !this.#pointerSelecting &&
            this.#terminal.getSelectionPosition() === undefined
        );
    }

    #rowNode(row: number, inline: boolean, reshape: boolean): HTMLElement {
        const existing = this.#rows.get(row);
        if (existing !== undefined && (isInline(existing) === inline || !reshape)) {
            return existing;
        }
        existing?.remove();
        const node = document.createElement(inline ? 'span' : 'div');
        node.className = 'ats-row';
        node.dataset['row'] = String(row);
        node.append(...emptyRow());
        this.#rows.set(row, node);
        return node;
    }

    /** Sets a row's text, and gives a blank one its line break if it is `within` the text. */
    #setRowText(node: HTMLElement, text: string, within: boolean): void {
        if (node.childNodes.length > 2 || !(node.firstChild instanceof Text)) {
            node.replaceChildren(...emptyRow());
        }
        const textNode = node.firstChild as Text;
        if (textNode.data !== text) {
            const edit = minimalEdit(textNode.data, text);
            textNode.replaceData(edit.start, edit.deleteCount, edit.insert);
        }
        const lineBreak = textNode.nextSibling;
        if (!isInline(node) && (text !== '' || !within)) {
            lineBreak?.remove();
        } else if (lineBreak === null) {
            node.append(document.createElement('br'));
        }
    }

    /**
     * Whether a double-click at a point of the screen would select line breaks alone: on a blank row above the end of the
     * text or the cursor, and below that where the cursor's row is the nearest and blank.
     */
    #isBlankAt(clientX: number, clientY: number): boolean {
        // The surface is a little higher than its rows.
        const bottom = this.#element.getBoundingClientRect().top + this.#terminal.rows * this.#cell.height;
        const row = this.cellAt(clientX, Math.min(clientY, bottom - 1))?.row;
        const { baseY, cursorY } = this.#terminal.buffer.active;
        const end = Math.max(this.#lastTextRow(), baseY + cursorY);
        const blank = (at: number): boolean => this.#rowText(at, undefined) === '';
        return row !== undefined && blank(row) && (row <= end || blank(end));
    }

    /** The last row that is not blank. */
    #lastTextRow(): number {
        let row = this.#terminal.buffer.active.length - 1;
        while (row > 0 && this.#rowText(row, undefined) === '') {
            row -= 1;
        }
        return row;
    }

    #rowText(row: number, padToColumn: number | undefined): string {
        const line = this.#terminal.buffer.active.getLine(row);
        if (line === undefined) {
            return '';
        }
        const text = line.translateToString(true);
        if (padToColumn === undefined) {
            return text;
        }
        return text.padEnd(columnToOffset(this.#cells(row), padToColumn, this.#terminal.cols), ' ');
    }

    #cells(row: number): CellLine {
        const line = this.#terminal.buffer.active.getLine(row);
        return {
            cell: (column) => {
                const cell = line?.getCell(column);
                return cell === undefined ? undefined : { chars: cell.getChars(), width: cell.getWidth() };
            },
        };
    }

    /** The point of the DOM a cell is at; in a blank row it is the row's start, not in the empty text. */
    #domPoint(row: number, column: number): DomPoint | undefined {
        const node = this.#rows.get(row);
        const text = node?.firstChild;
        if (node === undefined || !(text instanceof Text)) {
            return undefined;
        }
        if (text.data === '') {
            return [node, 0];
        }
        return [text, Math.min(columnToOffset(this.#cells(row), column, this.#terminal.cols), text.data.length)];
    }

    #setDomSelection(anchor: DomPoint, focus: DomPoint): void {
        const selection = getSelection();
        if (selection === null) {
            return;
        }
        const same =
            selection.anchorNode === anchor[0] &&
            selection.anchorOffset === anchor[1] &&
            selection.focusNode === focus[0] &&
            selection.focusOffset === focus[1];
        if (!same) {
            selection.setBaseAndExtent(anchor[0], anchor[1], focus[0], focus[1]);
        }
        this.#knownSelection = keyOf(selection);
    }

    /**
     * Takes over what was selected in the DOM since the last time. The browser reports a selection only some time after
     * it was made, and an update in between, as after a quick click, would put the old one back.
     */
    #takeDomSelection(): void {
        const selection = getSelection();
        if (selection === null || selection.anchorNode === null || !this.#element.contains(selection.anchorNode)) {
            return;
        }
        const key = keyOf(selection);
        if (key === this.#knownSelection) {
            return;
        }
        this.#knownSelection = key;
        const byUser = this.#pointerSelecting || key === this.#userSelection;
        this.#userSelection = byUser ? key : undefined;
        if (selection.isCollapsed) {
            // While a program takes the mouse the pointer never selects here: focus alone collapsed the selection, as the
            // press that starts a Shift+drag in xterm does, whose selection must stay.
            if (this.#terminal.modes.mouseTrackingMode === 'none') {
                this.#terminal.clearSelection();
            }
            return;
        }
        this.#mirrorRange(selection.getRangeAt(0));
        this.#assistiveSelection = byUser ? undefined : this.#terminalSelection();
    }

    #mirrorRange(range: Range): void {
        const [startNode, startOffset] = inRowText(range.startContainer, range.startOffset);
        const [endNode, endOffset] = inRowText(range.endContainer, range.endOffset);
        const startRow = rowOf(startNode);
        const endRow = rowOf(endNode);
        if (startRow === undefined || endRow === undefined) {
            return;
        }
        const columns = this.#terminal.cols;
        const startColumn = offsetToColumn(this.#cells(startRow), startOffset, columns);
        const endColumn = offsetToColumn(this.#cells(endRow), endOffset, columns);
        const length = (endRow - startRow) * columns + endColumn - startColumn;
        this.#terminal.select(startColumn, startRow, length);
        // Only within a row can what is selected be blank cells alone, which a copy would empty the clipboard with.
        if (length <= columns && this.#terminal.getSelection() === '') {
            this.#terminal.clearSelection();
        }
        this.#onSelected?.();
    }
}

/**
 * Whether a press of the primary button starts a new selection when the pointer moves: not with Shift, which extends the
 * one there is, with Control, which opens the context menu on macOS, or by touch, which may scroll.
 */
function startsSelection(event: PointerEvent): boolean {
    return !event.shiftKey && !event.ctrlKey && event.pointerType !== 'touch';
}

type Handlers = {
    readonly [Type in keyof GlobalEventHandlersEventMap]?: (event: GlobalEventHandlersEventMap[Type]) => void;
};

/** Listens to a target's events; returns a function that stops it. */
function listenTo(target: EventTarget, handlers: Handlers): () => void {
    const listeners = Object.entries(handlers) as [string, EventListener][];
    for (const [type, listener] of listeners) {
        target.addEventListener(type, listener);
    }
    return () => {
        for (const [type, listener] of listeners) {
            target.removeEventListener(type, listener);
        }
    };
}

/** Hides an element from assistive technology, or shows it again, changing nothing that is already so. */
function hideFromAssistiveTechnology(node: HTMLElement, hidden: boolean): void {
    if ((node.ariaHidden === 'true') !== hidden) {
        node.ariaHidden = hidden ? 'true' : null;
    }
}

/** Whether a row is part of the surface's own text rather than a block in it. */
function isInline(row: HTMLElement): boolean {
    return row.tagName === 'SPAN';
}

/** What a blank row holds: a text node for the text to come, and a line break. */
function emptyRow(): readonly Node[] {
    return [document.createTextNode(''), document.createElement('br')];
}

/**
 * The point in a row's text a selection's end means: one the browser puts beside the text, as before or after a row's
 * line break, is at the text's start or end.
 */
function inRowText(node: Node, offset: number): readonly [Node, number] {
    if (node instanceof HTMLElement && node.dataset['row'] !== undefined && node.firstChild instanceof Text) {
        return [node.firstChild, offset === 0 ? 0 : node.firstChild.data.length];
    }
    return [node, offset];
}

function rowOf(node: Node | null): number | undefined {
    const row = node?.parentElement?.dataset['row'];
    return row === undefined ? undefined : Number(row);
}

/** The DOM's selection as {@link keyOf} names it, or undefined when it is empty. */
function currentSelection(): string | undefined {
    const selection = getSelection();
    return selection === null || selection.isCollapsed ? undefined : keyOf(selection);
}

/** Names a selection by the rows and offsets of its ends, however the DOM puts them. */
function keyOf({ anchorNode, anchorOffset, focusNode, focusOffset }: Selection): string {
    const name = (node: Node | null, offset: number): string => {
        const [text, inText] = node === null ? [null, 0] : inRowText(node, offset);
        return `${rowOf(text)}:${inText}`;
    };
    return `${name(anchorNode, anchorOffset)}/${name(focusNode, focusOffset)}`;
}
