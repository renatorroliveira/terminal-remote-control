import type { BrowserWindow } from 'electron';

/** The part of a window this module touches: its default content view. */
export type ContentViewHolder = Pick<BrowserWindow, 'contentView'>;

/**
 * Lets screen readers that read under the pointer, through MSAA (NVDA's mouse tracking and JAWS' mouse echo) or
 * AT-SPI2 (Orca's mouse review), reach the page (A11Y-06.5). Since Electron 30 a BrowserWindow's default content view,
 * an empty view, lies over its web contents, and the hit tests those screen readers make (`AccessibleObjectFromPoint`,
 * and `GetAccessibleAtPoint` on Linux) stop on it as a nameless pane with no children (electron/electron#42945, which
 * electron/electron#56093 fixes, unmerged); UI Automation's go around it, so Narrator and Magnifier never showed it.
 * Hidden, it takes no hit tests and still holds nothing. Whether macOS accessibility hit tests stop on it is
 * unchecked, as Electron's macOS targeter routes mouse events past it, not necessarily accessibility hit tests
 * (A11Y-13.4). Drop this once Electron fixes the issue.
 */
export function letPointerReachPage(window: ContentViewHolder, platform: NodeJS.Platform): void {
    if (platform === 'win32' || platform === 'linux') {
        window.contentView.setVisible(false);
    }
}
