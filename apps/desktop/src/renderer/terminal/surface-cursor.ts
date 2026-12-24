import type { IDisposable, Terminal } from '@xterm/xterm';
import type { CursorStyle } from '../../shared/terminal-appearance';
import type { BlinkTarget } from './cursor-blink';

/** How long a blinking cursor is shown, and then hidden, as in xterm.js. */
const BLINK_PHASE_MS = 600;
/** The shape a program asks for with DECSCUSR 1 to 6; the odd ones ask for blinking as well. */
const PROGRAM_SHAPES: readonly CursorStyle[] = ['block', 'block', 'underline', 'underline', 'bar', 'bar'];

/** A cursor a program asked for. */
interface ProgramCursor {
    readonly shape: CursorStyle;
    readonly steady: boolean;
}

/**
 * Draws the cursor of a terminal whose focus is on the Accessible Text Surface. xterm.js itself never has the focus,
 * so it always draws the cursor for a terminal without it, `cursorInactiveStyle`, and neither the user's shape nor a
 * program's, nor any blinking, would ever show (A11Y-07.8, US-1.11). This gives that option the shape to draw: an
 * outline without the focus (A11Y-06.6), otherwise the program's shape (DECSCUSR) or else the user's, and none at all
 * while a blinking cursor is hidden. A program can stop the blinking but not start it, as nothing blinks unless the
 * user wants it to (A11Y-08.1).
 */
export class SurfaceCursor implements BlinkTarget, IDisposable {
    readonly #terminal: Terminal;
    readonly #disposables: readonly IDisposable[];
    #program: ProgramCursor | undefined;
    #focused = false;
    #blinks = false;
    #hidden = false;
    #phase: ReturnType<typeof setTimeout> | undefined;

    /** Draws `terminal`'s cursor, without the focus at first. */
    constructor(terminal: Terminal) {
        this.#terminal = terminal;
        const { parser } = terminal;
        // xterm.js handles them all too, and forgets a program's cursor at the same sequences.
        this.#disposables = [
            parser.registerCsiHandler({ intermediates: ' ', final: 'q' }, (params) => this.#asked(params[0] ?? 1)),
            parser.registerCsiHandler({ intermediates: '!', final: 'p' }, () => this.#asked(0)),
            parser.registerEscHandler({ final: 'c' }, () => this.#asked(0)),
            terminal.onCursorMove(() => this.#show()),
        ];
        this.#draw();
    }

    /** Whether the cursor may blink now: the user wants it, the OS does not reduce motion, and there was input. */
    set cursorBlink(blinks: boolean) {
        this.#blinks = blinks;
        this.#show();
    }

    /** Draws the cursor for a terminal with the focus, or without it. */
    setFocused(focused: boolean): void {
        this.#focused = focused;
        this.#show();
    }

    /** Sets the shape the user chose and the width of a bar. */
    setShape(shape: CursorStyle, barWidth: number): void {
        this.#terminal.options.cursorStyle = shape;
        this.#terminal.options.cursorWidth = barWidth;
        this.#draw();
    }

    /** Forgets what a program asked for, as the terminal was reset. */
    reset(): void {
        this.#asked(0);
    }

    /** Stops blinking and following the output. */
    dispose(): void {
        clearTimeout(this.#phase);
        for (const disposable of this.#disposables) {
            disposable.dispose();
        }
    }

    /** Takes a DECSCUSR request, 0 for the user's own cursor; false, so that xterm.js handles the sequence too. */
    #asked(request: number | readonly number[]): boolean {
        const number = Number(request);
        const shape = PROGRAM_SHAPES[number - 1];
        if (shape !== undefined) {
            this.#program = { shape, steady: number % 2 === 0 };
        } else if (number === 0) {
            this.#program = undefined;
        }
        this.#show();
        return false;
    }

    /** Shows the cursor, from where it blinks on if it may: one that just moved or changed is never hidden. */
    #show(): void {
        clearTimeout(this.#phase);
        this.#hidden = false;
        this.#draw();
        if (this.#focused && this.#blinks && this.#program?.steady !== true) {
            this.#phase = setTimeout(() => this.#turn(), BLINK_PHASE_MS);
        }
    }

    #turn(): void {
        this.#hidden = !this.#hidden;
        this.#draw();
        this.#phase = setTimeout(() => this.#turn(), BLINK_PHASE_MS);
    }

    #draw(): void {
        const { options } = this.#terminal;
        const shape = this.#hidden ? 'none' : (this.#program?.shape ?? options.cursorStyle ?? 'block');
        options.cursorInactiveStyle = this.#focused ? shape : 'outline';
    }
}
