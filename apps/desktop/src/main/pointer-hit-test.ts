import type { BrowserWindow } from 'electron';

/** The part of a window this module touches: its default content view. */
export type ContentViewHolder = Pick<BrowserWindow, 'contentView'>;

/**
 * Lets screen readers that read under the pointer through MSAA, NVDA's mouse tracking and JAWS' mouse echo, reach the
 * page (A11Y-06.5). Since Electron 30 a BrowserWindow's default content view, an empty view, lies over its web
 * contents, and the hit tests those screen readers make (`AccessibleObjectFromPoint`) stop on it as a nameless pane
 * with no children (electron/electron#42945, which electron/electron#56093 fixes, unmerged); UI Automation's go around
 * it, so Narrator and Magnifier never showed it.
 * Hidden, it takes no hit tests and still holds nothing. Windows only for now: on Linux AT-SPI hit tests stop on it
 * too, as the closed electron/electron#53460 reported, which E7 covers, and whether macOS accessibility hit tests do is
 * unchecked, as
 * Electron's macOS targeter routes mouse events past it, not necessarily accessibility hit tests (A11Y-13.4). Drop
 * this once Electron fixes the issue.
 */
export function letPointerReachPage(window: ContentViewHolder, platform: NodeJS.Platform): void {
    if (platform === 'win32') {
        window.contentView.setVisible(false);
    }
}
