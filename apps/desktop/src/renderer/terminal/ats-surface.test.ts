import { Terminal } from '@xterm/xterm';
import { afterEach, describe, expect, it } from 'vitest';
import { AtsSurface } from './ats-surface';
import { UpdateScheduler } from './update-scheduler';

const CELL = { width: 8, height: 20 };
/** The line break xterm.js puts between selected rows: CRLF on Windows, as its clipboard expects. */
const EOL = navigator.platform.startsWith('Win') ? '\r\n' : '\n';
const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) {
        cleanup();
    }
    document.body.replaceChildren();
});

/** A focused surface over a terminal that shows `lines`; its updates run only when a test calls them. */
function shown(...lines: readonly string[]): Promise<Shown> {
    return shownWith(() => undefined, lines);
}

/** The same, telling `onSelected` of selections, as only Linux with its PRIMARY selection does. */
async function shownWith(onSelected: (() => void) | undefined, lines: readonly string[]): Promise<Shown> {
    const terminal = new Terminal({ cols: 40, rows: 8, allowProposedApi: true });
    const screen = document.createElement('div');
    document.body.append(screen);
    terminal.open(screen);
    await new Promise<void>((done) => terminal.write(lines.join('\r\n'), done));
    const element = document.createElement('div');
    element.contentEditable = 'true';
    element.style.cssText = 'position: absolute; top: 0; left: 0; width: 320px; height: 160px; white-space: pre';
    const style = document.createElement('style');
    style.textContent = '.ats-row { position: absolute; left: 0; right: 0 }';
    document.body.append(style, element);
    const surface = new AtsSurface(terminal, element, { cursorRowInline: false, onSelected });
    const scheduler = new UpdateScheduler(
        () => undefined,
        () => false,
    );
    cleanups.push(surface.listen(scheduler), () => terminal.dispose());
    surface.setCellSize(CELL);
    element.focus();
    surface.update();
    const row = (index: number): HTMLElement => element.children[index] as HTMLElement;
    return { terminal, surface, element, row };
}

interface Shown {
    readonly terminal: Terminal;
    readonly surface: AtsSurface;
    readonly element: HTMLElement;
    readonly row: (index: number) => HTMLElement;
}

/** Selects as a drag from one point of the surface to another does, up to the release of the button. */
function drag(element: HTMLElement, from: readonly [Node, number], to: readonly [Node, number]): void {
    element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    getSelection()?.setBaseAndExtent(from[0], from[1], to[0], to[1]);
    document.dispatchEvent(new Event('selectionchange'));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
}

/** An empty text node is in no accessibility tree: a selection with an end in one reaches assistive technology as none. */
function endsInEmptyText(): boolean {
    const selection = getSelection();
    return [selection?.anchorNode, selection?.focusNode].some((node) => node instanceof Text && node.data === '');
}

