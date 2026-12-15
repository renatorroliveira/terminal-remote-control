import { Terminal } from '@xterm/xterm';
import { afterEach, describe, expect, it } from 'vitest';
import cls from '../../../../../crates/trc-vt/tests/corpus/conpty-cls.vt?raw';
import progress from '../../../../../crates/trc-vt/tests/corpus/conpty-progress.vt?raw';
import psreadline from '../../../../../crates/trc-vt/tests/corpus/conpty-psreadline.vt?raw';
import { OutputAnnouncer } from './output-announcer';
import { ManualClock } from './speech-test-clock';

/**
 * The samples `crates/trcd/tests/windows.rs` recorded from the redistributable ConPTY the app ships (ST-89, R8), and
 * the command it typed for the progress bar.
 */
const progressCommand =
    "1..20 | % { Write-Progress -Activity Copying -Status \"$_ of 20\" -PercentComplete ($_ * 5); Start-Sleep -Milliseconds 40 }; 'cop' + 'ied'\r";

const disposables: { dispose(): void }[] = [];

afterEach(() => {
    for (const disposable of disposables.splice(0)) {
        disposable.dispose();
    }
});

/** What ConPTY writes before each repaint: it hides the cursor. */
const HIDE_CURSOR = '\u001b[?25l';

/** The writes a recorded sample arrived as: one per repaint, each starting where ConPTY hides the cursor. */
function repaints(sample: string): readonly string[] {
    return sample
        .split(HIDE_CURSOR)
        .map((piece, index) => (index === 0 ? piece : HIDE_CURSOR + piece))
        .filter((piece) => piece !== '');
}

/**
 * One command the user gave: the keys typed, each sent on its own as the app sends them, one before each repaint
 * when `perKey`, all before the command's output otherwise, as when typed faster than the shell echoes.
 */
interface Command {
    readonly typed: string;
    readonly perKey?: boolean;
}

/** An 80×24 terminal whose output announcer speaks into `spoken` on a clock the test moves. */
function listening() {
    const terminal = new Terminal({ cols: 80, rows: 24, scrollback: 1_000, allowProposedApi: true });
    const clock = new ManualClock();
    const spoken: string[] = [];
    const announcer = new OutputAnnouncer(
        terminal,
        {
            enabled: () => true,
            speak: (text) => spoken.push(text),
            cancel: () => undefined,
            floodThreshold: () => 20,
            summary: (lines) => `${lines} lines of output`,
        },
        clock,
    );
    disposables.push(announcer, terminal);
    const write = (text: string): Promise<void> => new Promise((resolve) => terminal.write(text, resolve));
    return { clock, spoken, announcer, write };
}

/** Sends the announcer the next key still to type, if any. */
function pressNext(announcer: OutputAnnouncer, keys: string[]): void {
    const key = keys.shift();
    if (key !== undefined) {
        announcer.input(key);
    }
}

/**
 * Plays a recorded ConPTY session with the output announcer: the screen up to the first prompt as the restore that
 * is not spoken, then each command's output up to the next prompt, its repaints `gapMs` apart, with two seconds after
 * each, as a person types between commands.
 */
async function play(sample: string, prompt: string, gapMs: number, commands: readonly Command[]) {
    const { clock, spoken, announcer, write } = listening();
    let at = sample.indexOf(prompt) + prompt.length;
    await write(sample.slice(0, at));
    clock.advance(1_000);
    for (const [index, command] of commands.entries()) {
        const next = sample.indexOf(prompt, at);
        const end = index === commands.length - 1 || next < 0 ? sample.length : next + prompt.length;
        const keys = [...command.typed];
        const early = command.perKey === true ? [] : keys.splice(0);
        for (const key of early) {
            announcer.input(key);
        }
        for (const piece of repaints(sample.slice(at, end))) {
            pressNext(announcer, keys);
            await write(piece);
            clock.advance(gapMs);
        }
        clock.advance(2_000);
        at = end;
    }
    return spoken;
}

describe('ConPTY output read aloud (R8, A11Y-02)', () => {
    it('reads what cmd prints, summarizes a flood, and after cls reads only what follows (A11Y-02.2, A11Y-02.3)', async () => {
        const spoken = await play(cls, 'trc> ', 20, [
            { typed: 'for /l %i in (1,1,30) do @echo line %i\r' },
            { typed: 'cls\r' },
            { typed: 'echo after cls\r' },
        ]);
        expect(spoken).toEqual(['31 lines of output', 'trc>', 'after cls\ntrc>']);
    });

    it('reads a command’s output after a progress bar, and none of the bar’s repaints over the screen', async () => {
        // PSReadLine redraws the typed line once per key, as fast as the keys arrive, so the repaints are played 5 ms
        // apart, well inside both the 100 ms the announcer waits for output to settle and the 2 s an echo is awaited.
        expect(await play(progress, 'PS C:\\Windows> ', 5, [{ typed: progressCommand }])).toEqual([
            'copied\nPS C:\\Windows>',
        ]);
    });

    it('reads none of PSReadLine’s redraws of the typed line, only the output (A11Y-01.4, R9)', async () => {
        const typed = { typed: "Write-Outpt\u007fut ('edi' + 'ted')\r", perKey: true };
        expect(await play(psreadline, 'PS C:\\Windows> ', 30, [typed])).toEqual(['edited\nPS C:\\Windows>']);
    });
});
