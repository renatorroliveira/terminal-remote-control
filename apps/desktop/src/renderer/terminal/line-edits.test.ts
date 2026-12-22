import { afterEach, describe, expect, it } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import { THEMES } from '../ui/themes';
import { TerminalView } from './terminal-view';

/** What the browser itself types, composes and selects, as the terminal sends it (A11Y-09.4, A11Y-09.6, P-140). */
interface Typing {
    readonly view: TerminalView;
    readonly sent: string[];
    readonly refused: () => number;
}

interface DevTools {
    send(method: string, params: object): Promise<unknown>;
}

const DEL = '\u007f';
const views: TerminalView[] = [];

afterEach(() => {
    for (const view of views.splice(0)) {
        view.dispose();
    }
    document.body.replaceChildren();
});

async function terminalShowing(output: string, cursorRowInline: boolean): Promise<Typing> {
    const host = document.createElement('div');
    host.style.width = '800px';
    host.style.height = '400px';
    document.body.append(host);
    const sent: string[] = [];
    let refused = 0;
    const view = new TerminalView({
        onNotice: ({ kind }) => {
            refused += kind === 'input-refused' ? 1 : 0;
        },
        palette: THEMES.midnight.terminal,
        isMac: false,
        cursorRowInline,
        assistiveTechnology: () => false,
        onInput: (text) => {
            sent.push(text);
            return true;
        },
        onCredit: () => undefined,
        onResize: () => undefined,
    });
    views.push(view);
    view.mount(host);
    view.surface.focus();
    await view.ready;
    await view.write(new TextEncoder().encode(output));
    await frames();
    return { view, sent, refused: () => refused };
}

/** Selects columns `start` to `end` of a row as assistive technology does, which the terminal then follows. */
async function select(view: TerminalView, row: number, start: number, end: number): Promise<void> {
    const text = view.surface.querySelector(`[data-row="${row}"]`)?.firstChild as Text;
    getSelection()?.setBaseAndExtent(text, start, text, end);
    await frames();
    expect(view.terminal.hasSelection()).toBe(true);
}

/** Has an input method turn text of a row it did not select into `text`, as Windows' text services do. */
function reconvert(view: TerminalView, row: number, [start, end]: readonly [number, number], text: string): void {
    view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    const node = view.surface.querySelector(`[data-row="${row}"]`)?.firstChild as Text;
    node.replaceData(start, end - start, text);
    view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
}

function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

/** The middle of a cell of the first row, from the surface's corner. */
function cell(view: TerminalView, column: number): { readonly x: number; readonly y: number } {
    const range = document.createRange();
    const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
    range.setStart(text, column);
    range.setEnd(text, column + 1);
    const [at, surface] = [range.getBoundingClientRect(), view.surface.getBoundingClientRect()];
    return { x: at.left - surface.left + at.width / 2, y: at.top - surface.top + at.height / 2 };
}

function devTools(): DevTools {
    return cdp() as unknown as DevTools;
}

/** Shows `text` as what an input method is composing. */
function compose(text: string): Promise<unknown> {
    const { length } = text;
    return devTools().send('Input.imeSetComposition', { text, selectionStart: length, selectionEnd: length });
}

/** Commits `text`, as an input method does with what it composed and dictation with what it heard. */
function commit(text: string): Promise<unknown> {
    return devTools().send('Input.insertText', { text });
}

/** Where the cursor may stand as text is composed, each with the output that puts it there. */
const CURSORS: readonly (readonly [where: string, output: string])[] = [
    ['after a prompt', '$ '],
    ['on an empty row, as in cat or read', 'x\r\n'],
    ['on an empty screen', ''],
    ['in the middle of a line', '$ abcdef\u001b[1;5H'],
    ['at the start of a line', 'abcdef\u001b[H'],
    ['at the start of a wrapped row', 'w'.repeat(400)],
    ['on an empty line of a full-screen program', 'a\r\nb\u001b[?1049h\u001b[3;1H'],
    ['after a wide character', '$ 日本'],
    ['at the start of a row with one above, as in vim', 'abc\r\ndef\r'],
    ['at the start of a line’s second row', `${'w'.repeat(200)}\u001b[2;1H`],
    ['on a row of spaces', 'x\r\n\u001b[2;4H'],
    ['on an empty row between others', 'a\r\n\r\nb\u001b[2;1H'],
    ['on the last row of the screen, empty', '\n'.repeat(60)],
];

