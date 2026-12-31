import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ElectronApplication } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { shortcutKeys } from '../test-platform';
import {
    type AxApp,
    axHostMissing,
    boxOf,
    cellInPage,
    checkAnnouncements,
    checkBlankRowSelection,
    hasFocus,
    knowsKeyboardLayout,
    launchSayingHi,
    middle,
    PROMPT_END,
    type Rect,
    rowLength,
    runProbe,
    selectionIn,
    skipReason,
} from './support/ax-app';
import { focusWindow, invisibleBorder, ON_GNOME } from './support/gnome';

const PROBE = resolve(import.meta.dirname, '../../../../tools/atspi-probe/target/release/atspi-probe');

interface FocusedReport {
    readonly role?: string;
    readonly name?: string;
    readonly editable?: boolean;
    readonly readOnly?: boolean;
    readonly bounds?: Rect;
    readonly text?: {
        readonly value: string;
        readonly characterCount: number;
        readonly caret: number;
        readonly caretBounds: Rect;
        readonly endBounds: Rect;
        readonly caretLine: string;
        readonly selections: readonly { readonly text: string }[];
    };
    readonly error?: string;
}

/** What GNOME Magnifier learns of the caret: the element that said it moved, and the bounds there. */
interface CaretReport {
    readonly role?: string;
    readonly focused?: boolean;
    readonly caret?: number;
    readonly caretBounds?: Rect;
    readonly error?: string;
}

interface PointReport {
    readonly role?: string;
    readonly name?: string;
    readonly line?: string;
    /** The whole text of the element, which Orca reads when the pointer enters it. */
    readonly text?: string;
    readonly through?: readonly string[];
    readonly error?: string;
}

function probe<Report>(args: readonly string[]): Promise<Report> {
    return runProbe(PROBE, args);
}

/** What a caret event tells GNOME Magnifier, for the last one `act` causes. */
async function caretAfter(launched: AxApp, act: () => Promise<void>): Promise<CaretReport> {
    const listening = probe<CaretReport>(['caret', String(launched.app.process().pid), '2500']);
    await launched.window.waitForTimeout(700);
    await act();
    return listening;
}

/** The Magnifier follows only the focused element, to bounds that must lie on the cell, in pixels of the window. */
function expectOnCell(report: CaretReport, cell: Rect): void {
    expect([report.role, report.focused], JSON.stringify(report)).toEqual(['entry', true]);
    const bounds = report.caretBounds;
    expect(bounds?.height ?? 0, JSON.stringify(report)).toBeGreaterThan(0);
    expect(Math.abs((bounds?.x ?? 0) - cell.x), JSON.stringify({ bounds, cell })).toBeLessThan(cell.width / 2 + 1);
    expect(Math.abs((bounds?.y ?? 0) - cell.y), JSON.stringify({ bounds, cell })).toBeLessThan(cell.height / 2 + 1);
}

function selectedText(report: FocusedReport): readonly string[] | undefined {
    return report.text?.selections.map((selection) => selection.text);
}

/** What Orca's mouse review finds at the middle of a rectangle of the page, which starts at the window's corner. */
async function under(launched: AxApp, rect: Rect): Promise<PointReport> {
    const { x, y } = middle(rect);
    const pid = String(launched.app.process().pid);
    return probe(['at', pid, String(Math.round(x)), String(Math.round(y))]);
}

const skip = skipReason('linux', axHostMissing() ?? (existsSync(PROBE) ? undefined : 'build tools/atspi-probe'));

