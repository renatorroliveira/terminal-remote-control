import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { launchLocal, localMissing, removeLocalDaemon, scratchLocal } from '../../e2e/support/local-host';
import {
    launchWithTestHosts,
    newSessionOn,
    openTerminal,
    removeInstall,
    scratchInstallRoot,
    testHostsMissing,
} from '../../e2e/support/test-host';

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
    const { window, terminal } = launched;
    await terminal.focus();
    await waitForPrompt(terminal);
    await window.keyboard.type('clear; echo hi');
    await window.keyboard.press('Enter');
    await terminal.locator('[data-row="0"]', { hasText: /^hi$/ }).waitFor({ timeout: 15_000 });
    await terminal.locator('[data-row="1"]', { hasText: PROMPT_END }).waitFor({ timeout: 15_000 });
    return launched;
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