describe('AtsSurface: blank rows (A11Y-04.1, A11Y-04.3, A11Y-06.5)', () => {
    it('gives a blank row the height of a cell, so the pointer finds it and not the surface behind it', async () => {
        const { row } = await shown('one', '', 'three');
        expect(row(1).getBoundingClientRect().height).toBe(CELL.height);
        expect(document.elementFromPoint(100, 30)).toBe(row(1));
        const caret = document.caretPositionFromPoint(100, 30);
        expect(row(1).contains(caret?.offsetNode ?? null)).toBe(true);
    });

    it.each([
        { how: 'ends on a blank row', from: 0, to: [1, 0], text: 'one' },
        { how: 'ends at the start of the row after a blank one', from: 0, to: [2, 0], text: `one${EOL}` },
        { how: 'starts on a blank row', from: 1, to: [2, 1], text: `${EOL}three` },
    ] as const)('shows the OS a drag that $how as the terminal draws it', async ({ from, to, text }) => {
        const { terminal, surface, element, row } = await shown('one', '', 'three', '');
        drag(element, [row(from), 0], [row(to[0]), to[1]]);
        surface.update();
        expect(terminal.getSelection()).toBe(text);
        expect(getSelection()?.toString().trim()).toBe(text.trim());
        expect(endsInEmptyText()).toBe(false);
    });

    it('shows the OS a selection the terminal made from one blank row to another', async () => {
        const { terminal, surface } = await shown('', 'two', '', '');
        terminal.select(0, 0, 2 * terminal.cols + 1);
        surface.update();
        expect(getSelection()?.toString()).toContain('two');
        expect(endsInEmptyText()).toBe(false);
    });

    it('puts the caret where the OS finds it when the cursor is on a blank row', async () => {
        const { row } = await shown('one', '');
        expect(row(1).contains(getSelection()?.anchorNode ?? null)).toBe(true);
        expect(getSelection()?.isCollapsed).toBe(true);
        expect(endsInEmptyText()).toBe(false);
    });

    it('keeps a row’s text alone once the row is no longer blank, and its line break once it is again', async () => {
        const { terminal, surface, row } = await shown('one', '');
        const nodes = (): string[] => [...row(1).childNodes].map((node) => node.nodeName);
        expect(nodes()).toEqual(['#text', 'BR']);
        await new Promise<void>((done) => terminal.write('two', done));
        surface.update();
        expect([row(1).textContent, nodes()]).toEqual(['two', ['#text']]);
        await new Promise<void>((done) => terminal.write('\r\u001b[K', done));
        surface.update();
        expect([row(1).textContent, nodes()]).toEqual(['', ['#text', 'BR']]);
    });
});

describe('AtsSurface: a selection the browser has not reported yet (A11Y-04.3)', () => {
    it('lets a quick click clear the selection, though an update comes before the browser’s event', async () => {
        const { terminal, surface, row } = await shown('one', 'two', 'three');
        terminal.select(0, 0, 3);
        surface.update();
        expect(getSelection()?.toString()).toBe('one');
        getSelection()?.collapse(row(1).firstChild, 1);
        surface.update();
        expect(terminal.hasSelection()).toBe(false);
        expect(getSelection()?.isCollapsed).toBe(true);
    });

    it('ends a selection whose pointer the system takes away, as it ends one at the release', async () => {
        const { terminal, element, row } = await shown('one', 'two', 'three');
        element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        getSelection()?.setBaseAndExtent(row(0).firstChild as Text, 0, row(0).firstChild as Text, 3);
        window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, button: 0 }));
        expect(terminal.getSelection()).toBe('one');
    });

    it('keeps the last step of a drag whose button is released before the browser’s event', async () => {
        const { terminal, surface, row } = await shown('one', 'two', 'three');
        const text = row(0).firstChild as Text;
        terminal.select(0, 0, 1);
        surface.update();
        getSelection()?.setBaseAndExtent(text, 0, text, 3);
        surface.update();
        expect(terminal.getSelection()).toBe('one');
        expect(getSelection()?.toString()).toBe('one');
    });
});

