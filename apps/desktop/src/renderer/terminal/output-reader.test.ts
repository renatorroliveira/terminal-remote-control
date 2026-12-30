import { Terminal } from '@xterm/xterm';
import { afterEach, describe, expect, it } from 'vitest';
import { OutputReader, type ReadOptions } from './output-reader';

const terminals: Terminal[] = [];
const readers: OutputReader[] = [];
const OUTPUT: ReadOptions = { limit: 100, editing: false };
const EDITING: ReadOptions = { limit: 100, editing: true };

afterEach(() => {
    for (const reader of readers.splice(0)) {
        reader.dispose();
    }
    for (const terminal of terminals.splice(0)) {
        terminal.dispose();
    }
});

function setUp(options: { readonly cols?: number; readonly scrollback?: number } = {}) {
    const terminal = new Terminal({
        cols: options.cols ?? 40,
        rows: 6,
        scrollback: options.scrollback ?? 1_000,
        allowProposedApi: true,
    });
    const reader = new OutputReader(terminal);
    terminals.push(terminal);
    readers.push(reader);
    const write = (text: string): Promise<void> => new Promise((resolve) => terminal.write(text, resolve));
    return { terminal, reader, write };
}

describe('OutputReader: new output as logical lines (A11Y-02.2)', () => {
    it('reads the lines printed since the last read, without blank ones', async () => {
        const { reader, write } = setUp();
        await write('$ ');
        reader.skip();
        await write('make\r\nok\r\n\r\ndone\r\n$ ');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'make', lines: ['ok', 'done', '$'], count: 4 });
        expect(reader.read(OUTPUT)).toEqual({ continued: '', lines: [], count: 0 });
    });

    it('joins soft-wrapped rows into one line', async () => {
        const { reader, write } = setUp({ cols: 10 });
        reader.skip();
        await write('abcde fghij klmno\r\n');
        expect(reader.read(OUTPUT).continued).toBe('abcde fghij klmno');
    });

    it('collapses carriage-return overwrites and cursor moves to the final text of the line', async () => {
        const { reader, write } = setUp();
        reader.skip();
        await write('\r\nProgress 10%\rProgress 50%\rProgress 100%\u001b[3D\u001b[3C\r\n');
        expect(reader.read(OUTPUT).lines).toEqual(['Progress 100%']);
    });

    it('reads nothing when the line only shrank, as Backspace makes it', async () => {
        const { reader, write } = setUp();
        await write('$ ls');
        reader.skip();
        await write('\b \b');
        expect(reader.read(OUTPUT)).toEqual({ continued: '', lines: [], count: 0 });
    });

    it('reads a rewritten line whole, or from the first change while the user edits it', async () => {
        const { reader, write } = setUp();
        await write('$ ls -la');
        reader.skip();
        await write('\r$ cat notes');
        expect(reader.read(OUTPUT).continued).toBe('$ cat notes');
        await write('\r\u001b[K$ cat todo');
        expect(reader.read(EDITING).continued).toBe('todo');
    });

    it('stops collecting text at the limit and still counts every line', async () => {
        const { reader, write } = setUp();
        reader.skip();
        await write(`${Array.from({ length: 30 }, (_, index) => `line ${index}`).join('\r\n')}\r\n`);
        const delta = reader.read({ limit: 3, editing: false });
        expect(delta.continued).toBe('line 0');
        expect(delta.lines).toEqual(['line 1', 'line 2']);
        expect(delta.count).toBe(30);
    });

    it('starts again at the cursor after the screen and scrollback are cleared', async () => {
        const { reader, write } = setUp();
        await write('one\r\ntwo\r\nthree\r\n$ ');
        reader.skip();
        await write('\u001b[H\u001b[2J\u001b[3J$ ');
        expect(reader.read(OUTPUT).lines).toEqual(['$']);
    });

    const CLEAR = '\u001b[H\u001b[2J\u001b[3J';

    it.each([
        { how: 'as xterm’s clear does', clear: CLEAR },
        { how: 'from the top down, as the clear of simpler terminals does', clear: '\u001b[H\u001b[J' },
        { how: 'with a reset', clear: '\u001bc' },
    ])('reads what a command prints right after the screen is cleared, $how', async ({ clear }) => {
        const { reader, write } = setUp();
        await write('one\r\ntwo\r\nthree\r\n$ ');
        reader.skip();
        await write(`clear; ls\r\n${clear}a.txt\r\nb.txt\r\n$ `);
        expect(reader.read(OUTPUT)).toEqual({ continued: '', lines: ['a.txt', 'b.txt', '$'], count: 3 });
        await write('ls\r\nc.txt\r\n');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'ls', lines: ['c.txt'], count: 2 });
    });

    it('reads output that scrolls the cleared screen from its first line', async () => {
        const { reader, write } = setUp();
        await write('one\r\ntwo\r\n$ ');
        reader.skip();
        const rows = Array.from({ length: 10 }, (_, index) => `row ${index}`);
        await write(`${CLEAR}${rows.join('\r\n')}\r\n$ `);
        expect(reader.read(OUTPUT).lines).toEqual([...rows, '$']);
    });

    it('reads only what follows the last of two clearings, and nothing of a skipped one', async () => {
        const { reader, write } = setUp();
        await write('$ ');
        reader.skip();
        await write(`${CLEAR}old\r\nolder\r\n${CLEAR}new\r\n$ `);
        expect(reader.read(OUTPUT).lines).toEqual(['new', '$']);
        await write(`${CLEAR}unread\r\n$ `);
        expect(reader.skip()).toBe('');
        await write('ls\r\n');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'ls', lines: [], count: 1 });
    });

    it('takes no prompt a shell draws again on the top row for a cleared screen', async () => {
        const { reader, write } = setUp();
        await write('one\r\n$ clear\r\n');
        reader.skip();
        await write(`${CLEAR}~/src $ `);
        reader.read(OUTPUT);
        await write('g');
        reader.read(EDITING);
        await write('\r\u001b[J~/src $ git');
        expect(reader.read(EDITING)).toEqual({ continued: 'it', lines: [], count: 1 });
    });

    it.each([
        { how: 'after a cleared screen', before: '\u001b[H\u001b[2J\u001b[3J' },
        { how: 'on the same screen', before: '' },
    ])('never reads what was skipped before a full-screen program once that ends, $how', async ({ before }) => {
        const { reader, write } = setUp();
        await write('$ ');
        reader.skip();
        await write(`${before}secret one\r\nsecret two\r\n$ vim\r\n\u001b[?1049h\u001b[Htext`);
        expect(reader.skip()).toBe('');
        await write('\u001b[?1049lsaved\r\n$ ');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'saved', lines: ['$'], count: 2 });
    });

    it('takes no prompt of two lines a shell draws again at the top for a cleared screen', async () => {
        const { reader, write } = setUp();
        await write('one\r\n$ clear\r\n');
        reader.skip();
        await write(`${CLEAR}~/src\r\n$ g`);
        reader.read(OUTPUT);
        await write('\r\u001b[A\u001b[J~/src\r\n$ gi');
        expect(reader.read(EDITING).lines).toEqual(['$ gi']);
    });

    it('keeps its place when a resize wraps the lines a full-screen program covers', async () => {
        const { terminal, reader, write } = setUp({ cols: 40 });
        await write('secret one two three four five six\r\nlast old line\r\n$ vim\r\n\u001b[?1049h\u001b[Htext');
        reader.skip();
        terminal.resize(20, 6);
        await write('\u001b[?1049lsaved\r\n$ ');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'saved', lines: ['$'], count: 2 });
    });

    it('keeps its place in a full scrollback that a full-screen program covered', async () => {
        const { reader, write } = setUp({ scrollback: 3 });
        await write(Array.from({ length: 30 }, (_, index) => `row ${index}`).join('\r\n'));
        await write('\r\n$ vim\r\n\u001b[?1049h\u001b[Htext');
        reader.skip();
        await write('\u001b[?1049lone\r\ntwo\r\n$ ');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'one', lines: ['two', '$'], count: 3 });
    });

    it('takes no clearing in a full-screen program for one of the shell’s screen', async () => {
        const { reader, write } = setUp();
        await write('one\r\n$ ');
        reader.skip();
        await write('\u001b[?1049h\u001b[H\u001b[2Jtext\r\n\u001b[?1049lvim done\r\n');
        expect(reader.read(OUTPUT)).toEqual({ continued: 'vim done', lines: [], count: 1 });
    });

    it('starts again at the cursor when its mark scrolled out of the scrollback', async () => {
        const { reader, write } = setUp({ scrollback: 2 });
        reader.skip();
        await write(`${Array.from({ length: 20 }, (_, index) => `row ${index}`).join('\r\n')}`);
        expect(reader.read(OUTPUT).lines).toEqual(['row 19']);
    });
});

