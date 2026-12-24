/**
 * Renders the user guide's pages, `website/content/guide`, to the in-app guide, `apps/desktop/resources/docs/index.html`
 * (A11Y-10.4, P-18, P-151), which the Help menu opens, and writes the shortcut tables of its keyboard page from the
 * app's keymap. Run it with `pnpm docs:guide` after changing the guide or the keymap; a test fails while either is stale.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bindBook } from './book.ts';
import { renderPage } from './html.ts';
import { GUIDE_FOLDER, readGuide } from './pages.ts';
import { withShortcutTables } from './shortcuts.ts';

/** The page whose tables come from the keymap, and where the in-app guide goes. */
export const GUIDE_PATHS = {
    keyboard: resolve(GUIDE_FOLDER, 'keyboard.md'),
    output: resolve(import.meta.dirname, '../../apps/desktop/resources/docs/index.html'),
} as const;

/** The in-app guide, from the current pages. */
export function renderGuide(stylesheet = 'guide.css'): string {
    return renderPage({ ...bindBook(readGuide()), stylesheet });
}

if (import.meta.main) {
    writeFileSync(GUIDE_PATHS.keyboard, withShortcutTables(readFileSync(GUIDE_PATHS.keyboard, 'utf8')));
    writeFileSync(GUIDE_PATHS.output, renderGuide());
}
