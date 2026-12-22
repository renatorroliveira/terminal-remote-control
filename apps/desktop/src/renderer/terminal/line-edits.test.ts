import { afterEach, describe, expect, it } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';
import { THEMES } from '../ui/themes';
import { TerminalView } from './terminal-view';

/** What the browser itself types, composes and selects, as the terminal sends it (A11Y-09.4, A11Y-09.6, P-140). */
interface Typing {
    readonly view: TerminalView;
    readonly sent: string[];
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
    const view = new TerminalView({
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
    return { view, sent };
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

    it('replaces what assistive technology or an input method selected, once the terminal follows it too', async () => {
        const { view, sent } = await terminalShowing('$ say helo', inline);
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 10, text, 6);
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

    it.each([
        ['after a prompt', '$ '],
        ['on an empty row, as in cat or read', 'x\r\n'],
        ['on an empty screen', ''],
        ['in the middle of a line', '$ abcdef\u001b[1;5H'],
        ['at the start of a line', 'abcdef\u001b[H'],
        ['at the start of a wrapped row', 'w'.repeat(400)],
        ['on an empty line of a full-screen program', 'a\r\nb\u001b[?1049h\u001b[3;1H'],
        ['after a wide character', '$ 日本'],
    ])('sends composed text once %s', async (_where, output) => {
        const { sent } = await terminalShowing(output, inline);
        await compose('ni');
        await frames();
        await commit('にほ');
        await frames();
        await compose('´');
        await commit('é');
        expect(sent).toEqual(['にほ', 'é']);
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
