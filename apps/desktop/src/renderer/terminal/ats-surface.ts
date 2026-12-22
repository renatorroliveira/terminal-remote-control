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

type DomPoint = readonly [Text, number];

/** The secondary mouse button. */
const SECONDARY = 2;

/** How many selected lines the OS sees at most (A11Y-04.7, S3a). */
export const SELECTION_CAP = 5_000;

/** How the surface lays out its rows, and who hears of selections. */
export interface AtsSurfaceOptions {
    /** Whether the cursor's row is the surface's own text. */
    readonly cursorRowInline: boolean;
    /** The user, or assistive technology for them, selected terminal text. */
    readonly onSelected?: (() => void) | undefined;
}

/**
 * The Accessible Text Surface's content: one text node per rendered row, the DOM selection mirrored with xterm's in
 * both directions, and a collapsed caret at the terminal cursor (A11Y-04, A11Y-06, S2 rules). A pointer selection
 * dragged past the top or bottom edge scrolls the terminal and grows with it.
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
    #ownSelection: string | undefined;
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
        const onSelection = (): void => this.#onDomSelection();
        const onPointerDown = (event: PointerEvent): void => {
            if (event.button === 0) {
                this.#pointerSelecting = true;
            }
        };
        const onPointerMove = (event: PointerEvent): void => {
            if (this.#pointerSelecting) {
                autoScroll.move(event.clientX, event.clientY);
            }
        };
        const onPointerUp = (): void => {
            autoScroll.stop();
            if (this.#pointerSelecting) {
                this.#pointerSelecting = false;
                this.#userSelection = currentSelection();
                scheduler.request();
            }
        };
        // Where opening the context menu selects the word under the pointer, as on macOS, the user chose it too.
        const onContextMenu = (event: MouseEvent): void => {
            if (event.button === SECONDARY) {
                this.#userSelection = currentSelection();
            }
        };
        // Edit > Select All starts a selection at the surface itself, and makes it right after this event; assistive
        // technology starts one at the text it selects, and an input method selects with no such event.
        const onSelectStart = (event: Event): void => {
            if (event.target === this.#element) {
                setTimeout(() => {
                    this.#userSelection = currentSelection();
                    this.#assistiveSelection = undefined;
                });
            }
        };
        const onDoubleClick = (): void => {
            const selection = document.getSelection();
            if (selection !== null) {
                trimTrailingSpace(selection);
                this.#userSelection = currentSelection();
            }
        };
        document.addEventListener('selectionchange', onSelection);
        this.#element.addEventListener('pointerdown', onPointerDown);
        this.#element.addEventListener('dblclick', onDoubleClick);
        this.#element.addEventListener('contextmenu', onContextMenu);
        this.#element.addEventListener('selectstart', onSelectStart);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        return () => {
            autoScroll.stop();
            document.removeEventListener('selectionchange', onSelection);
            this.#element.removeEventListener('pointerdown', onPointerDown);
            this.#element.removeEventListener('dblclick', onDoubleClick);
            this.#element.removeEventListener('contextmenu', onContextMenu);
            this.#element.removeEventListener('selectstart', onSelectStart);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
        };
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
        const buffer = this.#terminal.buffer.active;
        const cursorRow = buffer.baseY + buffer.cursorY;
        const wanted = rowsToRender({
            viewportY: buffer.viewportY,
            rows: this.#terminal.rows,
            selection: this.#selectedRows(),
            cap: SELECTION_CAP,
        });
        const reshape = this.#mayReshapeRows();
        this.#removeRowsExcept(new Set(wanted));
        let previous: HTMLElement | undefined;
        for (const row of wanted) {
            const node = this.#rowNode(row, this.#cursorRowInline && row === cursorRow, reshape);
            this.#setRowText(node, this.#rowText(row, row === cursorRow ? buffer.cursorX : undefined));
            node.style.top = `${(row - buffer.viewportY) * this.#cell.height}px`;
            const expected = previous === undefined ? this.#element.firstChild : previous.nextSibling;
            if (expected !== node) {
                this.#element.insertBefore(node, expected);
            }
            previous = node;
        }
        this.edits.synced();
        this.syncSelection();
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
            node.replaceChildren(...emptyRow(isInline(node)));
        }
        for (const node of [...this.#element.childNodes].filter((child) => !rows.has(child))) {
            node.remove();
        }
        this.edits.synced();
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
        node.append(...emptyRow(inline));
        this.#rows.set(row, node);
        return node;
    }

    #setRowText(node: HTMLElement, text: string): void {
        const inline = isInline(node);
        if (node.childNodes.length !== (inline ? 2 : 1) || !(node.firstChild instanceof Text)) {
            node.replaceChildren(...emptyRow(inline));
        }
        const textNode = node.firstChild as Text;
        if (textNode.data !== text) {
            const edit = minimalEdit(textNode.data, text);
            textNode.replaceData(edit.start, edit.deleteCount, edit.insert);
        }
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

    #domPoint(row: number, column: number): DomPoint | undefined {
        const text = this.#rows.get(row)?.firstChild;
        if (!(text instanceof Text)) {
            return undefined;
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
            this.#ownSelection = selectionKey(anchor[0], anchor[1], focus[0], focus[1]);
            selection.setBaseAndExtent(anchor[0], anchor[1], focus[0], focus[1]);
        }
    }

    #onDomSelection(): void {
        const selection = getSelection();
        if (selection === null || selection.anchorNode === null || !this.#element.contains(selection.anchorNode)) {
            return;
        }
        const key = keyOf(selection);
        if (key === this.#ownSelection) {
            return;
        }
        this.#ownSelection = undefined;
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
        this.#terminal.select(startColumn, startRow, (endRow - startRow) * columns + endColumn - startColumn);
        this.#onSelected?.();
    }
}

/** Whether a row is part of the surface's own text rather than a block in it. */
function isInline(row: HTMLElement): boolean {
    return row.tagName === 'SPAN';
}

/** What a row holds before its text: an empty text node, then an inline row's line break. */
function emptyRow(inline: boolean): readonly Node[] {
    const text = document.createTextNode('');
    return inline ? [text, document.createElement('br')] : [text];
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

/** The DOM's selection as {@link selectionKey} names it, or undefined when it is empty. */
function currentSelection(): string | undefined {
    const selection = getSelection();
    return selection === null || selection.isCollapsed ? undefined : keyOf(selection);
}

function keyOf(selection: Selection): string {
    return selectionKey(selection.anchorNode, selection.anchorOffset, selection.focusNode, selection.focusOffset);
}

function selectionKey(anchor: Node | null, anchorOffset: number, focus: Node | null, focusOffset: number): string {
    return `${rowOf(anchor)}:${anchorOffset}/${rowOf(focus)}:${focusOffset}`;
}
