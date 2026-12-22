import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
    launchWithTestHosts,
    openTerminal,
    removeInstall,
    scratchInstallRoot,
    type TestHostApp,
    testHostsMissing,
} from '../e2e/support/test-host';

const run = promisify(execFile);
const SHELL = ['--session', '--dest', 'org.gnome.Shell', '--object-path', '/org/gnome/Shell'];

/** Evaluates JavaScript in GNOME Shell, which the tests' own headless session allows. */
async function inShell<Result>(code: string): Promise<Result> {
    const { stdout } = await run('gdbus', [
        'call',
        ...SHELL,
        '--method',
        'org.gnome.Shell.Eval',
        `(() => { ${code} })()`,
    ]);
    const answer = /^\((true|false), '(.*)'\)\s*$/s.exec(stdout);
    if (answer?.[1] !== 'true') {
        throw new Error(`GNOME Shell refused: ${stdout}`);
    }
    return JSON.parse(answer[2] ?? 'null') as Result;
}

/** Gives the session a keyboard and the app's window its focus; GNOME starts in its overview, which would keep it. */
async function focusWindow(): Promise<void> {
    await inShell(`const { Clutter } = imports.gi;
        const seat = global.stage.context.get_backend().get_default_seat();
        global.trcKeyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            global.trcKeyboard.notify_keyval(0, 0xffe1, state);
        Main.overview.hide();
        global.get_window_actors().at(-1).meta_window.activate(global.get_current_time());
        return true;`);
}

/** Where the Magnifier last put the caret, relative to the top-left corner of the window's visible frame. */
function magnifierCaret(): Promise<readonly [number, number]> {
    return inShell(`const zoom = Main.magnifier.getZoomRegions()[0];
        const frame = global.display.focus_window.get_frame_rect();
        return [zoom._xCaret - frame.x, zoom._yCaret - frame.y];`);
}

/** The page's position of the terminal cell the cursor is on. */
function cursorCell({
    window,
}: TestHostApp): Promise<{ readonly x: number; readonly y: number; readonly height: number }> {
    return window.evaluate(() => {
        const surface = document.querySelector<HTMLElement>('[role="textbox"][aria-multiline="true"]');
        const screen = document.querySelector('.xterm-screen')?.getBoundingClientRect();
        const caret = getSelection();
        const row = caret?.anchorNode?.parentElement;
        const width = (screen?.width ?? 0) / Number(surface?.dataset['columns']);
        const box = row?.getBoundingClientRect();
        return { x: (box?.x ?? 0) + (caret?.anchorOffset ?? 0) * width, y: box?.y ?? 0, height: box?.height ?? 0 };
    });
}

const skip = process.env['TRC_TEST_GNOME'] === '1' ? testHostsMissing() : 'needs GNOME (pnpm test:ax:gnome)';

describe.skipIf(skip !== undefined)('GNOME Magnifier on Wayland (A11Y-06.3, A11Y-13.3, S10)', () => {
    let launched: TestHostApp;
    const root = scratchInstallRoot();

    beforeAll(async () => {
        for (const key of ['caret-tracking', 'focus-tracking']) {
            await run('gsettings', ['set', 'org.gnome.desktop.a11y.magnifier', key, 'centered']);
        }
        await run('gsettings', ['set', 'org.gnome.desktop.a11y.applications', 'screen-magnifier-enabled', 'true']);
        launched = await launchWithTestHosts(root, { foreground: true });
        const terminal = await openTerminal(launched.window, 'trc-ubuntu');
        await focusWindow();
        await terminal.focus();
    }, 120_000);

    afterAll(async () => {
        await launched?.app.close();
        removeInstall('trc-ubuntu', root);
    });

    it('follows the terminal’s caret as the user types, moves it and fills the screen', async () => {
        const { keyboard } = launched.window;
        const steps = [
            () => keyboard.type('echo magnified'),
            () => keyboard.press('ArrowLeft'),
            () => keyboard.press('Home'),
            async () => {
                await keyboard.press('Control+U');
                await keyboard.type('seq 1 100');
                await keyboard.press('Enter');
            },
            () => keyboard.type('x'),
        ];
        for (const step of steps) {
            await step();
            await expect
                .poll(
                    async () => {
                        const [caret, cell] = await Promise.all([magnifierCaret(), cursorCell(launched)]);
                        return Math.hypot(caret[0] - cell.x, caret[1] - cell.y) < cell.height / 2;
                    },
                    { timeout: 10_000 },
                )
                .toBe(true);
        }
    });
});
