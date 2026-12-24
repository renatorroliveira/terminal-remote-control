import type { Terminal } from '@xterm/xterm';
import type { AtsSurface } from './ats-surface';
import { cellFontFamily } from './cell-font';
import { type CellSize, fitGrid, type GridFit, glyphSpacing } from './grid-fit';

/** The elements a terminal's size and alignment depend on. */
export interface GeometryElements {
    /** The space the terminal may fill. */
    readonly frame: HTMLElement;
    /** The box sized to the grid and centered in the frame. */
    readonly host: HTMLElement;
    readonly surface: HTMLElement;
    /** A hidden run of glyphs in the surface's font, for the glyph advance. */
    readonly measurer: HTMLElement;
}

/** A grid's columns and rows. */
export interface GridSize {
    readonly cols: number;
    readonly rows: number;
}

/** How a terminal's grid is sized. */
export interface GeometryOptions {
    /** The widest the grid gets. */
    readonly maxColumns: number;
    /** Hears the grid that fits the frame, after every fit. */
    readonly onFit: (size: GridSize) => void;
}

/** The width xterm keeps for its scrollbar, in CSS pixels. */
export const SCROLLBAR_WIDTH = 14;

const MEASURE_GLYPHS = 64;

/**
 * Fits the grid to its frame, at most `maxColumns` wide and centered, and keeps the Accessible Text Surface on the
 * grid: row height equals the cell height, and its font makes every letter exactly as wide as its cells, so the
 * caret and the selection sit on the cells they stand for (A11Y-04.5, A11Y-06.3, A11Y-07.4).
 */
export class TerminalGeometry {
    readonly #terminal: Terminal;
    readonly #elements: GeometryElements;
    readonly #ats: AtsSurface;
    readonly #maxColumns: number;
    #observer: ResizeObserver | undefined;
    readonly #onFit: (size: GridSize) => void;
    #fitted: () => void = () => undefined;
    #extraSpacing = 0;
    #forced: GridSize | undefined;
    /** The cell size last measured on a drawn grid. */
    #cellSize: CellSize | undefined;
    /** The screen's size when the grid last changed, until the renderer draws the new grid. */
    #undrawn: Size | undefined;

    /** Binds the geometry to a terminal and its elements; `options.onFit` hears the grid each fit finds. */
    constructor(terminal: Terminal, elements: GeometryElements, ats: AtsSurface, options: GeometryOptions) {
        this.#terminal = terminal;
        this.#elements = elements;
        this.#ats = ats;
        this.#maxColumns = options.maxColumns;
        this.#onFit = options.onFit;
        elements.measurer.textContent = 'W'.repeat(MEASURE_GLYPHS);
    }

    /**
     * Shows the grid at `size` whatever the frame fits, as another client set a shared session's size (P-31), or
     * fits the frame again when `undefined`.
     */
    setForcedSize(size: GridSize | undefined): void {
        this.#forced = size;
        this.fit();
    }

    /**
     * Fits now and whenever the frame or the rendered grid changes size; the renderer sizes the grid only after its
     * first frame. Resolves after the first fit.
     */
    observe(): Promise<void> {
        const fitted = new Promise<void>((resolve) => {
            this.#fitted = resolve;
        });
        this.#observer = new ResizeObserver(() => this.fit());
        this.#observer.observe(this.#elements.frame);
        const screen = this.#terminal.element?.querySelector('.xterm-screen');
        if (screen !== null && screen !== undefined) {
            this.#observer.observe(screen);
        }
        this.fit();
        return fitted;
    }

    /** Adds space between columns, in CSS pixels, on top of the spacing that aligns glyphs to device pixels. */
    setExtraSpacing(spacing: number): void {
        this.#extraSpacing = spacing;
        this.fit();
    }

