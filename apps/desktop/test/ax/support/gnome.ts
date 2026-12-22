import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SHELL = ['--session', '--dest', 'org.gnome.Shell', '--object-path', '/org/gnome/Shell'];

/** Whether the tests run in the headless GNOME session of `tools/test-hosts/desktop/gnome.ts`. */
export const ON_GNOME = process.env['TRC_TEST_GNOME'] === '1';

/** Evaluates JavaScript in GNOME Shell, which the tests' own headless session allows. */
export async function inShell<Result>(code: string): Promise<Result> {
    const call = ['call', ...SHELL, '--method', 'org.gnome.Shell.Eval', `(() => { ${code} })()`];
    const { stdout } = await run('gdbus', call);
    const answer = /^\((true|false), '(.*)'\)\s*$/s.exec(stdout);
    if (answer?.[1] !== 'true') {
        throw new Error(`GNOME Shell refused: ${stdout}`);
    }
    return JSON.parse(answer[2] ?? 'null') as Result;
}

/** Changes one of GNOME's settings in the tests' own session. */
export function setGnome(schema: string, key: string, value: string): Promise<unknown> {
    return run('gsettings', ['set', schema, key, value]);
}

/** Gives the session a keyboard and the app's window its focus; GNOME starts in its overview, which would keep it. */
export async function focusWindow(): Promise<void> {
    await inShell(`const { Clutter } = imports.gi;
        const seat = global.stage.context.get_backend().get_default_seat();
        global.trcKeyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            global.trcKeyboard.notify_keyval(0, 0xffe1, state);
        Main.overview.hide();
        global.get_window_actors().at(-1).meta_window.activate(global.get_current_time());
        return true;`);
}

/** How far the page starts from the corner of the window's surface, whose edge holds an invisible border. */
export function invisibleBorder(): Promise<readonly [number, number]> {
    return inShell(`const window = global.display.focus_window ?? global.get_window_actors().at(-1).meta_window;
        const [frame, buffer] = [window.get_frame_rect(), window.get_buffer_rect()];
        return [frame.x - buffer.x, frame.y - buffer.y];`);
}
