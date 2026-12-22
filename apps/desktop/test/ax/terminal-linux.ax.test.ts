import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Locator } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    launchWithTestHosts,
    openTerminal,
    removeInstall,
    scratchInstallRoot,
    type TestHostApp,
    testHostsMissing,
} from '../e2e/support/test-host';
import { shortcutKeys } from '../test-platform';
import { invisibleBorder, ON_GNOME } from './support/gnome';

const run = promisify(execFile);
const PROBE = resolve(import.meta.dirname, '../../../../tools/atspi-probe/target/release/atspi-probe');

interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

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

async function probe<Report>(args: readonly string[]): Promise<Report> {
    const stdout = await run(PROBE, [...args]).then(
        (result) => result.stdout,
        (error: { readonly stdout: string }) => error.stdout,
    );
    return JSON.parse(stdout) as Report;
}

/** A terminal cell in the page's CSS pixels. */
async function cellInPage({ window }: TestHostApp, row: number, column: number): Promise<Rect> {
    const grid = await window.evaluate(() => {
        const screen = document.querySelector('.xterm-screen')?.getBoundingClientRect();
        const surface = document.querySelector<HTMLElement>('[role="textbox"][aria-multiline="true"]');
        return {
            left: screen?.left ?? 0,
            top: screen?.top ?? 0,
            width: (screen?.width ?? 0) / Number(surface?.dataset['columns']),
            height: (screen?.height ?? 0) / Number(surface?.dataset['rows']),
        };
    });
    return {
        x: grid.left + column * grid.width,
        y: grid.top + row * grid.height,
        width: grid.width,
        height: grid.height,
    };
}

/** How many characters the terminal's row `row` holds. */
function rowLength({ window }: TestHostApp, row: number): Promise<number> {
    return window.evaluate(
        (wanted) => document.querySelector(`[role="textbox"] [data-row="${wanted}"]`)?.textContent?.length ?? 0,
        row,
    );
}