describe.skipIf(skip !== undefined)('the terminal in AT-SPI2 (A11Y-01, A11Y-04, A11Y-06, A11Y-13, S10)', () => {
    let launched: AxApp;
    const focused = (): Promise<FocusedReport> => probe(['focused', String(launched.app.process().pid), '5000']);

    /** The named items of the native menu that is open, and which has the focus, as AT-SPI2 has them. */
    const openMenu = async () => {
        const tree = await probe<
            readonly { readonly role: string; readonly name: string; readonly focused: boolean }[]
        >(['tree', String(launched.app.process().pid)]);
        const items = tree.filter(({ role, name }) => ['menu', 'menu item'].includes(role) && name !== '');
        return { items: items.map(({ name }) => name), focused: items.find((item) => item.focused)?.name };
    };

    beforeAll(async () => {
        launched = await launchSayingHi((app) => (ON_GNOME ? maximize(app, true) : Promise.resolve()));
    }, 180_000);

    afterAll(() => launched?.close());

    it('is the focused, named entry holding the terminal text as lines (A11Y-01, A11Y-06.1)', async () => {
        // Chromium hands its tree on up to 160 ms after the page changed, and the caret after the text.
        const lines = async () => (await focused()).text?.value.split('\n').slice(0, 2);
        await expect.poll(lines, { timeout: 5_000 }).toEqual(['hi', expect.stringMatching(PROMPT_END)]);
        const caretLine = async () => (await focused()).text?.caretLine.trimEnd();
        await expect.poll(caretLine, { timeout: 5_000 }).toMatch(PROMPT_END);
        const report = await focused();
        expect(report.role, JSON.stringify(report)).toBe('entry');
        expect([report.editable, report.readOnly]).toEqual([true, false]);
        expect(report.name?.endsWith(`, ${launched.host}`), report.name).toBe(true);
    });

    it('knows what the keys type, for shortcuts on any keyboard layout (A11Y-05.2)', async () => {
        expect(await knowsKeyboardLayout(launched)).toBe(true);
    });

    it('says a command’s output and what changed through the announcements Orca speaks (A11Y-02.1, A11Y-12.1)', async () => {
        await focused();
        await checkAnnouncements(launched, (ms) =>
            probe(['announcements', String(launched.app.process().pid), String(ms)]),
        );
    });

    it('raises caret events GNOME Magnifier follows, with bounds on the cursor’s cell (A11Y-06.2, A11Y-13.3)', async () => {
        const prompt = await rowLength(launched, 1);
        const typed = await caretAfter(launched, () => launched.window.keyboard.type('x'));
        expectOnCell(typed, await cellInPage(launched, 1, prompt + 1));
        const middle = await caretAfter(launched, () => launched.window.keyboard.press('ArrowLeft'));
        expectOnCell(middle, await cellInPage(launched, 1, prompt));
        await launched.window.keyboard.press('ArrowRight');
        await launched.window.keyboard.press('Backspace');
        await expect.poll(() => rowLength(launched, 1)).toBe(prompt);
    });

    it('reads the line under the pointer, as Orca’s mouse review does (A11Y-06.5, A11Y-13.2)', async () => {
        const report = await under(launched, await cellInPage(launched, 0, 0));
        expect(report.line?.trim(), JSON.stringify(report)).toBe('hi');
        const prompt = await under(launched, await cellInPage(launched, 1, 0));
        expect(prompt.line, JSON.stringify(prompt)).toMatch(PROMPT_END);
    });

    it('opens the Menu button’s menus as a menu that Orca reads, and gives focus back (US-7.1, A11Y-05)', async () => {
        const { app, window, terminal } = launched;
        await window.getByRole('button', { name: 'Menu', exact: true }).focus();
        await window.keyboard.press('Enter');
        try {
            await expect.poll(openMenu, { timeout: 5_000 }).toEqual({
                items: ['File', 'Edit', 'View', 'Terminal', 'Help'],
                focused: 'File',
            });
        } finally {
            await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.closePopup());
        }
        await expect.poll(openMenu, { timeout: 5_000 }).toEqual({ items: [], focused: undefined });
        await expect.poll(() => hasFocus(terminal)).toBe(true);
    });

    it.skipIf(!ON_GNOME)(
        'finds the row under the pointer in a window with an invisible border (A11Y-13.2)',
        async () => {
            await maximize(launched.app, false);
            try {
                await checkRowsInsideBorder(launched);
            } finally {
                await maximize(launched.app, true);
            }
        },
    );

    it('reads the line under the pointer while a program takes the mouse (A11Y-06.5, A11Y-13.2)', async () => {
        const { keyboard } = launched.window;
        await keyboard.type(
            String.raw`clear; echo hi; printf '\033[?1000h'; read -r; printf '\033[?1000l'; clear; echo hi`,
        );
        await keyboard.press('Enter');
        const terminal = launched.window.locator('[role="textbox"][aria-multiline="true"]').first();
        await expect.poll(() => terminal.getAttribute('data-mouse')).toBe('on');
        const report = await under(launched, await cellInPage(launched, 0, 0));
        expect(report.line?.trim(), JSON.stringify(report)).toBe('hi');
        await keyboard.press('Enter');
        await expect.poll(() => terminal.getAttribute('data-mouse')).toBe('off');
        await expect.poll(() => rowLength(launched, 1)).toBeGreaterThan(0);
    });

    it('finds the session and the Menu button under the pointer (A11Y-06.5)', async () => {
        const row = launched.window.locator('[role="treeitem"][data-session-key]').first();
        const session = await under(launched, await boxOf(row));
        expect(session.role, JSON.stringify(session)).toBe('tree item');
        const menu = await under(launched, await boxOf(launched.window.getByRole('button', { name: 'Menu' })));
        expect([menu.role, menu.name], JSON.stringify(menu)).toEqual([expect.stringMatching(/button$/), 'Menu']);
    });

    it('exposes a word chosen with the mouse as the selected text (A11Y-04.1)', async () => {
        const cell = await cellInPage(launched, 0, 0);
        await launched.window.mouse.dblclick(cell.x + cell.width / 2, cell.y + cell.height / 2);
        await expect.poll(async () => selectedText(await focused())).toEqual(['hi']);
        await launched.window.mouse.click(cell.x + cell.width * 20, cell.y + cell.height * 8);
    });

    it('exposes what is selected to and from a blank row, and nothing after a quick click (A11Y-04.1, A11Y-04.3)', () =>
        checkBlankRowSelection(launched, async () => {
            const report = await focused();
            return selectionIn(report, selectedText(report)?.join(''));
        }));

    it('gives review mode the same text, a caret with bounds, and the line under the pointer (A11Y-03)', () =>
        checkReviewMode(launched, focused));

    it('keeps the caret’s bounds on the last row, the end of the text (A11Y-13.3)', async () => {
        await launched.window.keyboard.type('seq 1 100');
        await launched.window.keyboard.press('Enter');
        const last = launched.window.locator('[data-row]').last();
        await expect.poll(() => last.textContent()).toMatch(PROMPT_END);
        const caret = await caretAfter(launched, () => launched.window.keyboard.type('y'));
        const { rows, length } = await launched.window.evaluate(() => {
            const all = document.querySelectorAll('[role="textbox"] [data-row]');
            return { rows: all.length, length: all[all.length - 1]?.textContent?.length ?? 0 };
        });
        expectOnCell(caret, await cellInPage(launched, rows - 1, length));
    });
});

