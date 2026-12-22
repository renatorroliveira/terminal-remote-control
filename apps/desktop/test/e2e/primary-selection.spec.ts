import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import { shortcutKeys } from '../test-platform';
import {
    launchWithTestHosts,
    openTerminal,
    removeInstall,
    rowTexts,
    scratchInstallRoot,
    type TestHostApp,
    testHostsMissing,
} from './support/test-host';

const missing = process.platform === 'linux' ? testHostsMissing() : 'only Linux has the PRIMARY selection';

function primary(app: ElectronApplication): Promise<string> {
    return app.evaluate(({ clipboard }) => clipboard.selection.readText());
}

function copied(app: ElectronApplication): Promise<string> {
    return app.evaluate(({ clipboard }) => clipboard.readText());
}

function setPrimary(app: ElectronApplication, text: string): Promise<void> {
    return app.evaluate(({ clipboard }, wanted) => clipboard.selection.writeText(wanted), text);
}

/** A point in a terminal cell, near its left edge, so a drag from it takes the whole cell. */
async function cell(
    terminal: Locator,
    row: number,
    column: number,
): Promise<{ readonly x: number; readonly y: number }> {
    const box = await terminal.boundingBox();
    const [columns, rows] = await terminal.evaluate((surface: HTMLElement) => [
        Number(surface.dataset['columns']),
        Number(surface.dataset['rows']),
    ]);
    if (box === null || !columns || !rows) {
        throw new Error('the terminal is not shown');
    }
    const screen = await terminal.page().locator('.xterm-screen').boundingBox();
    const [width, height] = [(screen?.width ?? box.width) / columns, (screen?.height ?? box.height) / rows];
    return { x: (screen?.x ?? box.x) + (column + 0.2) * width, y: (screen?.y ?? box.y) + (row + 0.5) * height };
}

function selectionIsEmpty(terminal: Locator): Promise<boolean> {
    return terminal.evaluate(() => getSelection()?.isCollapsed ?? true);
}

async function drag(window: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    await window.mouse.move(from.x, from.y);
    await window.mouse.down();
    await window.mouse.move(to.x, to.y, { steps: 8 });
    await window.mouse.up();
}

/** Runs a command that leaves its output alone on the screen, from the first row. */
async function show(launched: TestHostApp, terminal: Locator, command: string, last: RegExp): Promise<void> {
    await terminal.focus();
    await launched.window.keyboard.type(`clear; ${command}`);
    await launched.window.keyboard.press('Enter');
    await expect
        .poll(async () => (await rowTexts(terminal)).some((row) => last.test(row)), { timeout: 15_000 })
        .toBe(true);
}

/** Clicks the Menu button and picks `label` in Edit, without the native menu itself, which Playwright cannot reach. */
async function pickFromMenuButton({ app, window }: TestHostApp, label: string): Promise<void> {
    await app.evaluate(({ BrowserWindow, Menu }, wanted) => {
        const original = Menu.prototype.popup;
        Menu.prototype.popup = function pick(this: Electron.Menu): void {
            Menu.prototype.popup = original;
            const edit = this.items.find((item) => item.label === '&Edit')?.submenu;
            const [window] = BrowserWindow.getAllWindows();
            edit?.items.find((item) => item.label === wanted)?.click(undefined, window, window?.webContents);
        };
    }, label);
    await window.getByRole('button', { name: 'Menu', exact: true }).click();
}