/** What a caret event tells GNOME Magnifier, for the last one `act` causes. */
async function caretAfter(launched: TestHostApp, act: () => Promise<void>): Promise<CaretReport> {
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

async function boxOf(locator: Locator): Promise<Rect> {
    const box = await locator.boundingBox();
    if (box === null) {
        throw new Error('the element is not shown');
    }
    return box;
}

/** What Orca's mouse review finds at the middle of a rectangle of the page, which starts at the window's corner. */
async function under(launched: TestHostApp, rect: Rect): Promise<PointReport> {
    const [x, y] = [rect.x + rect.width / 2, rect.y + rect.height / 2];
    const pid = String(launched.app.process().pid);
    return probe(['at', pid, String(Math.round(x)), String(Math.round(y))]);
}

const skip =
    process.platform !== 'linux'
        ? 'AT-SPI2 is Linux only'
        : (testHostsMissing() ?? (existsSync(PROBE) ? undefined : 'build tools/atspi-probe'));

describe.skipIf(skip !== undefined)('the terminal in AT-SPI2 (A11Y-01, A11Y-04, A11Y-06, A11Y-13, S10)', () => {
    let launched: TestHostApp;
    const root = scratchInstallRoot();
    const focused = (): Promise<FocusedReport> => probe(['focused', String(launched.app.process().pid), '5000']);

    beforeAll(async () => {
        launched = await launchWithTestHosts(root, { foreground: true });
        if (ON_GNOME) {
            await maximize(launched, true);
        }
        const terminal = await openTerminal(launched.window, 'trc-ubuntu');
        await terminal.focus();
        await launched.window.keyboard.type('clear; echo hi');
        await launched.window.keyboard.press('Enter');
        await terminal.locator('[data-row]', { hasText: /^hi$/ }).waitFor({ timeout: 15_000 });
        await terminal.locator('[data-row="1"]', { hasText: /[$#] $/ }).waitFor({ timeout: 15_000 });
    }, 120_000);

    afterAll(async () => {
        await launched?.app.close();
        removeInstall('trc-ubuntu', root);
    });

    it('is the focused, named entry holding the terminal text as lines (A11Y-01, A11Y-06.1)', async () => {
        const report = await focused();
        expect(report.role, JSON.stringify(report)).toBe('entry');
        expect([report.editable, report.readOnly]).toEqual([true, false]);
        expect(report.name?.endsWith(', trc-ubuntu'), report.name).toBe(true);
        expect(report.text?.value.split('\n').slice(0, 2)).toEqual(['hi', expect.stringMatching(/[$#] $/)]);
        expect(report.text?.caretLine.trimEnd()).toMatch(/[$#]$/);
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
        expect(prompt.line, JSON.stringify(prompt)).toMatch(/[$#] ?$/);
    });

    it.skipIf(!ON_GNOME)(
        'finds the row under the pointer in a window with an invisible border (A11Y-13.2)',
        async () => {
            await maximize(launched, false);
            const [x, y] = await invisibleBorder();
            expect(y).toBeGreaterThan(0);
            for (const [row, text] of [
                [0, /^hi$/],
                [1, /[$#]$/],
            ] as const) {
                const cell = await cellInPage(launched, row, 0);
                for (const part of [0.15, 0.85]) {
                    const middle = { x: x + cell.x + cell.width / 2, y: y + cell.y + cell.height * part };
                    const report = await under(launched, { ...middle, width: 0, height: 0 });
                    expect(report.text?.trim(), JSON.stringify({ row, part, report })).toMatch(text);
                }
            }
            await maximize(launched, true);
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

    it('gives review mode the same text, a caret with bounds, and the line under the pointer (A11Y-03)', () =>
        checkReviewMode(launched, focused));

    it('keeps the caret’s bounds on the last row, the end of the text (A11Y-13.3)', async () => {
        await launched.window.keyboard.type('seq 1 100');
        await launched.window.keyboard.press('Enter');
        const last = launched.window.locator('[data-row]').last();
        await expect.poll(() => last.textContent()).toMatch(/[$#] $/);
        const caret = await caretAfter(launched, () => launched.window.keyboard.type('y'));
        const { rows, length } = await launched.window.evaluate(() => {
            const all = document.querySelectorAll('[role="textbox"] [data-row]');
            return { rows: all.length, length: all[all.length - 1]?.textContent?.length ?? 0 };
        });
        expectOnCell(caret, await cellInPage(launched, rows - 1, length));
    });
});

/**
 * Fills the screen with the window, or stops. On Wayland a window that does not fill it has an invisible border, which
 * Chromium counts in the bounds of elements but not of text (S10).
 */
async function maximize({ app }: TestHostApp, on: boolean): Promise<void> {
    await app.evaluate(({ BrowserWindow }, wanted) => {
        const [window] = BrowserWindow.getAllWindows();
        return wanted ? window?.maximize() : window?.unmaximize();
    }, on);
    await vi.waitFor(async () => expect((await invisibleBorder())[1] === 0).toBe(on), { timeout: 5_000 });
}

/** Opens review mode on the `hi` session, checks what AT-SPI2 reports for it, then closes it again. */
async function checkReviewMode(launched: TestHostApp, focused: () => Promise<FocusedReport>): Promise<void> {
    const { window } = launched;
    await window.keyboard.press(shortcutKeys('review.toggle'));
    const review = window.getByRole('textbox', { name: /^Review / });
    await expect.poll(() => review.evaluate((field) => field === document.activeElement)).toBe(true);
    await expect.poll(async () => (await focused()).name).toMatch(/^Review /);
    const report = await focused();
    expect(report.readOnly).toBe(true);
    expect(report.text?.value.split('\n')[0]).toBe('hi');
    const caret = await caretAfter(launched, () => window.keyboard.press('Control+Home'));
    expect([caret.focused, caret.caret], JSON.stringify(caret)).toEqual([true, 0]);
    const field = await boxOf(review);
    expect(caret.caretBounds?.height ?? 0).toBeGreaterThan(0);
    expect(Math.abs((caret.caretBounds?.y ?? 0) - field.y)).toBeLessThan(20);
    const first = await under(launched, { x: field.x + 2, y: field.y + 2, width: 6, height: 14 });
    expect(first.line?.trim(), JSON.stringify(first)).toBe('hi');
    await window.keyboard.press('Escape');
}
