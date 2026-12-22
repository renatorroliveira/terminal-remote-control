import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron';
import { TITLE_STRIP_HEIGHT, type WindowControlColors } from '../shared/window-controls';

/**
 * How a window's frame is made. On Linux the page starts at the window's top edge and draws the title strip itself,
 * with only the window buttons laid over it: Chromium gives AT-SPI2 the bounds of text from the page's corner where
 * clients expect the window's (`AXCoordinateSystem::kRootFrame` for `ATK_XY_WINDOW`), so below a menu bar or a title bar
 * that the app draws, as on GNOME, GNOME Magnifier follows the caret, and Orca reads under the pointer, that much too
 * high (A11Y-13.4, S10). Drop this once Chromium counts from the window.
 */
export function windowFrameOptions(platform: NodeJS.Platform): BrowserWindowConstructorOptions {
    return platform === 'linux' ? { titleBarStyle: 'hidden', titleBarOverlay: { height: TITLE_STRIP_HEIGHT } } : {};
}

/** Gives the window buttons over the title strip the theme's colors; only Linux windows have them. */
export function colorWindowControls(
    window: Pick<BrowserWindow, 'setTitleBarOverlay' | 'isDestroyed'> | undefined,
    colors: WindowControlColors,
    platform: NodeJS.Platform,
): void {
    if (platform === 'linux' && window !== undefined && !window.isDestroyed()) {
        window.setTitleBarOverlay({ ...colors, height: TITLE_STRIP_HEIGHT });
    }
}
