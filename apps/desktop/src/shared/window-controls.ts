/** The height of the title strip the app draws on Linux, and of the window buttons over its end, in pixels. */
export const TITLE_STRIP_HEIGHT = 36;

/** The colors of the window buttons on Linux, as `#rrggbb`, which follow the app's theme (A11Y-07.1). */
export interface WindowControlColors {
    readonly color: string;
    readonly symbolColor: string;
}

/** A color {@link WindowControlColors} may hold. */
export const CONTROL_COLOR = /^#[0-9a-f]{6}$/i;