describe('OutputReader: the line at the cursor of a full-screen program (A11Y-02.5)', () => {
    it('reads the cursor line when the program starts and when the cursor moves to another line', async () => {
        const { reader, write } = setUp();
        reader.skip();
        await write('\u001b[?1049h\u001b[Hline one\r\nline two');
        expect(reader.read(OUTPUT).lines).toEqual(['line two']);
        await write('\u001b[A\u001b[3D');
        expect(reader.read(OUTPUT).lines).toEqual(['line one']);
    });

    it('reads nothing for a repaint that leaves the cursor line as it was', async () => {
        const { reader, write } = setUp();
        reader.skip();
        await write('\u001b[?1049h\u001b[Hline one\r\nline two');
        reader.read(OUTPUT);
        await write('\u001b[H\u001b[2Jline one\r\nline two');
        expect(reader.read(OUTPUT)).toEqual({ continued: '', lines: [], count: 0 });
    });

    it('reads what changed on the cursor line', async () => {
        const { reader, write } = setUp();
        reader.skip();
        await write('\u001b[?1049h\u001b[Hhello');
        reader.read(OUTPUT);
        await write(' world');
        expect(reader.read(EDITING).continued).toBe('world');
    });

    it('reads nothing while the program hides the cursor', async () => {
        const { reader, write } = setUp();
        reader.skip();
        await write('\u001b[?1049h\u001b[?25l\u001b[HCPU 12%');
        expect(reader.read(OUTPUT).count).toBe(0);
        await write('\u001b[?25h');
        expect(reader.read(OUTPUT).lines).toEqual(['CPU 12%']);
    });

    it('goes back to the shell lines after the program exits, without repeating them', async () => {
        const { reader, write } = setUp();
        await write('$ vim\r\n');
        reader.skip();
        await write('\u001b[?1049h\u001b[Htext');
        reader.read(OUTPUT);
        await write('\u001b[?1049l$ ');
        expect(reader.read(OUTPUT)).toEqual({ continued: '$', lines: [], count: 1 });
    });
});