describe.skipIf(skip !== undefined)(
    'for a client that only listens, as KMag and KDE’s Zoom on X11 do (A11Y-06.3)',
    () => {
        let launched: AxApp;

        beforeAll(async () => {
            launched = await launchSayingHi();
            await activate(launched.app);
        }, 180_000);

        afterAll(() => launched?.close());

        // Nothing here may ask for an attribute, as every probe but these two does: Chromium builds its tree for that.
        it('reports the caret and each move of the focus, and stays out of screen-reader mode', async () => {
            const { app, window } = launched;
            const prompt = await rowLength(launched, 1);
            const typed = await caretAfter(launched, () => window.keyboard.type('x'));
            expectOnCell(typed, await cellInPage(launched, 1, prompt + 1));
            const listening = probe<readonly { readonly role: string; readonly name: string }[]>([
                'focus-moves',
                String(app.process().pid),
                '2500',
            ]);
            await window.waitForTimeout(700);
            await window.getByRole('button', { name: 'Menu', exact: true }).focus();
            await window.waitForTimeout(300);
            await launched.terminal.focus();
            const moves = await listening;
            expect(moves.map(({ role }) => role)).toEqual([expect.stringMatching(/button$/), 'entry']);
            expect(moves[0]?.name).toBe('Menu');
            expect(await app.evaluate((electron) => electron.app.isAccessibilitySupportEnabled())).toBe(false);
        });
    },
);