test.describe('the PRIMARY selection (US-7.1.2, A11Y-04.2, P-130)', () => {
    test.skip(missing !== undefined, missing);
    const root = scratchInstallRoot();
    let launched: TestHostApp;
    let terminal: Locator;

    test.beforeAll(async () => {
        launched = await launchWithTestHosts(root);
        terminal = await openTerminal(launched.window, 'trc-ubuntu');
        await expect.poll(async () => (await rowTexts(terminal)).join('\n'), { timeout: 30_000 }).toMatch(/[$#] *$/m);
    });

    test.afterAll(async () => {
        await launched?.app.close();
        removeInstall('trc-ubuntu', root);
    });

    test('holds the text a copy would give: wrapped rows joined, no trailing blanks', async () => {
        const columns = await terminal.evaluate((surface: HTMLElement) => Number(surface.dataset['columns']));
        await show(launched, terminal, `printf '%0.sw' $(seq ${columns + 5}); echo; echo second`, /^second$/);
        await drag(launched.window, await cell(terminal, 0, 0), await cell(terminal, 2, 30));
        await expect.poll(() => primary(launched.app)).toBe(`${'w'.repeat(columns + 5)}\nsecond`);
    });

    test('keeps the text when the selection ends, as X11 and Wayland apps do', async () => {
        await show(launched, terminal, 'echo keepme', /^keepme$/);
        const at = await cell(terminal, 0, 2);
        await launched.window.mouse.dblclick(at.x, at.y);
        await expect.poll(() => primary(launched.app)).toBe('keepme');
        await launched.window.mouse.click(at.x + 300, at.y + 100);
        await expect.poll(() => selectionIsEmpty(terminal)).toBe(true);
        expect(await primary(launched.app)).toBe('keepme');
    });

    test('is pasted by a middle click', async () => {
        await show(launched, terminal, 'echo ready', /^ready$/);
        await setPrimary(launched.app, 'echo from-primary');
        const at = await cell(terminal, 5, 10);
        await launched.window.mouse.click(at.x, at.y, { button: 'middle' });
        await expect.poll(async () => (await rowTexts(terminal)).join('\n')).toMatch(/[$#] echo from-primary$/m);
        await launched.window.keyboard.press('Control+U');
    });

    test('is left alone where there is no text to select, so a middle click never sends Return (A11Y-04.6)', async () => {
        const { app, window } = launched;
        await show(launched, terminal, String.raw`printf 'one\n\nthree\n'; read -r x; echo "got<$x>"`, /^three$/);
        const [between, below, farther] = [
            await cell(terminal, 1, 9),
            await cell(terminal, 9, 9),
            await cell(terminal, 13, 9),
        ];
        const gestures = {
            'a double-click on a blank row': () => window.mouse.dblclick(between.x, between.y),
            'a triple click on a blank row': () => window.mouse.click(between.x, between.y, { clickCount: 3 }),
            'a double-click below the text': () => window.mouse.dblclick(below.x, below.y),
            'a drag over rows below the text': () => drag(window, below, farther),
        };
        for (const [name, gesture] of Object.entries(gestures)) {
            await setPrimary(app, 'kept');
            await gesture();
            await window.waitForTimeout(400);
            expect(await primary(app), name).toBe('kept');
        }
        await window.mouse.click(below.x, below.y, { button: 'middle' });
        await expect.poll(async () => (await rowTexts(terminal)).join('\n')).toContain('kept');
        expect((await rowTexts(terminal)).join('\n')).not.toContain('got<');
        await window.keyboard.press('Control+C');
    });

    test('is asked about when it holds several lines, like any paste', async () => {
        await setPrimary(launched.app, 'echo one\necho two');
        const at = await cell(terminal, 5, 10);
        await launched.window.mouse.click(at.x, at.y, { button: 'middle' });
        const dialog = launched.window.getByRole('alertdialog').or(launched.window.getByRole('dialog'));
        await expect(dialog).toContainText('2 lines');
        await launched.window.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
    });

    test('stays apart from the clipboard, which Copy and Paste in the Menu button use on the terminal (US-7.1.4)', async () => {
        await show(launched, terminal, 'echo copied', /^copied$/);
        const at = await cell(terminal, 0, 2);
        await launched.window.mouse.dblclick(at.x, at.y);
        await expect.poll(() => primary(launched.app)).toBe('copied');
        await setPrimary(launched.app, 'primary-word');
        await pickFromMenuButton(launched, 'Copy');
        await expect.poll(() => copied(launched.app)).toBe('copied');
        await launched.window.keyboard.type('echo ');
        await pickFromMenuButton(launched, 'Paste');
        await expect.poll(async () => (await rowTexts(terminal)).join('\n')).toMatch(/[$#] echo copied$/m);
        await expect(terminal).toBeFocused();
        await launched.window.keyboard.press('Control+U');
    });

    test('stays out of a program that takes the mouse, unless Shift is held', async () => {
        await show(
            launched,
            terminal,
            `echo mouse-ready; printf '\\033[?1000h\\033[?1006h'; cat -v; printf '\\033[?1000l\\033[?1006l'`,
            /^mouse-ready$/,
        );
        await setPrimary(launched.app, 'from-primary');
        const at = await cell(terminal, 5, 10);
        await expect.poll(() => terminal.getAttribute('data-mouse')).toBe('on');
        await launched.window.mouse.click(at.x, at.y, { button: 'middle' });
        await launched.window.keyboard.press('Enter');
        await expect.poll(async () => (await rowTexts(terminal)).join('\n')).toContain('^[[<1;11;6M');
        expect((await rowTexts(terminal)).join('\n')).not.toContain('from-primary');
        await launched.window.keyboard.down('Shift');
        await launched.window.mouse.click(at.x, at.y, { button: 'middle' });
        await launched.window.keyboard.up('Shift');
        await expect.poll(async () => (await rowTexts(terminal)).join('\n')).toContain('from-primary');
        await launched.window.keyboard.press('Control+C');
    });

    test('holds text selected with Shift while a program takes the mouse', async () => {
        await show(
            launched,
            terminal,
            "echo in-the-program; printf '\\033[?1000h'; cat; printf '\\033[?1000l'",
            /^in-the-program$/,
        );
        await expect.poll(() => terminal.getAttribute('data-mouse')).toBe('on');
        await launched.window.keyboard.down('Shift');
        await drag(launched.window, await cell(terminal, 0, 0), await cell(terminal, 0, 14));
        await launched.window.keyboard.up('Shift');
        await expect.poll(() => primary(launched.app)).toBe('in-the-program');
        await launched.window.keyboard.press('Control+C');
    });

    test('holds text selected in review mode', async () => {
        await show(launched, terminal, 'echo first; echo second', /^second$/);
        await launched.window.keyboard.press(shortcutKeys('review.toggle'));
        const review = launched.window.getByRole('textbox', { name: /^Review / });
        await expect(review).toBeFocused();
        await launched.window.keyboard.press('Control+Home');
        await launched.window.keyboard.press('Shift+ArrowDown');
        await launched.window.keyboard.press('Shift+End');
        await expect.poll(() => primary(launched.app)).toBe('first\nsecond');
        await launched.window.keyboard.press('Escape');
    });
});