describe.each([
    ['a block', false],
    ['its own text', true],
])('typing in the surface with the cursor row as %s', (_, inline) => {
    it.each([
        { what: 'a double-clicked word', output: '$ rm -rf build/tmp', column: 16, clicks: 2, selected: 'tmp' },
        {
            what: 'a triple-clicked line',
            output: 'user@host:~$ git status',
            column: 5,
            clicks: 3,
            selected: 'user@host:~$ git status',
        },
        {
            what: 'a word clicked where the cursor stands, as in vim',
            output: '\u001b[?1049h\u001b[Hhello world\u001b[H',
            column: 1,
            clicks: 2,
            selected: 'hello',
        },
    ])('leaves $what alone, as every terminal does', async ({ output, column, clicks, selected }) => {
        const { view, sent } = await terminalShowing(output, inline);
        const position = cell(view, column);
        await (clicks === 2
            ? userEvent.dblClick(view.surface, { position })
            : userEvent.tripleClick(view.surface, { position }));
        await frames();
        expect(view.terminal.getSelection()).toBe(selected);
        await userEvent.keyboard('x');
        expect(sent).toEqual(['x']);
    });

    it('leaves alone what Find or a command selected, whether typed over, composed over or dictated over', async () => {
        const { view, sent } = await terminalShowing('$ git commit', inline);
        view.terminal.select(6, 0, 6);
        await frames();
        await userEvent.keyboard(' ');
        view.terminal.select(6, 0, 6);
        await frames();
        await commit('dictated');
        view.terminal.select(6, 0, 6);
        await frames();
        await compose('に');
        await commit('日');
        expect(sent).toEqual([' ', 'dictated', '日']);
    });

    it('sends the matching deletes for a composition that erases a word at the cursor, as in “delete that”', async () => {
        const { view, sent } = await terminalShowing('$ say helo', inline);
        await devTools().send('Input.imeSetComposition', {
            text: 'helo',
            selectionStart: 4,
            selectionEnd: 4,
            replacementStart: 6,
            replacementEnd: 10,
        });
        await compose('');
        await frames();
        expect(sent).toEqual([DEL.repeat(4)]);
        expect(view.surface.textContent).toContain('$ say helo');
    });

    it.each(['ni', ''])(
        'sends only what was committed, “%s”, whatever else Chromium leaves in the row',
        async (text) => {
            const { view, sent, refused } = await terminalShowing('$ ls | w\u001b[1;5H', inline);
            view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
            const row = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
            row.insertData(4, `n${text}`);
            view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
            expect({ sent, refused: refused() }).toEqual({ sent: text === '' ? [] : [text], refused: 0 });
        },
    );

    it('deletes no more than the word an input method erases at the start of a row', async () => {
        const { view, sent } = await terminalShowing('abc\r\nhelo x', inline);
        view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
        // Chromium joins the row to the one above once it deletes at the row's start.
        const [above, row] = view.surface.childNodes;
        above?.appendChild(document.createElement('span')).append(' x');
        row?.remove();
        view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));
        await frames();
        expect(sent).toEqual([`${DEL.repeat(6)} x`]);
        expect(view.surface.textContent).toBe('abchelo x');
    });

    it('replaces the whole of the only line when assistive technology selected it', async () => {
        const { view, sent } = await terminalShowing('git comit', inline);
        await select(view, 0, 0, 9);
        await commit('git commit');
        expect(sent).toEqual([`${DEL.repeat(9)}git commit`]);
    });

    it.each([
        ['with output above', 'output\r\n$ git commit'],
        ['on a cleared screen', '$ git commit'],
    ])('leaves alone what Select All selected %s, which corrects no word', async (_where, output) => {
        const { view, sent, refused } = await terminalShowing(output, inline);
        const selectAll = async (): Promise<void> => {
            document.execCommand('selectAll');
            await frames();
            expect(view.terminal.getSelection()).toContain('$ git commit');
        };
        await selectAll();
        await commit('dictated');
        await selectAll();
        await compose('に');
        await commit('日');
        expect({ sent, refused: refused() }).toEqual({ sent: ['dictated', '日'], refused: 0 });
    });

    it.each([
        ['at the end of a line', '$ say helo', 6],
        ['alone on the screen', 'helo', 0],
    ])('replaces what an input method selected %s, once the terminal follows it too', async (_where, output, start) => {
        const { view, sent } = await terminalShowing(output, inline);
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, start + 4, text, start);
        await frames();
        expect(view.terminal.getSelection()).toBe('helo');
        await commit('hello');
        expect(sent).toEqual([`${DEL.repeat(4)}hello`]);
    });

    it('types over that too when the user presses a key', async () => {
        const { view, sent } = await terminalShowing('$ say helo', inline);
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 6, text, 10);
        await frames();
        await userEvent.keyboard('x');
        expect(sent).toEqual(['x']);
    });

    it.each(CURSORS)('sends composed text once %s, and leaves none of it on the surface', async (_where, output) => {
        const { view, sent } = await terminalShowing(output, inline);
        const shown = view.surface.textContent;
        await compose('ni');
        await frames();
        await commit('にほ');
        await frames();
        await compose('´');
        await commit('é');
        await frames();
        expect(sent).toEqual(['にほ', 'é']);
        expect(view.surface.textContent).toBe(shown);
        expect([...view.surface.childNodes].every((node) => node instanceof HTMLElement && 'row' in node.dataset)).toBe(
            true,
        );
    });

    it.each(CURSORS)('sends nothing of a composition given up %s, then what is typed next', async (_where, output) => {
        const { view, sent, refused } = await terminalShowing(output, inline);
        const shown = view.surface.textContent;
        for (const composed of ['ni', 'に']) {
            await compose(composed);
            await frames();
            await compose('');
            await frames();
            expect(view.surface.textContent).toBe(shown);
        }
        await commit('é');
        expect({ sent, refused: refused() }).toEqual({ sent: ['é'], refused: 0 });
    });

    it('sends nothing of a composition given up while the view is scrolled up', async () => {
        const { view, sent, refused } = await terminalShowing('line\r\n'.repeat(100), inline);
        view.terminal.scrollLines(-50);
        await frames();
        await compose('ni');
        await compose('');
        await frames();
        expect({ sent, refused: refused() }).toEqual({ sent: [], refused: 0 });
    });

    it('sends composed text once, and shows it, while the view is scrolled up (A11Y-09.4)', async () => {
        const { view, sent } = await terminalShowing(`${'line\r\n'.repeat(100)}$ git commit -m "`, inline);
        view.terminal.scrollLines(-1);
        await frames();
        await compose('に');
        expect(view.surface.textContent).toContain('$ git commit -m "に');
        await commit('日本');
        view.terminal.scrollLines(-50);
        await frames();
        await compose('´');
        await commit('é');
        expect(sent).toEqual(['日本', 'é']);
    });

    it.each([
        ['moved along the line', '\u001b[1;9H', '$ abcdef'],
        ['moved to its start', '\r', '$ abcdef'],
        ['followed a new, shorter line', '\r\u001b[K$ ab', '$ ab'],
        ['went to a new row', '\r\n$ ', '$ '],
    ])('sends composed text once where the cursor %s and no frame has shown it yet', async (_what, output, line) => {
        const { view, sent } = await terminalShowing('$ abcdef\u001b[1;5H', inline);
        await new Promise<void>((parsed) => {
            view.terminal.write(output, () => {
                view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
                const caret = getSelection();
                const text = caret?.anchorNode as Text;
                expect(text.data.trimEnd()).toBe(line.trimEnd());
                text.insertData(caret?.anchorOffset ?? 0, '日');
                view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日' }));
                parsed();
            });
        });
        expect(sent).toEqual(['日']);
    });

    it.each([
        ['earlier on the line', '$ say helo world', 0, 6],
        ['in the output above', 'helo there\r\n$ ', 0, 0],
    ])('refuses to correct a word %s, whichever way it is put in (A11Y-09.6)', async (_where, output, row, start) => {
        const { view, sent, refused } = await terminalShowing(output, inline);
        await select(view, row, start, start + 4);
        await commit('hello');
        expect(refused()).toBe(1);
        expect(view.terminal.getSelection()).toBe('helo');
        await select(view, row, start, start + 4);
        await compose('hel');
        await commit('hello');
        await frames();
        expect(refused()).toBe(2);
        expect(sent).toEqual([]);
    });

    it('refuses a word an input method replaced in the output above without selecting it (A11Y-09.6)', async () => {
        const { view, sent, refused } = await terminalShowing('helo there\r\n$ ', inline);
        reconvert(view, 0, [0, 4], 'hello');
        expect(refused()).toBe(1);
        await frames();
        reconvert(view, 0, [0, 4], 'helo');
        expect(refused()).toBe(1);
        expect(sent).toEqual([]);
    });

    it('refuses a word an input method chose in rows that only then showed the cursor’s line', async () => {
        const { view, sent, refused } = await terminalShowing('$ say helo', inline);
        await new Promise<void>((parsed) => {
            view.terminal.write('\r\u001b[K$ rm -rf build', () => {
                reconvert(view, 0, [6, 10], 'hello');
                parsed();
            });
        });
        expect({ sent, refused: refused() }).toEqual({ sent: [], refused: 1 });
    });

    it('sends nothing for a composition the user gave up', async () => {
        const { view, sent, refused } = await terminalShowing('$ say helo world', inline);
        await select(view, 0, 6, 10);
        await compose('hel');
        await compose('');
        await frames();
        expect({ sent, refused: refused() }).toEqual({ sent: [], refused: 0 });
    });

    it('refuses an edit of text that has changed since it was shown, rather than guess (A11Y-09.6)', async () => {
        const { view, sent } = await terminalShowing('$ say helo', inline);
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        await new Promise<void>((parsed) => {
            view.terminal.write('\r\u001b[K$ rm -rf build', () => {
                getSelection()?.setBaseAndExtent(text, 6, text, 10);
                const data = { bubbles: true, cancelable: true, inputType: 'insertText', data: 'hello' };
                view.surface.dispatchEvent(new InputEvent('beforeinput', data));
                parsed();
            });
        });
        expect(sent).toEqual([]);
    });

    it('sends nothing for a composition that leaves the word it was over as it was', async () => {
        const { view, sent } = await terminalShowing('$ say hello', inline);
        view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
        view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'hello' }));
        expect(sent).toEqual([]);
    });

    it('takes a word the context menu selected, as macOS does, for the user’s', async () => {
        const { view, sent } = await terminalShowing('$ git commit', inline);
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 6, text, 12);
        view.surface.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2 }));
        await frames();
        await commit('dictated');
        expect(sent).toEqual(['dictated']);
    });

    it('sends every syllable when the next starts as the last is committed, as in Korean', async () => {
        const { view, sent } = await terminalShowing('$ ', inline);
        await compose('가');
        await Promise.all([commit('가'), compose('나')]);
        expect(view.surface.textContent).toContain('$ ');
        await frames();
        await Promise.all([commit('나'), compose('다')]);
        await commit('다');
        expect(sent).toEqual(['가', '나', '다']);
    });

    it('sends an edit for a composition over text that was there, though nothing was selected', async () => {
        const { view, sent } = await terminalShowing('$ say helo', inline);
        // Windows' text services do this to correct a word: no selection, and an empty compositionstart.
        view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        text.replaceData(6, 4, 'hello');
        view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'hello' }));
        expect(sent).toEqual([`${DEL}lo`]);
    });
});