    /** Resizes the grid to the frame, then realigns the surface. */
    fit(): void {
        const spacing = glyphSpacing(this.#advance(), window.devicePixelRatio) + this.#extraSpacing;
        if (this.#terminal.options.letterSpacing !== spacing) {
            this.#terminal.options.letterSpacing = spacing;
        }
        const cell = this.#cell();
        const grid = cell === undefined ? undefined : this.#grid(cell);
        if (cell === undefined || grid === undefined) {
            return;
        }
        this.#onFit({ cols: grid.cols, rows: grid.rows });
        const shown = this.#forced ?? grid;
        const width = shown.cols * cell.width + SCROLLBAR_WIDTH;
        this.#elements.host.style.width = `${width + padding(this.#elements.host).width}px`;
        if (shown.cols !== this.#terminal.cols || shown.rows !== this.#terminal.rows) {
            this.#undrawn = this.#screen();
            this.#terminal.resize(shown.cols, shown.rows);
        }
        this.align();
        this.#fitted();
    }

    /** Matches the surface's rows and glyph advance to the rendered cells. */
    align(): void {
        const cell = this.#cell();
        if (cell === undefined) {
            return;
        }
        const { surface } = this.#elements;
        surface.dataset['columns'] = String(this.#terminal.cols);
        surface.dataset['rows'] = String(this.#terminal.rows);
        surface.style.width = `${cell.width * this.#terminal.cols}px`;
        this.#setLetterWidth(cell.width);
        this.#ats.setCellSize(cell);
    }

    /** Stops observing the frame. */
    dispose(): void {
        this.#observer?.disconnect();
        this.#fitted();
    }

    /** Makes the surface's letters as wide as their cells, or without a font for it, those of the terminal's font. */
    #setLetterWidth(cellWidth: number): void {
        const { style } = this.#elements.surface;
        const { fontFamily = '', fontSize = 1 } = this.#terminal.options;
        const family = cellFontFamily(cellWidth / fontSize);
        style.fontFamily = family === undefined ? fontFamily : `${family}, ${fontFamily}`;
        style.letterSpacing = family === undefined ? `${cellWidth - this.#advance()}px` : '0px';
        // Where the screen's scale is not whole, letters would otherwise be rounded to whole pixels.
        style.textRendering = family === undefined ? '' : 'geometricPrecision';
    }

    #advance(): number {
        return this.#elements.measurer.getBoundingClientRect().width / MEASURE_GLYPHS;
    }

    #grid(cell: CellSize): GridFit | undefined {
        const frame = contentBox(this.#elements.frame);
        const inner = padding(this.#elements.host);
        const space = { width: frame.width - inner.width, height: frame.height - inner.height };
        if (space.width <= 0 || space.height <= 0) {
            return undefined;
        }
        return fitGrid({
            width: space.width,
            height: space.height,
            cell,
            scrollbar: SCROLLBAR_WIDTH,
            maxColumns: this.#maxColumns,
        });
    }

    /**
     * The size of one cell: the drawn screen over the grid, or the last one measured while the renderer has not drawn
     * the grid's last change. xterm.js puts a resize off while the terminal is out of view, and the screen it keeps
     * meanwhile, over the new grid, would give a smaller cell and a larger grid at every fit.
     */
    #cell(): CellSize | undefined {
        const screen = this.#screen();
        if (screen === undefined) {
            return undefined;
        }
        const undrawn = this.#undrawn;
        if (undrawn !== undefined && undrawn.width === screen.width && undrawn.height === screen.height) {
            return this.#cellSize;
        }
        this.#undrawn = undefined;
        this.#cellSize = { width: screen.width / this.#terminal.cols, height: screen.height / this.#terminal.rows };
        return this.#cellSize;
    }

    #screen(): Size | undefined {
        const screen = this.#terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect();
        if (screen === undefined || screen.width === 0 || screen.height === 0) {
            return undefined;
        }
        return { width: screen.width, height: screen.height };
    }
}

interface Size {
    readonly width: number;
    readonly height: number;
}

function contentBox(element: HTMLElement): Size {
    const inner = padding(element);
    return { width: element.clientWidth - inner.width, height: element.clientHeight - inner.height };
}

function padding(element: HTMLElement): Size {
    const style = getComputedStyle(element);
    return {
        width: Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight),
        height: Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom),
    };
}