describe('AtsSurface: its own changes to the rows are no selection of the user’s (A11Y-04.1)', () => {
    /** Writes to the terminal, then brings the surface up to date. */
    async function output({ terminal, surface }: Shown, text: string): Promise<void> {
        await new Promise<void>((done) => terminal.write(text, done));
        surface.update();
    }

    function focusElsewhere(): void {
        const button = document.createElement('button');
        document.body.append(button);
        button.focus();
    }

    it('keeps what a command selects while the view is scrolled away from the cursor', async () => {
        const lines = Array.from({ length: 60 }, (_, index) => `line ${index}`);
        const { terminal, surface } = await shown(...lines);
        terminal.scrollLines(-30);
        surface.update();
        terminal.select(0, terminal.buffer.active.viewportY, 7);
        surface.update();
        surface.update();
        expect(terminal.getSelection()).toMatch(/^line \d\d$/);
        expect(getSelection()?.toString()).toBe(terminal.getSelection());
    });

    it('keeps the selection when the rows are rebuilt after a composition', async () => {
        const { terminal, surface } = await shown('alpha', '', 'gamma');
        terminal.select(0, 0, 5);
        surface.update();
        surface.resetRows();
        surface.update();
        expect(terminal.getSelection()).toBe('alpha');
        expect(getSelection()?.toString()).toBe('alpha');
    });

    it('keeps the selection as it is when output fills the blank row it ends on, while focus is elsewhere', async () => {
        const view = await shown('alpha', 'beta', '');
        view.terminal.select(0, 1, view.terminal.cols + 1);
        view.surface.update();
        focusElsewhere();
        await output(view, '0123456789');
        await output(view, 'x');
        expect(view.terminal.getSelection()).toBe(`beta${EOL}0`);
    });

    it('keeps a drag from a blank row to what the pointer passed when output fills that row', async () => {
        const view = await shown('alpha', 'beta', '');
        const { terminal, element, row } = view;
        element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        getSelection()?.setBaseAndExtent(row(2), 0, row(0).firstChild as Text, 0);
        document.dispatchEvent(new Event('selectionchange'));
        await output(view, 'OUTPUT');
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
        view.surface.update();
        expect(terminal.getSelection()).toBe(`alpha${EOL}beta`);
    });

    it('keeps what is selected after output moved the caret’s row while focus was elsewhere', async () => {
        const view = await shown('alpha', '');
        focusElsewhere();
        await output(view, 'beta');
        view.terminal.select(0, 0, 5);
        view.surface.update();
        expect(view.terminal.getSelection()).toBe('alpha');
    });
});

describe('AtsSurface: focus that comes with or without a selection (A11Y-04.1)', () => {
    function focusElsewhere(): void {
        const button = document.createElement('button');
        document.body.append(button);
        button.focus();
    }

    it('takes over what assistive technology selects in a terminal without the focus', async () => {
        const { terminal, surface, row } = await shown('alpha', 'beta');
        terminal.select(0, 0, 5);
        surface.update();
        focusElsewhere();
        const text = row(1).firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 0, text, 4);
        surface.update();
        expect(terminal.getSelection()).toBe('beta');
        expect(getSelection()?.toString()).toBe('beta');
    });

    it('keeps the terminal’s selection when focus comes back with only a caret', async () => {
        const { terminal, surface, element } = await shown('alpha', 'beta');
        focusElsewhere();
        getSelection()?.removeAllRanges();
        terminal.select(0, 0, 5);
        element.focus();
        surface.update();
        expect(terminal.getSelection()).toBe('alpha');
        expect(getSelection()?.toString()).toBe('alpha');
    });
});

