import type { Terminal } from '@xterm/xterm';

/**
 * How long after the last change a selection is written: Chromium writes its own version of it at each change, which
 * leaves out the breaks between rows, so this one must come last.
 */
const SETTLE_MS = 150;
/** A paste this soon after a middle click is the click's own, not one the user asked for with the keyboard. */
const CLICK_PASTE_MS = 200;
const MIDDLE = 1;

/** What the PRIMARY selection needs from a terminal's view. */
export interface PrimarySelectionOptions {
    readonly terminal: Terminal;
    /** The view's root, which gets every click and paste in it. */
    readonly root: HTMLElement;
    /** Puts text in the PRIMARY selection. */
    readonly select: (text: string) => void;
}

/**
 * The PRIMARY selection of Linux desktops: what the user selects in the terminal goes there, as the text a copy would
 * give (US-7.1.2, A11Y-04.2, P-130). Chromium itself pastes it at a middle click, which the input layer takes like any
 * paste. While a program takes the mouse, though, a middle click is the program's alone, unless Shift is held.
 */
export class PrimarySelection {
    readonly #options: PrimarySelectionOptions;
    #timer: ReturnType<typeof setTimeout> | undefined;
    #programClickAt = Number.NEGATIVE_INFINITY;

    /** The PRIMARY selection for one terminal. */
    constructor(options: PrimarySelectionOptions) {
        this.#options = options;
    }

    /** Listens on the view until the returned function is called. */
    listen(): () => void {
        const { root } = this.#options;
        const onMouseUp = (event: MouseEvent): void => this.#released(event);
        const onPaste = (event: ClipboardEvent): void => {
            if (event.timeStamp - this.#programClickAt < CLICK_PASTE_MS) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        };
        root.addEventListener('mouseup', onMouseUp, { capture: true });
        root.addEventListener('paste', onPaste, { capture: true });
        return () => {
            clearTimeout(this.#timer);
            root.removeEventListener('mouseup', onMouseUp, { capture: true });
            root.removeEventListener('paste', onPaste, { capture: true });
        };
    }

    /**
     * The user selected something, or assistive technology did for them: `selected` in review mode, otherwise what the
     * terminal has selected by then. It is written once it stops changing.
     */
    changed(selected?: string): void {
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => {
            const text = selected ?? this.#options.terminal.getSelection();
            if (text !== '') {
                this.#options.select(text);
            }
        }, SETTLE_MS);
    }

    #released(event: MouseEvent): void {
        const { terminal } = this.#options;
        const programs = terminal.modes.mouseTrackingMode !== 'none';
        if (event.button === MIDDLE) {
            this.#programClickAt = programs && !event.shiftKey ? event.timeStamp : Number.NEGATIVE_INFINITY;
        } else if (programs && terminal.hasSelection()) {
            this.changed();
        }
    }
}
