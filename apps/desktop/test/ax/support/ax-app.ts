import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect } from 'vitest';
import { launchLocal, localMissing, removeLocalDaemon, scratchLocal } from '../../e2e/support/local-host';
import {
    launchWithTestHosts,
    newSessionOn,
    openTerminal,
    removeInstall,
    scratchInstallRoot,
    testHostsMissing,
} from '../../e2e/support/test-host';
import { shortcutKeys } from '../../test-platform';

const run = promisify(execFile);

/** A rectangle of the page or the screen. */
export interface Rect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** The app in the foreground with its terminal focused. */
export interface AxApp {
    readonly app: ElectronApplication;
    readonly window: Page;
    readonly terminal: Locator;
    /** The host the session runs on: a test host, or This computer. */
    readonly host: string;
    /** Closes the app and removes the daemon it installed. */
    close(): Promise<void>;
}

/** The end of any test shell's prompt: bash's, zsh's or PowerShell's. */
export const PROMPT_END = /[$#%>] ?$/;

/**
 * Whether the suites use `trc-ubuntu`, as they do while the test hosts are up, or This computer's own shell, as on
 * GitHub's runners, which have no test hosts (P-135), and with `TRC_AX_HOST=local`.
 */
const ON_TEST_HOSTS = testHostsMissing() === undefined && process.env['TRC_AX_HOST'] !== 'local';

/** Why the accessibility suites cannot run here, or `undefined`. */
export function axHostMissing(): string | undefined {
    return ON_TEST_HOSTS || localMissing() === undefined ? undefined : `${testHostsMissing()}, or ${localMissing()}`;
}

/**
 * Why a suite of one OS's interface does not run, or `undefined`. With `TRC_AX_REQUIRED=1`, as in CI, a reason other
 * than the wrong OS is an error, so a suite that could not run never passes for one that did.
 */
export function skipReason(platform: NodeJS.Platform, missing: string | undefined): string | undefined {
    if (process.platform !== platform) {
        return `${platform} only`;
    }
    if (missing !== undefined && process.env['TRC_AX_REQUIRED'] === '1') {
        throw new Error(`The accessibility suite cannot run: ${missing}`);
    }
    return missing;
}

/** Turns the app's accessibility tree on, as an assistive technology would. */
export function supportAccessibility(electron: ElectronApplication): Promise<void> {
    return electron.evaluate(({ app }) => app.setAccessibilitySupportEnabled(true));
}

/** Whether `locator`'s element has focus in its page. */
export function hasFocus(locator: Locator): Promise<boolean> {
    return locator.evaluate((element) => element === document.activeElement);
}

/** Launches the app as a user would, on a session that printed `hi` on its first row and waits at its prompt. */
export async function launchSayingHi(prepare: (app: ElectronApplication) => Promise<void> = async () => undefined) {
    const launched = await (ON_TEST_HOSTS ? onTestHosts(prepare) : onThisComputer(prepare));
    await launched.terminal.focus();
    await waitForPrompt(launched.terminal);
    await sayHi(launched);
    return launched;
}

async function sayHi(launched: AxApp): Promise<void> {
    await runShowing(launched, 'clear; echo hi', ['hi']);
}

/** Runs a command that clears the screen, and waits until it shows these rows and the prompt below them. */
async function runShowing({ window, terminal }: AxApp, command: string, rows: readonly string[]): Promise<void> {
    await window.keyboard.type(command);
    await window.keyboard.press('Enter');
    for (const [row, text] of [...rows.entries(), [rows.length, PROMPT_END] as const]) {
        const shown = typeof text === 'string' ? new RegExp(`^${text}$`) : text;
        await terminal
            .locator(`[data-row="${row}"]`, { hasText: shown })
            .waitFor({ state: 'attached', timeout: 15_000 });
    }
}

/**
 * Selects with the pointer down to a blank row, down from one and up to one, as output has between its paragraphs, each
 * time clearing the selection with a click as short as a trackpad's tap; then selects everything, whose text must end at
 * the prompt, without a U+FFFC for each empty row below it (docs/known-issues/chromium). `selected` gives what
 * assistive technology is told is selected, and throws when it cannot tell: the rows' text each time, nothing after a
 * click (A11Y-04.1, A11Y-04.3).
 */
export async function checkBlankRowSelection(launched: AxApp, selected: () => Promise<string>): Promise<void> {
    const text = async (): Promise<string> => (await selected()).replaceAll(/\s/g, '');
    const powershell = process.platform === 'win32' && launched.host === 'This computer';
    const print = powershell ? "echo one two '' four" : String.raw`printf 'one\ntwo\n\nfour\n'`;
    try {
        await runShowing(launched, `clear; ${print}`, ['one', 'two', '', 'four']);
        for (const [from, to, expected] of [
            [{ row: 0, column: 0 }, { row: 2, column: 9 }, 'onetwo'],
            [{ row: 2, column: 9 }, { row: 3, column: 4 }, 'four'],
            [{ row: 3, column: 4 }, { row: 2, column: 9 }, 'four'],
        ] as const) {
            await dragBetween(launched, from, to);
            await expect.poll(text, { timeout: 5_000 }).toBe(expected);
            const aside = middle(await cellInPage(launched, 1, 20));
            await launched.window.mouse.click(aside.x, aside.y);
            await expect.poll(text, { timeout: 5_000 }).toBe('');
        }
        await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.selectAll());
        await expect.poll(text, { timeout: 5_000 }).toMatch(/^onetwofour.*[$#%>]$/);
    } finally {
        await sayHi(launched);
    }
}

/** Whether the system tells the app what its keys type, by which shortcuts find their letter (D-84). */
export function knowsKeyboardLayout({ window }: AxApp): Promise<boolean> {
    return window.evaluate(async () => {
        const { keyboard } = navigator as unknown as {
            readonly keyboard: { getLayoutMap(): Promise<ReadonlyMap<string, string>> };
        };
        const keys = await keyboard.getLayoutMap();
        return [...keys.values()].includes('a') && keys.has('KeyQ');
    });
}

/** How long a probe listens for announcements: past everything {@link checkAnnouncements} does. */
const LISTEN_MS = 7_000;

/**
 * Has the app say a command's output, then that output announcements are off and on again, and expects assistive
 * technology to be told each, in that order, through the OS's own interface: `listen` starts a probe that hears for that
 * many milliseconds what the app asks a screen reader to say (A11Y-02.1, A11Y-12.1, A11Y-13.1). The pauses are the
 * app's: it looks for assistive technology once a second, speaks at most every 500 ms, and drops output not yet spoken
 * when a key is pressed (A11Y-02.6).
 */
export async function checkAnnouncements(
    launched: AxApp,
    listen: (ms: number) => Promise<readonly { readonly text: string }[]>,
): Promise<void> {
    const { app, window, terminal } = launched;
    await expect
        .poll(() => app.evaluate((electron) => electron.app.isAccessibilitySupportEnabled()), { timeout: 5_000 })
        .toBe(true);
    await window.waitForTimeout(1_500);
    try {
        const heard = listen(LISTEN_MS);
        await window.waitForTimeout(1_000);
        await window.keyboard.type('echo trc""spoken');
        await window.keyboard.press('Enter');
        await terminal.locator('[data-row]', { hasText: /^trcspoken$/ }).waitFor({ state: 'attached' });
        for (let press = 0; press < 2; press += 1) {
            await window.waitForTimeout(1_000);
            await window.keyboard.press(shortcutKeys('announcements.toggleMute'));
        }
        const said = (await heard).map(({ text }) => text);
        const expected = [/trcspoken/, /^Output announcements off for /, /^Output announcements on for /];
        const order = expected.map((words) => said.findIndex((text) => words.test(text)));
        expect(order, JSON.stringify(said)).not.toContain(-1);
        expect(order, JSON.stringify(said)).toEqual(order.toSorted((one, other) => one - other));
    } finally {
        await sayHi(launched);
    }
}

interface Cell {
    readonly row: number;
    readonly column: number;
}

/** Drags the pointer from one cell to another. */
async function dragBetween(launched: AxApp, from: Cell, to: Cell): Promise<void> {
    const { mouse } = launched.window;
    const start = await cellInPage(launched, from.row, from.column);
    const end = await cellInPage(launched, to.row, to.column);
    await mouse.move(start.x + 1, middle(start).y);
    await mouse.down();
    await mouse.move(end.x + 1, middle(end).y, { steps: 8 });
    await mouse.up();
}

/** The text a probe reports as selected, if any; a probe that failed is no answer that nothing is. */
export function selectionIn({ error }: { readonly error?: string }, text: string | undefined): string {
    if (error !== undefined) {
        throw new Error(error);
    }
    return text ?? '';
}

/** Waits for the shell's prompt; a failure says what the terminal shows, which on CI nobody can look at. */
async function waitForPrompt(terminal: Locator): Promise<void> {
    try {
        await terminal.locator('[data-row]', { hasText: PROMPT_END }).first().waitFor({ timeout: 60_000 });
    } catch (error) {
        const shown = await terminal.evaluate((surface) => ({
            rows: [...surface.querySelectorAll('[data-row]')].map((row) => row.textContent).filter(Boolean),
            page: document.visibilityState,
            focused: document.hasFocus(),
            status: [...document.querySelectorAll('[role="treeitem"], [role="status"]')].map(
                (item) => item.textContent,
            ),
        }));
        throw new Error(`the terminal shows no prompt: ${JSON.stringify(shown)}`, { cause: error });
    }
}

async function onTestHosts(prepare: (app: ElectronApplication) => Promise<void>): Promise<AxApp> {
    const host = 'trc-ubuntu';
    const root = scratchInstallRoot();
    const { app, window } = await launchWithTestHosts(root, { foreground: true });
    await prepare(app);
    const terminal = await openTerminal(window, host);
    const close = async (): Promise<void> => {
        await app.close();
        removeInstall(host, root);
    };
    return { app, window, terminal, host, close };
}

async function onThisComputer(prepare: (app: ElectronApplication) => Promise<void>): Promise<AxApp> {
    const host = 'This computer';
    const local = scratchLocal();
    const { app, window } = await launchLocal(local, { foreground: true });
    await prepare(app);
    await newSessionOn(window, host);
    const terminal = window.getByRole('textbox', { name: /, This computer$/ });
    await terminal.waitFor({ timeout: 30_000 });
    return { app, window, terminal, host, close: () => removeLocalDaemon(local.trcHome) };
}

/** Runs a probe, whose report says what went wrong when it fails, and returns the report. */
export async function runProbe<Report>(program: string, args: readonly string[]): Promise<Report> {
    const stdout = await run(program, [...args], { windowsHide: true }).then(
        (result) => result.stdout,
        (error: { readonly stdout: string }) => error.stdout,
    );
    return JSON.parse(stdout) as Report;
}

/** A terminal cell in the page's CSS pixels. */
export async function cellInPage({ window }: Pick<AxApp, 'window'>, row: number, column: number): Promise<Rect> {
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
    if (!(grid.width > 0 && grid.height > 0)) {
        throw new Error('no terminal cell to compare with');
    }
    return {
        x: grid.left + column * grid.width,
        y: grid.top + row * grid.height,
        width: grid.width,
        height: grid.height,
    };
}

/** How many characters the terminal's row `row` holds. */
export function rowLength({ window }: Pick<AxApp, 'window'>, row: number): Promise<number> {
    return window.evaluate(
        (wanted) => document.querySelector(`[role="textbox"] [data-row="${wanted}"]`)?.textContent?.length ?? 0,
        row,
    );
}

/** An element's place in the page. */
export async function boxOf(locator: Locator): Promise<Rect> {
    const box = await locator.boundingBox();
    if (box === null) {
        throw new Error('the element is not shown');
    }
    return box;
}

/** The middle of a rectangle. */
export function middle(rect: Rect): { readonly x: number; readonly y: number } {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}