describe('AtsSurface: the empty screen below the text (A11Y-04.6)', () => {
    it('is nothing to select: its rows have no line break, so the browser never sees one there', async () => {
        const { element, row } = await shown('one', '', 'three');
        const breaks = [...element.children].map((node) => node.querySelector('br') !== null);
        expect(breaks).toEqual([false, true, false, false, false, false, false, false]);
        expect(document.elementFromPoint(100, 90)).toBe(element);
        expect(row(4).getBoundingClientRect().height).toBe(0);
    });

    it('is hidden from assistive technology, which Select All would otherwise give a placeholder for each row', async () => {
        const { terminal, surface, element } = await shown('one', '', 'three');
        const hidden = (): boolean[] => [...element.children].map((node) => node.ariaHidden === 'true');
        expect(hidden()).toEqual([false, false, false, true, true, true, true, true]);
        await new Promise<void>((done) => terminal.write('\r\n\r\nfive\u001b[7;1H', done));
        surface.update();
        expect(hidden()).toEqual([false, false, false, false, false, true, false, true]);
    });

    it('stays where a selection lies in it alone, or another row would be told as selected', async () => {
        const { terminal, surface, element } = await shown('one', 'two', 'three', 'four');
        terminal.select(0, 2, 44);
        surface.update();
        await new Promise<void>((done) => terminal.write('\u001b[3;1H\u001b[J\u001b[2;4H', done));
        surface.update();
        expect(terminal.hasSelection()).toBe(true);
        expect([...element.children].some((node) => node.ariaHidden === 'true')).toBe(false);
    });

    it('ends Select All at the last text', async () => {
        const { terminal, surface } = await shown('one', '', 'three');
        document.execCommand('selectAll');
        surface.update();
        expect(terminal.getSelection()).toBe(`one${EOL}${EOL}three`);
        expect(getSelection()?.toString()).toBe('one\nthree');
    });

    it('has a line break in the cursor’s row alone when the cursor is parked below the text', async () => {
        const { terminal, surface, element } = await shown('one', '', 'three');
        await new Promise<void>((done) => terminal.write('\u001b[7;1H', done));
        surface.update();
        const breaks = [...element.children].map((node) => node.querySelector('br') !== null);
        expect(breaks).toEqual([false, true, false, false, false, false, true, false]);
    });

    it('becomes text, line breaks included, once output fills it', async () => {
        const { terminal, surface, row } = await shown('one', '', 'three');
        await new Promise<void>((done) => terminal.write('\r\n\r\nfive', done));
        surface.update();
        expect(row(3).querySelector('br')).not.toBeNull();
        expect(row(3).getBoundingClientRect().height).toBe(CELL.height);
    });
});

describe('AtsSurface: clicking twice on a blank row (US-7.1.2, SEC-06)', () => {
    /** Whether the browser may still act on the press, as it does to select a word. */
    function press(element: HTMLElement, clientY: number, detail: number): boolean {
        const event = { bubbles: true, cancelable: true, button: 0, clientX: 40, clientY, detail };
        return element.dispatchEvent(new MouseEvent('mousedown', event));
    }

    it('selects nothing: a middle click would paste the line break as Return', async () => {
        const { element } = await shown('one', '', 'three');
        expect([press(element, 30, 2), press(element, 30, 3)]).toEqual([false, false]);
    });

    it('selects nothing above a cursor parked below the text either', async () => {
        const { terminal, surface, element } = await shown('one');
        await new Promise<void>((done) => terminal.write('\u001b[5;1H', done));
        surface.update();
        expect([press(element, 50, 2), press(element, 130, 2), press(element, 130, 1)]).toEqual([false, false, true]);
    });

    it('selects nothing below an empty cursor row either, whose line break is the nearest there', async () => {
        const { element } = await shown('one', 'two', '', '', '');
        expect([press(element, 130, 2), press(element, 130, 1)]).toEqual([false, true]);
    });

    it('selects nothing in the strip under the last row, where the surface is higher than the rows', async () => {
        const { element } = await shown('one', 'two', '', '', '');
        element.style.height = '168px';
        expect(press(element, 165, 2)).toBe(false);
    });

    it('highlights no row in which there is nothing to copy, as after a triple click', async () => {
        const { terminal, surface, element, row } = await shown('one', '', 'three');
        drag(element, [row(1), 0], [row(2), 0]);
        surface.update();
        expect([terminal.hasSelection(), terminal.getSelection()]).toEqual([false, '']);
    });

    it('leaves every press to the browser where selecting does not copy, as on macOS and Windows', async () => {
        const { element } = await shownWith(undefined, ['one', '', 'three']);
        expect(press(element, 30, 2)).toBe(true);
    });

    it('leaves a single click there, and any on text or below it, to the browser, as a drag may follow', async () => {
        const { element } = await shown('one', '', 'three');
        expect([press(element, 30, 1), press(element, 10, 2), press(element, 90, 2)]).toEqual([true, true, true]);
    });
});