/**
 * Finds the first two rows near their top and bottom edges, the window's invisible border counted in. Chromium's first
 * answer after the window changed may still be for how it was before, so this asks until it settles.
 */
async function checkRowsInsideBorder(launched: AxApp): Promise<void> {
    const [x, y] = await invisibleBorder();
    expect(y).toBeGreaterThan(0);
    for (const [row, text] of [
        [0, /^hi$/],
        [1, PROMPT_END],
    ] as const) {
        const cell = await cellInPage(launched, row, 0);
        for (const part of [0.15, 0.85]) {
            const point = { x: x + cell.x + cell.width / 2, y: y + cell.y + cell.height * part, width: 0, height: 0 };
            const found = async (): Promise<string | undefined> => (await under(launched, point)).text?.trim();
            await expect.poll(found, { timeout: 5_000, message: `row ${row} at ${part}` }).toMatch(text);
        }
    }
}

/**
 * Fills the screen with the window, or stops. On Wayland a window that does not fill it has an invisible border, which
 * Chromium counts in the bounds of elements but not of text (S10).
 */
async function maximize(app: ElectronApplication, on: boolean): Promise<void> {
    await app.evaluate(({ BrowserWindow }, wanted) => {
        const [window] = BrowserWindow.getAllWindows();
        return wanted ? window?.maximize() : window?.unmaximize();
    }, on);
    await vi.waitFor(async () => expect((await invisibleBorder())[1] === 0).toBe(on), { timeout: 5_000 });
}

/** Makes the window the active one, as another tells nobody that its focus moved. GNOME starts in its overview. */
async function activate(app: ElectronApplication): Promise<void> {
    if (ON_GNOME) {
        await focusWindow();
    }
    const active = (): Promise<boolean> =>
        app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow() !== null);
    await vi.waitFor(async () => expect(await active()).toBe(true), { timeout: 5_000 });
}

/** Opens review mode on the `hi` session, checks what AT-SPI2 reports for it, then closes it again. */
async function checkReviewMode(launched: AxApp, focused: () => Promise<FocusedReport>): Promise<void> {
    const { window } = launched;
    await window.keyboard.press(shortcutKeys('review.toggle'));
    const review = window.getByRole('textbox', { name: /^Review / });
    await expect.poll(() => hasFocus(review)).toBe(true);
    await expect.poll(async () => (await focused()).name).toMatch(/^Review /);
    const report = await focused();
    expect(report.readOnly).toBe(true);
    expect(report.text?.value.split('\n')[0]).toBe('hi');
    const caret = await caretAfter(launched, () => window.keyboard.press('Control+Home'));
    expect([caret.focused, caret.caret], JSON.stringify(caret)).toEqual([true, 0]);
    const field = await boxOf(review);
    expect(caret.caretBounds?.height ?? 0).toBeGreaterThan(0);
    expect(Math.abs((caret.caretBounds?.y ?? 0) - field.y)).toBeLessThan(20);
    const corner = { x: field.x + 2, y: field.y + 2, width: 6, height: 14 };
    await expect.poll(async () => (await under(launched, corner)).line?.trim(), { timeout: 5_000 }).toBe('hi');
    await window.keyboard.press('Escape');
}
