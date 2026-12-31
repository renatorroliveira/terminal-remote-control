import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { watchKeyboardLayout } from '../commands/keyboard-layout';
import { THEMES } from '../ui/themes';
import { SELECTION_CAP } from './ats-surface';
import { bufferText } from './buffer-text';
import type { TerminalLink } from './hyperlinks';
import { TERMINAL_FONT_SIZE, TerminalView, type TerminalViewOptions } from './terminal-view';

interface Harness {
    readonly view: TerminalView;
    readonly host: HTMLElement;
    readonly inputs: string[];
    readonly credits: number[];
    readonly sizes: { cols: number; rows: number }[];
}

/** The line break xterm.js puts between selected rows: CRLF on Windows, as its clipboard expects. */
const EOL = navigator.platform.startsWith('Win') ? '\r\n' : '\n';
const views: TerminalView[] = [];

afterEach(() => {
    for (const view of views.splice(0)) {
        view.dispose();
    }
    document.body.replaceChildren();
});

function mount(overrides: Partial<TerminalViewOptions> = {}): Harness {
    const host = document.createElement('div');
    host.style.width = '800px';
    host.style.height = '400px';
    document.body.append(host);
    const inputs: string[] = [];
    const credits: number[] = [];
    const sizes: { cols: number; rows: number }[] = [];
    const view = new TerminalView({
        palette: THEMES.midnight.terminal,
        isMac: true,
        assistiveTechnology: () => false,
        onInput: (text) => {
            inputs.push(text);
            return true;
        },
        onCredit: (bytes) => credits.push(bytes),
        onResize: (size) => sizes.push(size),
        ...overrides,
    });
    view.mount(host);
    view.setLabel({
        name: 'build, devbox-1',
        hint: 'Option F1: accessibility help.',
        outputBelow: 'New output below',
        review: 'Review build, devbox-1',
        disconnected: 'build, devbox-1, disconnected',
        reconnecting: 'build, devbox-1, reconnecting',
        inputRefused: 'Disconnected — input not sent',
        inputReconnecting: 'Reconnecting — input not sent',
        inputNotReady: 'Session still opening — input not sent',
        inputElsewhere: 'Opened on another client — input not sent',
        editRefused: 'Edit not sent — only text at the cursor can change',
        selectionRefused: 'Edit not sent — clear the selection to type',
        sizeSetElsewhere: 'Size set by another client.',
    });
    views.push(view);
    return { view, host, inputs, credits, sizes };
}

async function written(view: TerminalView, text: string): Promise<void> {
    await view.ready;
    await view.write(new TextEncoder().encode(text));
    await frames();
}

/** Waits past the output announcer's settle time. */
function settled(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 400));
}

function frames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

function rowsText(view: TerminalView): string[] {
    return [...view.surface.querySelectorAll<HTMLElement>('[data-row]')].map((row) => row.textContent ?? '');
}

function key(target: HTMLElement, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}

function beforeInput(target: HTMLElement, inputType: string, data: string | null): InputEvent {
    const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data });
    target.dispatchEvent(event);
    return event;
}

describe('TerminalView: the PRIMARY selection (US-7.1.2, A11Y-04.2, P-130)', () => {
    it('gets the last command’s output when that command selects it, in the terminal and in review mode', async () => {
        const primary: string[] = [];
        const { view } = mount({ onPrimarySelection: (text) => primary.push(text) });
        await written(
            view,
            '\u001b]133;A\u0007$ \u001b]133;B\u0007ls\r\n\u001b]133;C\u0007one\r\ntwo\r\n\u001b]133;D;0\u0007\u001b]133;A\u0007$ ',
        );
        view.selectLastCommandOutput();
        await expect.poll(() => primary).toEqual([`one${EOL}two`]);
        view.toggleReview();
        view.selectLastCommandOutput();
        await expect.poll(() => primary).toEqual([`one${EOL}two`, 'one\ntwo']);
    });
});

describe('TerminalView: a drag that starts in selected text', () => {
    it('selects from there, and types nothing into the program', async () => {
        const { view, inputs } = mount();
        await written(view, 'echo one two three four five six');
        view.surface.focus();
        view.terminal.select(0, 0, 20);
        await frames();
        expect(getSelection()?.toString()).toBe('echo one two three f');
        const row = view.surface.children[0] as HTMLElement;
        const at = (column: number) => ({
            x: (column + 0.5) * (row.getBoundingClientRect().width / view.terminal.cols),
            y: row.getBoundingClientRect().height / 2,
        });
        await userEvent.dragAndDrop(row, row, { sourcePosition: at(5), targetPosition: at(28) });
        await frames();
        expect(inputs).toEqual([]);
        expect(view.terminal.getSelection()).toMatch(/^o?ne two three four five/);
    });
});

describe('TerminalView: keys on another keyboard layout (docs/design/keymap.md, rule 8)', () => {
    it('sends what the key types, as the system tells and typing shows', async () => {
        const dvorak = new Map([
            ['KeyZ', ';'],
            ['KeyW', ','],
        ]);
        const looked = vi.fn(() => Promise.resolve(dvorak));
        const stop = watchKeyboardLayout(window, { getLayoutMap: looked });
        try {
            await looked.mock.results[0]?.value;
            const { view, inputs } = mount();
            // Where a US keyboard has Z and W.
            key(view.surface, { key: ';', code: 'KeyZ', ctrlKey: true });
            expect(inputs).toEqual([]);
            await written(view, '\u001b[>1u');
            key(view.surface, { key: '<', code: 'KeyW', ctrlKey: true, shiftKey: true });
            expect(inputs).toEqual(['\u001b[44;6u']);
        } finally {
            stop();
        }
    });
});

describe('TerminalView: keys after a replay (US-2.2.2, D-30)', () => {
    it('forgets the keyboard flags of a program that ended while the app was away', async () => {
        const { view, inputs } = mount();
        await written(view, '\u001b[>1u');
        key(view.surface, { key: 'c', code: 'KeyC', ctrlKey: true });
        expect(inputs.splice(0)).toEqual(['\u001b[99;5u']);
        view.beginReplay('replace');
        await written(view, '$ sleep 100');
        view.endReplay();
        await view.parsed();
        key(view.surface, { key: 'c', code: 'KeyC', ctrlKey: true });
        key(view.surface, { key: 'Escape', code: 'Escape' });
        expect(inputs).toEqual(['\u0003', '\u001b']);
    });

    it('keeps those a snapshot asks for again', async () => {
        const { view, inputs } = mount();
        view.beginReplay('replace');
        await written(view, '\u001b[=1;1u$ ');
        view.endReplay();
        await view.parsed();
        key(view.surface, { key: 'c', code: 'KeyC', ctrlKey: true });
        expect(inputs).toEqual(['\u001b[99;5u']);
    });
});

describe('TerminalView: a double-click on a blank row', () => {
    it.each([
        {
            where: 'on Linux, which copies what is selected',
            options: { onPrimarySelection: () => undefined },
            left: false,
        },
        { where: 'on macOS and Windows', options: {}, left: true },
    ])('is left to the browser: $left, $where', async ({ options, left }) => {
        const { view } = mount(options);
        await written(view, 'one\r\n\r\nthree');
        await frames();
        const box = (view.surface.children[1] as HTMLElement).getBoundingClientRect();
        const point = { clientX: box.left + 20, clientY: box.top + box.height / 2, detail: 2 };
        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...point });
        expect(view.surface.dispatchEvent(press)).toBe(left);
    });
});

describe('TerminalView: the Accessible Text Surface (A11Y-01, A11Y-04, A11Y-06)', () => {
    it('is one named, multiline, editable text box over a canvas hidden from assistive technology', async () => {
        const { view, host } = mount();
        await view.ready;
        const surface = view.surface;
        expect(surface.getAttribute('role')).toBe('textbox');
        expect(surface.getAttribute('aria-multiline')).toBe('true');
        expect(surface.getAttribute('aria-label')).toBe('build, devbox-1');
        expect(surface.contentEditable).toBe('true');
        expect(surface.tabIndex).toBe(0);
        const hint = document.getElementById(surface.getAttribute('aria-describedby') ?? '');
        expect(hint?.textContent).toBe('Option F1: accessibility help.');
        expect(host.querySelector('.xterm')?.getAttribute('aria-hidden')).toBe('true');
        expect(host.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea')?.tabIndex).toBe(-1);
    });

    it('exposes the terminal rows as real text', async () => {
        const { view } = mount();
        await written(view, 'hello\r\nworld');
        expect(rowsText(view).slice(0, 2)).toEqual(['hello', 'world']);
    });

    it('puts a collapsed caret at the terminal cursor while focused', async () => {
        const { view } = mount();
        view.surface.focus();
        await written(view, 'ab\r\ncd');
        const selection = getSelection();
        expect(selection?.isCollapsed).toBe(true);
        expect(selection?.anchorNode?.parentElement?.dataset['row']).toBe('1');
        expect(selection?.anchorOffset).toBe(2);
    });

    it('mirrors a terminal selection into the DOM and a DOM selection into the terminal', async () => {
        const { view } = mount();
        view.surface.focus();
        await written(view, 'hello world');
        view.terminal.select(6, 0, 5);
        await frames();
        expect(getSelection()?.toString()).toBe('world');
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 0, text, 5);
        await frames();
        expect(view.terminal.getSelection()).toBe('hello');
    });

    it('lets a pointer drag own the DOM selection until the button is released', async () => {
        const { view } = mount();
        view.surface.focus();
        await written(view, 'drag me please');
        view.surface.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 0, text, 4);
        await written(view, '');
        expect(getSelection()?.toString()).toBe('drag');
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
        await frames();
        expect(view.terminal.getSelection()).toBe('drag');
    });
});

describe('TerminalView: selecting while a program takes the mouse (A11Y-04.1)', () => {
    it('keeps the selection of a Shift+drag, whose press moves focus to the surface', async () => {
        const { view } = mount();
        await written(view, 'in the program\u001b[?1000h');
        view.terminal.select(0, 0, 6);
        view.surface.focus();
        getSelection()?.collapse(view.surface.children[0]?.firstChild as Text, 3);
        await frames();
        expect(view.terminal.getSelection()).toBe('in the');
        expect(getSelection()?.toString()).toBe('in the');
    });
});

describe('TerminalView: the cursor’s row in the surface’s own text, as AT-SPI2 needs (A11Y-13.3, S10)', () => {
    const shape = (view: TerminalView, count: number): readonly (readonly (string | null | undefined)[])[] =>
        [...view.surface.children]
            .slice(0, count)
            .map((row) => [row.tagName, row.textContent, row.lastChild?.nodeName]);

    it('makes the cursor’s row inline, with a line break at its end, and leaves the others blocks', async () => {
        const { view } = mount({ cursorRowInline: true });
        await written(view, 'hello\r\nworld');
        expect(shape(view, 3)).toEqual([
            ['DIV', 'hello', '#text'],
            ['SPAN', 'world', 'BR'],
            ['DIV', '', '#text'],
        ]);
        view.surface.focus();
        await frames();
        expect(getSelection()?.anchorNode).toBe(view.surface.children[1]?.firstChild);
        expect(getSelection()?.anchorOffset).toBe(5);
    });

    it('follows the cursor to another row, an empty one included, and keeps the rows in order', async () => {
        const { view } = mount({ cursorRowInline: true });
        view.surface.focus();
        await written(view, 'one');
        await written(view, '\r\ntwo\r\n');
        expect(shape(view, 3)).toEqual([
            ['DIV', 'one', '#text'],
            ['DIV', 'two', '#text'],
            ['SPAN', '', 'BR'],
        ]);
        expect(getSelection()?.anchorNode).toBe(view.surface.children[2]);
        await written(view, '\u001b[Aback');
        expect(shape(view, 3).map(([tag, text]) => [tag, text])).toEqual([
            ['DIV', 'one'],
            ['SPAN', 'backtwo'.slice(0, 4)],
            ['DIV', ''],
        ]);
    });

    it('keeps what is selected on the cursor’s row while focus is elsewhere and output moves the cursor', async () => {
        const { view } = mount({ cursorRowInline: true });
        const elsewhere = document.createElement('input');
        document.body.append(elsewhere);
        view.surface.focus();
        await written(view, 'first\r\nsecond');
        view.terminal.select(0, 0, view.terminal.cols + 6);
        await frames();
        elsewhere.focus();
        await written(view, '\r\nthird\r\nfourth');
        expect(view.terminal.getSelection()).toBe(`first${EOL}second`);
        view.terminal.clearSelection();
        view.surface.focus();
        await written(view, '!');
        expect(view.surface.children[3]?.tagName).toBe('SPAN');
        expect(view.surface.children[1]?.tagName).toBe('DIV');
    });

    it('lets a drag that began on the cursor’s row go on while output moves the cursor', async () => {
        const { view } = mount({ cursorRowInline: true });
        view.surface.focus();
        await written(view, 'drag me please');
        view.surface.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        const text = view.surface.children[0]?.firstChild as Text;
        getSelection()?.setBaseAndExtent(text, 0, text, 4);
        await written(view, '\r\nmore');
        expect(getSelection()?.toString()).toBe('drag');
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
        await frames();
        expect(view.terminal.getSelection()).toBe('drag');
    });

    it('selects to the end of the row when the pointer’s selection ends beside its line break', async () => {
        const { view } = mount({ cursorRowInline: true });
        view.surface.focus();
        await written(view, 'first line\r\nsecond');
        const [first, second] = [...view.surface.children];
        getSelection()?.setBaseAndExtent(first?.firstChild as Text, 6, second as Element, 2);
        await frames();
        expect(view.terminal.getSelection()).toBe(`line${EOL}second`);
    });
});

async function scrolledHistory(view: TerminalView): Promise<void> {
    const lines = Array.from({ length: 200 }, (_, index) => `line ${index}`).join('\r\n');
    await written(view, lines);
}

function drag(view: TerminalView, clientY: number): void {
    view.surface.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, buttons: 1, clientX: 40, clientY }));
}

function pause(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('TerminalView: dragging a selection past an edge (A11Y-04)', () => {
    it('scrolls down and extends the selection while the pointer is below the terminal', async () => {
        const { view } = mount();
        view.surface.focus();
        await scrolledHistory(view);
        view.terminal.scrollToTop();
        await frames();
        const text = view.surface.querySelector('[data-row="0"]')?.firstChild as Text;
        drag(view, view.surface.getBoundingClientRect().bottom + 40);
        getSelection()?.setBaseAndExtent(text, 0, text, 4);
        await pause(400);
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
        await frames();
        const viewport = view.terminal.buffer.active.viewportY;
        expect(viewport).toBeGreaterThan(0);
        expect(view.terminal.getSelectionPosition()?.start.y).toBe(0);
        expect(view.terminal.getSelectionPosition()?.end.y).toBe(viewport + view.terminal.rows - 1);
        await pause(200);
        expect(view.terminal.buffer.active.viewportY).toBe(viewport);
    });

    it('scrolls up and extends the selection while the pointer is above the terminal', async () => {
        const { view } = mount();
        view.surface.focus();
        await scrolledHistory(view);
        const bottom = view.terminal.buffer.active.viewportY;
        const last = bottom + view.terminal.rows - 1;
        const text = view.surface.querySelector(`[data-row="${last}"]`)?.firstChild as Text;
        drag(view, view.surface.getBoundingClientRect().top - 40);
        getSelection()?.setBaseAndExtent(text, 3, text, 0);
        await pause(400);
        window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
        await frames();
        const viewport = view.terminal.buffer.active.viewportY;
        expect(viewport).toBeLessThan(bottom);
        expect(view.terminal.getSelectionPosition()?.start.y).toBe(viewport);
    });

    it('scrolls faster the farther the pointer is past the edge', async () => {
        const scrolled: number[] = [];
        for (const distance of [2, 200]) {
            const { view } = mount();
            view.surface.focus();
            await scrolledHistory(view);
            view.terminal.scrollToTop();
            await frames();
            drag(view, view.surface.getBoundingClientRect().bottom + distance);
            await pause(300);
            window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
            scrolled.push(view.terminal.buffer.active.viewportY);
        }
        expect(scrolled[1]).toBeGreaterThan(scrolled[0] ?? 0);
    });
});

/** The color of the pixel at (`x`, `y`) inside `element`, as rendered on screen. */
async function pixelAt(element: HTMLElement, x: number, y: number): Promise<readonly number[]> {
    const image = new Image();
    image.src = `data:image/png;base64,${await page.screenshot({ element, save: false })}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    const scale = image.width / element.getBoundingClientRect().width;
    return [...(context?.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data.slice(0, 3) ?? [])];
}

function near(actual: readonly number[], expected: readonly number[]): boolean {
    return expected.every((channel, index) => Math.abs((actual[index] ?? -255) - channel) <= 12);
}

describe('TerminalView: cursor and selection colors (A11Y-06.6, A11Y-04)', () => {
    it('draws a phosphor green block cursor at the prompt, before the terminal ever had xterm focus', async () => {
        const { view, host } = mount();
        view.surface.focus();
        await written(view, '$ ');
        await frames();
        const caret = getSelection()?.getRangeAt(0).getBoundingClientRect();
        const box = host.getBoundingClientRect();
        const color = await pixelAt(host, (caret?.left ?? 0) - box.left + 3, (caret?.top ?? 0) - box.top + 6);
        expect(near(color, [0, 173, 44]), `cursor pixel ${color.join(',')}`).toBe(true);
    });

    it('fills selected cells with dark green', async () => {
        const { view, host } = mount();
        view.surface.focus();
        await written(view, 'a     b');
        view.terminal.select(0, 0, 7);
        await frames();
        const row = view.surface.querySelector('[data-row="0"]')?.getBoundingClientRect();
        const box = host.getBoundingClientRect();
        const cell = (row?.width ?? 0) / view.terminal.cols;
        const color = await pixelAt(host, (row?.left ?? 0) - box.left + cell * 3.5, (row?.top ?? 0) - box.top + 4);
        expect(near(color, [0, 107, 36]), `selection pixel ${color.join(',')}`).toBe(true);
    });
});

describe('TerminalView: input (A11Y-09, D-22)', () => {
    it('sends keys and text input without ever editing the DOM', async () => {
        const { view, inputs } = mount();
        view.surface.focus();
        await written(view, '$ ');
        const before = view.surface.innerHTML;
        expect(key(view.surface, { key: 'Enter', code: 'Enter' }).defaultPrevented).toBe(true);
        expect(key(view.surface, { key: 'c', code: 'KeyC', ctrlKey: true }).defaultPrevented).toBe(true);
        expect(beforeInput(view.surface, 'insertText', 'ls').defaultPrevented).toBe(true);
        expect(beforeInput(view.surface, 'deleteContentBackward', null).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\r', '\u0003', 'ls', '\u007f']);
        expect(view.surface.innerHTML).toBe(before);
    });

    it('sends committed IME text exactly once', () => {
        const { view, inputs } = mount();
        view.surface.focus();
        beforeInput(view.surface, 'insertCompositionText', 'に');
        view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
        expect(inputs).toEqual(['日本']);
    });

    it('sends a correction as the matching deletes and text, and a deletion as deletes (A11Y-09.6)', async () => {
        const { view, inputs } = mount();
        view.surface.focus();
        await written(view, '$ say helo');
        const row = view.surface.children[0]?.firstChild as Text;
        getSelection()?.setBaseAndExtent(row, 6, row, 10);
        beforeInput(view.surface, 'insertText', 'hello');
        expect(inputs).toEqual(['\u007f\u007f\u007f\u007fhello']);
        getSelection()?.setBaseAndExtent(row, 2, row, 10);
        beforeInput(view.surface, 'deleteContentBackward', null);
        expect(inputs.at(-1)).toBe('\u007f'.repeat(8));
    });

    it('counts what a line editor deletes at once: an accented letter, an emoji, and text wrapped onto the next row', async () => {
        const { view, inputs } = mount();
        view.surface.focus();
        await view.ready;
        const { cols } = view.terminal;
        await written(view, `e\u0301\u{1f600}${'w'.repeat(cols)}`);
        const [first, second] = [...view.surface.children].map((row) => row.firstChild as Text);
        getSelection()?.setBaseAndExtent(first as Text, 0, second as Text, second?.length ?? 0);
        beforeInput(view.surface, 'deleteContentBackward', null);
        expect(inputs).toEqual(['\u007f'.repeat(2 + cols)]);
    });

    it('refuses an edit away from the cursor, says so, and shows it until the next input (A11Y-09.6)', async () => {
        const notices: unknown[] = [];
        const { view, inputs, host } = mount({ onNotice: (notice) => notices.push(notice) });
        view.surface.focus();
        await written(view, 'output\r\n$ command');
        const output = view.surface.children[0]?.firstChild as Text;
        getSelection()?.setBaseAndExtent(output, 0, output, 6);
        beforeInput(view.surface, 'insertText', 'OUTPUT');
        beforeInput(view.surface, 'deleteContentBackward', null);
        expect(inputs).toEqual([]);
        expect(notices).toEqual(Array(2).fill({ kind: 'input-refused', reason: 'edit' }));
        expect(host.textContent).toContain('Edit not sent');
        getSelection()?.collapse(view.surface.children[1]?.firstChild as Text, 9);
        beforeInput(view.surface, 'insertText', 's');
        expect(inputs).toEqual(['s']);
        expect([...host.querySelectorAll<HTMLElement>('[class*="refused" i]')].every((note) => note.hidden)).toBe(true);
    });

    it('leaves the rows alone while an input method composes, whatever is output meanwhile (A11Y-09.4)', async () => {
        const { view, inputs } = mount();
        view.surface.focus();
        await written(view, '$ ');
        view.surface.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        const row = view.surface.children[0]?.firstChild as Text;
        row.appendData('にほ');
        await written(view, '\r\n[1]+ Done');
        expect(view.surface.children[0]?.textContent).toBe('$ にほ');
        row.replaceData(2, 2, '日本');
        view.surface.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
        await frames();
        expect(inputs).toEqual(['日本']);
        expect(view.surface.children[1]?.textContent).toBe('[1]+ Done');
    });

    it('clears the selection and returns the caret to the cursor when the user types', async () => {
        const { view } = mount();
        view.surface.focus();
        await written(view, 'select this');
        view.terminal.select(0, 0, 6);
        await frames();
        beforeInput(view.surface, 'insertText', 'x');
        expect(view.terminal.hasSelection()).toBe(false);
        expect(getSelection()?.isCollapsed).toBe(true);
    });

    it('wraps pasted text in bracketed paste when the program asked for it', async () => {
        const { view, inputs } = mount();
        view.surface.focus();
        await written(view, '\u001b[?2004h');
        const data = new DataTransfer();
        data.setData('text/plain', 'echo pasted');
        view.surface.dispatchEvent(
            new InputEvent('beforeinput', {
                bubbles: true,
                cancelable: true,
                inputType: 'insertFromPaste',
                dataTransfer: data,
            }),
        );
        expect(inputs).toEqual(['\u001b[200~echo pasted\u001b[201~']);
    });
});

describe('TerminalView: keyboard protocol (US-1.11)', () => {
    it('sends Shift+Enter as CSI 13;2u once the program turns on kitty disambiguation', async () => {
        const { view, inputs } = mount();
        await written(view, '');
        key(view.surface, { key: 'Enter', code: 'Enter', shiftKey: true });
        await written(view, '\u001b[>1u');
        key(view.surface, { key: 'Enter', code: 'Enter', shiftKey: true });
        expect(inputs).toEqual(['\r', '\u001b[13;2u']);
    });
});

describe('TerminalView: Windows keys (A11Y-04.6, A11Y-05.3, P-86)', () => {
    it('sends Ctrl+C with a selection unless the Windows setting lets it copy (A11Y-04.6, P-86)', async () => {
        const { view, inputs } = mount({ isMac: false });
        view.surface.focus();
        await written(view, 'hello');
        view.terminal.select(0, 0, 5);
        await frames();
        const ctrlC = { key: 'c', code: 'KeyC', ctrlKey: true };
        view.setCtrlCCopies(true);
        expect(key(view.surface, ctrlC).defaultPrevented).toBe(false);
        expect(inputs).toEqual([]);
        view.setCtrlCCopies(false);
        expect(key(view.surface, ctrlC).defaultPrevented).toBe(true);
        view.setCtrlCCopies(true);
        await frames();
        expect(view.terminal.hasSelection()).toBe(false);
        expect(key(view.surface, ctrlC).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\u0003', '\u0003']);
    });

    it('copies with the C its layout types, wherever the key sits (P-86)', async () => {
        const { view, inputs } = mount({ isMac: false });
        view.surface.focus();
        await written(view, 'hello');
        view.setCtrlCCopies(true);
        view.terminal.select(0, 0, 5);
        await frames();
        expect(key(view.surface, { key: 'c', code: 'KeyI', ctrlKey: true }).defaultPrevented).toBe(false);
        expect(key(view.surface, { key: 'j', code: 'KeyC', ctrlKey: true }).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\n']);
    });

    it('stops a Ctrl chord sent with send-next-key from reaching the menus, though it has no bytes (A11Y-05.3)', () => {
        const { view, inputs } = mount({ isMac: false });
        view.surface.focus();
        expect(key(view.surface, { key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(
            false,
        );
        view.sendNextKey();
        expect(key(view.surface, { key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(
            true,
        );
        expect(inputs).toEqual([]);
    });
});

describe('TerminalView: Alt+F4 and Alt+Space, which the OS acts on (keymap rule 4)', () => {
    it('leaves Alt+F4 to the window off macOS, so it closes the app from the terminal too, unless sent on purpose', () => {
        const { view, inputs } = mount({ isMac: false });
        view.surface.focus();
        const altF4 = { key: 'F4', code: 'F4', altKey: true };
        expect(key(view.surface, altF4).defaultPrevented).toBe(false);
        expect(key(view.surface, { key: 'F4', code: 'F4' }).defaultPrevented).toBe(true);
        expect(key(view.surface, { key: 'F4', code: 'F4', altKey: true, shiftKey: true }).defaultPrevented).toBe(true);
        view.sendNextKey();
        expect(key(view.surface, altF4).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\u001bOS', '\u001b[1;4S', '\u001b[1;3S']);
    });

    it('leaves Alt+Space to the window off macOS, so it opens the window menu from the terminal too, unless sent on purpose', () => {
        const { view, inputs } = mount({ isMac: false });
        view.surface.focus();
        const altSpace = { key: ' ', code: 'Space', altKey: true };
        expect(key(view.surface, altSpace).defaultPrevented).toBe(false);
        expect(inputs).toEqual([]);
        view.sendNextKey();
        expect(key(view.surface, altSpace).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\u001b ']);
    });

    it('sends Option+F4 to the program on macOS, where it closes nothing', () => {
        const { view, inputs } = mount({ isMac: true });
        view.surface.focus();
        expect(key(view.surface, { key: 'F4', code: 'F4', altKey: true }).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\u001b[1;3S']);
    });
});

describe('TerminalView: focus and pointer (A11Y-05, A11Y-06)', () => {
    it('lets Tab move focus in Tab focus mode, and sends the next key anyway when asked (A11Y-05.3, A11Y-05.4)', () => {
        const { view, inputs } = mount();
        view.surface.focus();
        expect(key(view.surface, { key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(true);
        view.setTabFocusMode(true);
        expect(key(view.surface, { key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(false);
        view.sendNextKey();
        expect(key(view.surface, { key: 'Tab', code: 'Tab' }).defaultPrevented).toBe(true);
        expect(inputs).toEqual(['\t', '\t']);
    });

    it('keeps send-next-key armed through the modifier keys pressed before the key itself (A11Y-05.3)', () => {
        const { view, inputs } = mount();
        view.surface.focus();
        view.setTabFocusMode(true);
        view.sendNextKey();
        key(view.surface, { key: 'Shift', code: 'ShiftLeft', shiftKey: true });
        expect(view.passingNextKey).toBe(true);
        expect(key(view.surface, { key: 'Tab', code: 'Tab', shiftKey: true }).defaultPrevented).toBe(true);
        expect(view.passingNextKey).toBe(false);
        expect(inputs).toEqual(['\u001b[Z']);
    });

    it('keeps the text surface above every xterm layer, so the pointer selects real text (A11Y-04)', async () => {
        const { view } = mount();
        await written(view, 'hello world');
        const box = view.surface.getBoundingClientRect();
        const points = [
            [box.left + 5, box.top + 5],
            [box.left + box.width / 2, box.top + box.height / 2],
            [Math.min(box.right, window.innerWidth) - 30, Math.min(box.bottom, window.innerHeight) - 5],
        ] as const;
        const hits = points.map(([x, y]) => {
            const element = document.elementFromPoint(x, y);
            return view.surface.contains(element) ? 'surface' : `${element?.tagName}.${element?.className}`;
        });
        expect(hits).toEqual(['surface', 'surface', 'surface']);
    });

    it('gives the mouse to a program that asked for it, and stays what lies under the pointer (A11Y-06.5, A11Y-13.2)', async () => {
        const { view, inputs } = mount();
        await view.ready;
        await written(view, 'text under the pointer');
        const screen = view.terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect() as DOMRect;
        const at = { clientX: screen.x + 12, clientY: screen.y + 8, bubbles: true, cancelable: true };
        const under = (): Element | null =>
            document.elementFromPoint(at.clientX, at.clientY)?.closest('.ats-row') ?? null;
        const press = (init: MouseEventInit = {}): boolean => {
            const target = under() as Element;
            const allowed = target.dispatchEvent(new MouseEvent('mousedown', { ...at, ...init }));
            target.dispatchEvent(new MouseEvent('mouseup', { ...at, ...init }));
            return allowed;
        };
        expect(press()).toBe(true);
        expect(inputs).toEqual([]);
        await written(view, '\u001b[?1000h\u001b[?1006h');
        expect(under()?.textContent).toBe('text under the pointer');
        expect(press()).toBe(false);
        expect(inputs).toEqual(['\u001b[<0;2;1M', '\u001b[<0;2;1m']);
        under()?.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: 100 }));
        expect(inputs.at(-1)?.startsWith('\u001b[<65;2;1M')).toBe(true);
        await written(view, '\u001b[?1000l');
        expect(press()).toBe(true);
        expect(inputs).toHaveLength(3);
    });

    it('leaves a secondary click to the program, and opens the context menu with Shift or the keyboard', async () => {
        const onContextMenu = vi.fn();
        const { view } = mount({ onContextMenu });
        await view.ready;
        await written(view, '\u001b[?1000h');
        const ask = (init: MouseEventInit): boolean =>
            view.surface.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...init }));
        expect(ask({ button: 2 })).toBe(false);
        expect(onContextMenu).not.toHaveBeenCalled();
        ask({ button: 2, shiftKey: true });
        ask({ button: 0 });
        expect(onContextMenu).toHaveBeenCalledTimes(2);
    });

    it('reports focus changes when the program asks for them', async () => {
        const { view, inputs } = mount();
        await written(view, '\u001b[?1004h');
        view.surface.focus();
        view.surface.blur();
        expect(inputs).toEqual(['\u001b[I', '\u001b[O']);
    });
});

function textRect(view: TerminalView, row: number, start: number, end: number): DOMRect {
    const node = view.surface.querySelector(`[data-row="${row}"]`)?.firstChild;
    const range = document.createRange();
    if (node instanceof Text) {
        range.setStart(node, start);
        range.setEnd(node, end);
    }
    return range.getBoundingClientRect();
}

describe('TerminalView: grid alignment (A11Y-04.5, A11Y-06.3)', () => {
    it('renders the terminal in Intel One Mono at 14 px', async () => {
        const { view } = mount();
        await view.ready;
        expect(view.terminal.options.fontFamily).toContain('Intel One Mono');
        expect(view.terminal.options.fontSize).toBe(14);
        expect(document.fonts.check('14px "Intel One Mono"')).toBe(true);
        expect(getComputedStyle(view.surface).fontFamily).toContain('Intel One Mono');
    });

    it('lays every surface row over its terminal row, one character per cell', async () => {
        const { view } = mount();
        await view.ready;
        await written(view, `${'x'.repeat(60)}\r\n${'y'.repeat(10)}\r\nz`);
        const screen = view.terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect();
        const cellWidth = (screen?.width ?? 0) / view.terminal.cols;
        const cellHeight = (screen?.height ?? 0) / view.terminal.rows;
        const wide = textRect(view, 0, 0, 60);
        expect(Math.abs(wide.left - (screen?.left ?? 0))).toBeLessThan(1);
        expect(Math.abs(wide.width - 60 * cellWidth)).toBeLessThan(cellWidth / 2);
        const third = textRect(view, 2, 0, 1);
        expect(Math.abs(third.top - ((screen?.top ?? 0) + 2 * cellHeight))).toBeLessThan(cellHeight / 4);
        expect(Math.abs(third.height - cellHeight)).toBeLessThan(cellHeight / 4);
    });

    it('puts the caret on the cursor cell, where Zoom and the IME window follow it', async () => {
        const { view } = mount();
        await view.ready;
        view.surface.focus();
        await written(view, 'prompt$ ');
        const screen = view.terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect();
        const cellWidth = (screen?.width ?? 0) / view.terminal.cols;
        const caret = getSelection()?.getRangeAt(0).getBoundingClientRect();
        expect(Math.abs((caret?.left ?? 0) - ((screen?.left ?? 0) + 8 * cellWidth))).toBeLessThan(cellWidth / 2);
        expect(caret?.height ?? 0).toBeGreaterThan(0);
    });
});

describe('TerminalView: output (US-1.11, SEC-06, D-19)', () => {
    it('returns credit as xterm parses output', async () => {
        const { view, credits } = mount();
        await written(view, 'x'.repeat(70 * 1024));
        expect(credits.reduce((sum, bytes) => sum + bytes, 0)).toBe(70 * 1024);
    });

    it('keeps credit it has not returned yet through a resync, which stays on the same stream', async () => {
        const { view, credits } = mount();
        await written(view, 'x'.repeat(40 * 1024));
        view.beginReplay('replace');
        await written(view, 'y'.repeat(40 * 1024));
        expect(credits.reduce((sum, bytes) => sum + bytes, 0)).toBe(80 * 1024);
    });

    it('returns no credit on a new stream for output the old stream sent', async () => {
        const { view, credits } = mount();
        await written(view, 'x'.repeat(40 * 1024));
        const late = view.write(new TextEncoder().encode('y'.repeat(40 * 1024)));
        view.newStream();
        await late;
        await written(view, 'z'.repeat(70 * 1024));
        expect(credits).toEqual([70 * 1024]);
    });

    it('swallows terminal queries, which the daemon answers', async () => {
        const { view, inputs } = mount();
        await written(view, '\u001b[c\u001b[>c\u001b[6n\u001b[5n\u001b]11;?\u0007\u001b[?2004$p\u001bP$qm\u001b\\');
        expect(inputs).toEqual([]);
    });

    it('draws a distinct cursor while focused (A11Y-06.6)', () => {
        const { view } = mount();
        expect(view.terminal.options.cursorInactiveStyle).toBe('outline');
        view.surface.focus();
        expect(view.terminal.options.cursorInactiveStyle).toBe('block');
        view.surface.blur();
        expect(view.terminal.options.cursorInactiveStyle).toBe('outline');
    });
});

describe('TerminalView: layout and size (A11Y-07.5, US-1.11.3)', () => {
    it('keeps 20 px between the terminal border, where the focus ring is drawn, and the text', async () => {
        const { view } = mount();
        await view.ready;
        const bordered = view.surface.parentElement?.getBoundingClientRect();
        const grid = view.surface.getBoundingClientRect();
        const screen = view.terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect();
        expect(grid.top - (bordered?.top ?? 0)).toBe(20);
        expect(grid.left - (bordered?.left ?? 0)).toBe(20);
        expect((screen?.left ?? 0) - (bordered?.left ?? 0)).toBe(20);
        expect((bordered?.right ?? 0) - grid.right).toBeGreaterThanOrEqual(20);
    });

    it('caps the grid at 140 columns, centered in a wide frame, and drops columns in a narrow one (A11Y-07.5)', async () => {
        const { view, host, sizes } = mount();
        host.style.width = '1800px';
        await view.ready;
        await frames();
        expect(view.terminal.cols).toBe(140);
        const frameBox = host.getBoundingClientRect();
        const gridBox = view.surface.parentElement?.getBoundingClientRect();
        const leftGap = (gridBox?.left ?? 0) - frameBox.left;
        const rightGap = frameBox.right - (gridBox?.right ?? 0);
        expect(Math.abs(leftGap - rightGap)).toBeLessThan(2);
        host.style.width = '400px';
        await frames();
        await frames();
        expect(view.terminal.cols).toBeLessThan(60);
        expect(sizes.at(-1)?.cols).toBe(view.terminal.cols);
    });

    it('reports every size change as just columns and rows, which the daemon accepts (US-1.11.3)', async () => {
        const { view, host, sizes } = mount();
        await view.ready;
        host.style.width = '600px';
        await frames();
        await frames();
        expect(sizes.length).toBeGreaterThan(1);
        for (const size of sizes) {
            expect(Object.keys(size).sort()).toEqual(['cols', 'rows']);
        }
        expect(sizes.at(-1)).toEqual({ cols: view.terminal.cols, rows: view.terminal.rows });
    });

    it('fits the terminal to its host and reports the size', async () => {
        const { view, sizes } = mount();
        await view.ready;
        await frames();
        expect(sizes.at(-1)?.cols).toBeGreaterThan(40);
        expect(sizes.at(-1)?.rows).toBeGreaterThan(10);
    });
});

/** The center of the characters of `part` in the row that holds them. */
function centerOf(view: TerminalView, part: string): { readonly clientX: number; readonly clientY: number } {
    const row = [...view.surface.querySelectorAll<HTMLElement>('[data-row]')].find((element) =>
        element.textContent?.includes(part),
    );
    const text = row?.firstChild;
    if (!(text instanceof Text)) {
        throw new Error(`no row holds ${part}`);
    }
    const range = document.createRange();
    const start = text.data.indexOf(part);
    range.setStart(text, start);
    range.setEnd(text, start + part.length);
    const box = range.getBoundingClientRect();
    return { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
}

describe('TerminalView: links (US-1.12.3)', () => {
    function linkHarness(isMac: boolean) {
        const opened: TerminalLink[] = [];
        const harness = mount({ isMac, onLink: (link) => opened.push(link) });
        return { ...harness, opened };
    }

    function click(view: TerminalView, part: string, init: MouseEventInit): MouseEvent {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...centerOf(view, part), ...init });
        view.surface.dispatchEvent(event);
        return event;
    }

    it('opens the URL under a Command+click, and leaves a plain click to the text', async () => {
        const { view, opened } = linkHarness(true);
        await written(view, 'docs at https://example.com/docs today');
        expect(click(view, 'example', {}).defaultPrevented).toBe(false);
        expect(click(view, 'today', { metaKey: true }).defaultPrevented).toBe(false);
        expect(opened).toEqual([]);
        expect(click(view, 'example', { metaKey: true }).defaultPrevented).toBe(true);
        expect(opened).toEqual([{ text: 'https://example.com/docs', target: 'https://example.com/docs' }]);
    });

    it('uses Control+click off macOS', async () => {
        const { view, opened } = linkHarness(false);
        await written(view, 'https://example.com');
        click(view, 'example', { metaKey: true });
        click(view, 'example', { ctrlKey: true });
        expect(opened.map((link) => link.target)).toEqual(['https://example.com']);
    });

    it('shows the pointer hand over a link while the modifier is held', async () => {
        const { view } = linkHarness(true);
        await written(view, 'see https://example.com');
        const move = (part: string, metaKey: boolean): void => {
            view.surface.dispatchEvent(
                new MouseEvent('mousemove', { bubbles: true, ...centerOf(view, part), metaKey }),
            );
        };
        move('example', true);
        expect(view.surface.style.cursor).toBe('pointer');
        move('example', false);
        expect(view.surface.style.cursor).toBe('');
        move('see', true);
        expect(view.surface.style.cursor).toBe('');
    });

    it('lists the links on the screen', async () => {
        const { view } = linkHarness(true);
        await written(view, 'one https://example.com/1\r\ntwo https://example.com/2');
        expect(view.visibleLinks().map((link) => link.target)).toEqual([
            'https://example.com/1',
            'https://example.com/2',
        ]);
    });
});

function paste(view: TerminalView, text: string, inputType = 'insertFromPaste'): void {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    view.surface.dispatchEvent(
        new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, dataTransfer: data }),
    );
}

describe('TerminalView: paste and copy (US-1.12.1, US-1.12.2, A11Y-04.7)', () => {
    it('asks before pasting more than one line, and sends the text once confirmed', async () => {
        const requests: string[] = [];
        const { view, inputs } = mount({ onPasteRequest: (text) => requests.push(text) });
        await written(view, '');
        paste(view, 'one line');
        paste(view, 'make\nmake install\n');
        expect(inputs).toEqual(['one line']);
        expect(requests).toEqual(['make\nmake install\n']);
        view.paste('make\nmake install\n');
        expect(inputs).toEqual(['one line', 'make\rmake install\r']);
    });

    it.each(['insertFromPaste', 'insertFromDrop'])(
        'keeps the whole text of an %s inside bracketed paste, whatever it holds (SEC-06)',
        async (inputType) => {
            const { view, inputs } = mount({ onPasteRequest: () => undefined });
            await written(view, '\u001b[?2004h');
            paste(view, 'echo hi\u001b[2\u001b[201~01~\r', inputType);
            const sent = inputs.join('');
            expect(sent.indexOf('\u001b[201~')).toBe(sent.length - '\u001b[201~'.length);
            expect(sent).toContain('echo hi');
        },
    );

    it('copies the selection as logical lines, joining soft-wrapped rows', async () => {
        const { view } = mount();
        const long = 'x'.repeat(view.terminal.cols + 10);
        await written(view, `${long}\r\nnext`);
        view.terminal.select(0, 0, view.terminal.cols * 2 + 'next'.length);
        const data = new DataTransfer();
        const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data });
        view.surface.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(data.getData('text/plain')).toBe(`${long}${EOL}next`);
    });
});

describe('TerminalView: copy and cut (US-1.12.1, A11Y-04.7)', () => {
    it('makes Cut copy what Copy does, since a terminal has nothing to cut', async () => {
        const { view } = mount();
        await written(view, 'cut me');
        view.terminal.select(0, 0, 'cut me'.length);
        const data = new DataTransfer();
        const event = new ClipboardEvent('cut', { bubbles: true, cancelable: true, clipboardData: data });
        view.surface.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(data.getData('text/plain')).toBe('cut me');
    });

    it('copies a selection past the cap whole, and reports that the OS sees only part of it', async () => {
        const notices: unknown[] = [];
        const { view } = mount({ onNotice: (notice) => notices.push(notice) });
        const lines = SELECTION_CAP + 1;
        await written(view, Array.from({ length: lines }, (_, index) => String(index)).join('\r\n'));
        view.terminal.selectAll();
        const data = new DataTransfer();
        view.surface.dispatchEvent(
            new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data }),
        );
        expect(data.getData('text/plain').split(EOL).slice(0, lines)).toEqual(
            Array.from({ length: lines }, (_, index) => String(index)),
        );
        expect(notices).toEqual([{ kind: 'copy-capped', lines: expect.any(Number) }]);
    });

    it('opens the context menu from the pointer, Shift+F10 and the Menu key, saying whether there is a selection', async () => {
        const menus: boolean[] = [];
        const { view, inputs } = mount({ onContextMenu: (canCopy) => menus.push(canCopy) });
        await written(view, 'hello');
        view.surface.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        view.terminal.select(0, 0, 'hello'.length);
        key(view.surface, { key: 'F10', code: 'F10', shiftKey: true });
        key(view.surface, { key: 'ContextMenu', code: 'ContextMenu' });
        expect(menus).toEqual([false, true, true]);
        expect(inputs).toEqual([]);
    });
});

describe('TerminalView: OSC 52 clipboard writes (SEC-06.1)', () => {
    it('passes a write on only while the host allows it, and never answers a read', async () => {
        const writes: string[] = [];
        const allowed = { now: false };
        const { view, inputs } = mount({
            clipboardWrites: () => allowed.now,
            onClipboardWrite: (text) => writes.push(text),
        });
        await written(view, `\u001b]52;c;${btoa('first')}\u0007`);
        allowed.now = true;
        await written(view, `\u001b]52;c;${btoa('second')}\u0007\u001b]52;c;?\u0007`);
        expect(writes).toEqual(['second']);
        expect(inputs).toEqual([]);
    });
});

describe('TerminalView: text size (A11Y-07.4, US-1.11.3)', () => {
    it('grows the terminal font and the text surface together, and fits fewer columns', async () => {
        const { view, sizes } = mount();
        await written(view, 'hello');
        const before = view.terminal.cols;
        view.setFontSize(TERMINAL_FONT_SIZE * 2);
        expect(view.terminal.options.fontSize).toBe(TERMINAL_FONT_SIZE * 2);
        expect(view.surface.style.fontSize).toBe(`${TERMINAL_FONT_SIZE * 2}px`);
        await expect.poll(() => view.terminal.cols).toBeLessThan(before);
        expect(sizes.at(-1)?.cols).toBe(view.terminal.cols);
    });
});

describe('TerminalView: appearance (A11Y-07.6, A11Y-07.8)', () => {
    it('applies line height, extra letter spacing, cursor shape and bar width', async () => {
        const { view } = mount();
        await written(view, 'hello');
        const spacing = view.terminal.options.letterSpacing ?? 0;
        view.setAppearance({
            lineHeight: 1.5,
            letterSpacing: 2,
            cursorStyle: 'bar',
            cursorWidth: 3,
            cursorBlink: false,
        });
        expect(view.terminal.options.lineHeight).toBe(1.5);
        expect(view.terminal.options.letterSpacing).toBe(spacing + 2);
        expect(view.terminal.options.cursorStyle).toBe('bar');
        expect(view.terminal.options.cursorWidth).toBe(3);
    });
});

describe('TerminalView: bell and pinned viewport (A11Y-08.2, A11Y-08.4)', () => {
    it('reports the bell', async () => {
        const notices: unknown[] = [];
        const { view } = mount({ onNotice: (notice) => notices.push(notice) });
        await written(view, 'ding\u0007');
        expect(notices).toEqual([{ kind: 'bell' }]);
    });

    it('keeps a scrolled-back viewport still, shows and reports new output below once, and clears at the bottom', async () => {
        const notices: unknown[] = [];
        const { view, host } = mount({ onNotice: (notice) => notices.push(notice) });
        await written(view, Array.from({ length: 100 }, (_, index) => `line ${index}`).join('\r\n'));
        view.terminal.scrollLines(-10);
        const pinnedAt = view.terminal.buffer.active.viewportY;
        await written(view, '\r\nmore\r\nand more');
        expect(view.terminal.buffer.active.viewportY).toBe(pinnedAt);
        const indicator = host.querySelector<HTMLElement>('[data-output-below]');
        expect(indicator?.hidden).toBe(false);
        expect(indicator?.textContent).toBe('New output below');
        expect(notices).toEqual([{ kind: 'output-below' }]);
        indicator?.click();
        await frames();
        expect(view.terminal.buffer.active.viewportY).toBe(view.terminal.buffer.active.baseY);
        expect(indicator?.hidden).toBe(true);
    });
});

describe('TerminalView: review mode and find (A11Y-03, US-1.13)', () => {
    it('opens review mode over the terminal and returns to it, sending nothing to the process (A11Y-03.1)', async () => {
        const notices: unknown[] = [];
        const { view, inputs } = mount({ onNotice: (notice) => notices.push(notice) });
        await written(view, 'first\r\nsecond\r\n$ ');
        view.toggleReview();
        const review = document.activeElement as HTMLTextAreaElement;
        expect(review.getAttribute('aria-label')).toBe('Review build, devbox-1');
        expect(review.value.startsWith('first\nsecond\n$')).toBe(true);
        await written(view, 'later');
        expect(notices).toEqual([{ kind: 'review-output' }]);
        view.focus();
        expect(document.activeElement).toBe(review);
        view.toggleReview();
        expect(document.activeElement).toBe(view.surface);
        expect(review.isConnected).toBe(false);
        expect(inputs).toEqual([]);
    });

    it('finds matches from the most recent, selects the match, and steps with wrap-around (US-1.13)', async () => {
        const { view } = mount();
        await written(view, 'error one\r\nfine\r\nerror two');
        expect(view.find('error', { caseSensitive: false, regex: false })).toEqual({ index: 1, count: 2 });
        expect(view.terminal.getSelection()).toBe('error');
        expect(view.terminal.getSelectionPosition()?.start.y).toBe(2);
        expect(view.findStep('previous')).toEqual({ index: 0, count: 2 });
        expect(view.terminal.getSelectionPosition()?.start.y).toBe(0);
        expect(view.findStep('previous')).toEqual({ index: 1, count: 2 });
        expect(view.find('(', { caseSensitive: false, regex: true })).toBe('invalid');
        view.endFind();
        expect(view.terminal.hasSelection()).toBe(false);
    });

    it('moves the review caret to the match in review mode (A11Y-03.6)', async () => {
        const { view } = mount();
        await written(view, 'alpha\r\nbeta\r\ngamma');
        view.toggleReview();
        view.find('beta', { caseSensitive: false, regex: false });
        const review = document.activeElement as HTMLTextAreaElement;
        expect(review.value.slice(review.selectionStart, review.selectionEnd)).toBe('beta');
    });
});

describe('TerminalView: selecting in review mode (A11Y-03.8, A11Y-04.7)', () => {
    it('copies a selection longer than its page whole, also after output dropped the oldest lines', async () => {
        const notices: unknown[] = [];
        const { view } = mount({ scrollback: 1_500, onNotice: (notice) => notices.push(notice) });
        const numbered = (from: number, to: number): string =>
            Array.from({ length: to - from }, (_, index) => `line ${from + index}`).join('\r\n');
        await written(view, numbered(0, 1_400));
        view.toggleReview();
        const review = document.activeElement as HTMLTextAreaElement;
        view.find('line 900', { caseSensitive: false, regex: false });
        review.setSelectionRange(review.selectionStart, review.selectionStart);
        await written(view, `\r\n${numbered(1_400, 2_000)}`);
        key(review, { key: 'End', ctrlKey: true, shiftKey: true });
        const data = new DataTransfer();
        review.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data }));
        expect(data.getData('text/plain')).toBe(numbered(900, 2_000).replaceAll('\r\n', EOL));
        expect(notices).toEqual([{ kind: 'review-output' }, { kind: 'copy-capped', lines: 1_100, seen: 500 }]);
    });
});

/** A terminal at a prompt whose output is spoken into `spoken`, and whose notices go to `notices`. */
async function speaking() {
    const spoken: string[] = [];
    const notices: string[] = [];
    const harness = mount({
        onNotice: ({ kind }) => notices.push(kind),
        speech: {
            enabled: () => true,
            speak: (text) => spoken.push(text),
            cancel: () => undefined,
            floodThreshold: () => 20,
            summary: (lines) => `${lines} lines of output`,
        },
    });
    await written(harness.view, '$ ');
    await settled();
    return { ...harness, spoken, notices };
}

describe('TerminalView: output while review mode is open (A11Y-03.5)', () => {
    it('is never spoken, not even after it closes, but noticed once; what comes after is spoken again', async () => {
        const { view, spoken, notices } = await speaking();
        view.toggleReview();
        await written(view, 'compiling a.c\r\n');
        await settled();
        await written(view, 'compiling b.c\r\n');
        view.toggleReview();
        await settled();
        expect(spoken).toEqual([]);
        expect(notices).toEqual(['review-output']);
        await written(view, 'done\r\n');
        await settled();
        expect(spoken).toEqual(['done']);
    });

    it('is not summed up either, after a flood', async () => {
        const { view, spoken } = await speaking();
        view.toggleReview();
        await written(view, 'line\r\n'.repeat(200));
        await settled();
        await settled();
        expect(spoken).toEqual([]);
    });

    it('drops what was still to be spoken as it opens, which would talk over the reading', async () => {
        const { view, spoken } = await speaking();
        // At once, as output is spoken 100 ms after it settles, which two frames can take on a slow machine.
        await view.write(new TextEncoder().encode('compiling a.c\r\n'));
        view.toggleReview();
        await settled();
        view.toggleReview();
        await settled();
        expect(spoken).toEqual([]);
    });

    it('has a scrolled-back terminal say that output is below only once review mode closes (A11Y-08.4)', async () => {
        const { view, notices } = await speaking();
        await written(view, 'line\r\n'.repeat(100));
        view.terminal.scrollLines(-10);
        view.toggleReview();
        await written(view, 'more\r\n');
        await written(view, 'and more\r\n');
        expect(notices).toEqual(['review-output']);
        view.toggleReview();
        expect(notices).toEqual(['review-output', 'output-below']);
    });
});

describe('TerminalView: what a command or find selects (US-1.13, US-5.2.1)', () => {
    it('shows the OS a match, or a command’s output, selected again after a click cleared it (A11Y-04.1)', async () => {
        const { view } = mount();
        await written(
            view,
            '\u001b]133;A\u0007$ \u001b]133;B\u0007ls\r\n\u001b]133;C\u0007one\r\n\u001b]133;D;0\u0007\u001b]133;A\u0007$ ',
        );
        view.surface.focus();
        const select = [
            () => view.selectLastCommandOutput(),
            () => view.find('one', { caseSensitive: false, regex: false }),
        ];
        for (const again of [...select, ...select]) {
            again();
            await frames();
            expect(getSelection()?.toString()).toBe('one');
            getSelection()?.collapse(view.surface.children[0]?.firstChild as Text, 1);
            await frames();
            expect(view.terminal.hasSelection()).toBe(false);
            again();
            await frames();
            expect(getSelection()?.toString()).toBe('one');
        }
    });
});

describe('TerminalView: a lost connection (US-1.14.2)', () => {
    it('refuses input without buffering it, shows and reports why, and names itself disconnected', async () => {
        const notices: unknown[] = [];
        const { view, host, inputs } = mount({ onNotice: (notice) => notices.push(notice) });
        await written(view, '$ ');
        view.setConnection('disconnected');
        expect(view.surface.getAttribute('aria-label')).toBe('build, devbox-1, disconnected');
        view.surface.focus();
        beforeInput(view.surface, 'insertText', 'ls');
        key(view.surface, { key: 'Enter', code: 'Enter' });
        expect(inputs).toEqual([]);
        const refused = host.querySelector<HTMLElement>('[data-input-refused]');
        expect(refused?.hidden).toBe(false);
        expect(refused?.textContent).toBe('Disconnected — input not sent');
        expect(notices).toEqual([
            { kind: 'input-refused', reason: 'disconnected' },
            { kind: 'input-refused', reason: 'disconnected' },
        ]);
        view.setConnection('connected');
        expect(refused?.hidden).toBe(true);
        expect(view.surface.getAttribute('aria-label')).toBe('build, devbox-1');
        beforeInput(view.surface, 'insertText', 'ls');
        expect(inputs).toEqual(['ls']);
    });

    it('reports typing its session could not take, and a refusal the connection sends back', async () => {
        const notices: unknown[] = [];
        const { view, host } = mount({ onInput: () => false, onNotice: (notice) => notices.push(notice) });
        await written(view, '$ ');
        view.surface.focus();
        beforeInput(view.surface, 'insertText', 'ls');
        const refused = host.querySelector<HTMLElement>('[data-input-refused]');
        expect(refused?.hidden).toBe(false);
        expect(refused?.textContent).toBe('Session still opening — input not sent');
        view.refuseInput('disconnected');
        expect(refused?.textContent).toBe('Disconnected — input not sent');
        expect(notices).toEqual([
            { kind: 'input-refused', reason: 'opening' },
            { kind: 'input-refused', reason: 'disconnected' },
        ]);
    });
});

describe('TerminalView: reconnecting and replays (US-2.2.2, D-04, D-45)', () => {
    it('names itself reconnecting, and says typing is not sent while its host reconnects', async () => {
        const notices: unknown[] = [];
        const { view, host, inputs } = mount({ onNotice: (notice) => notices.push(notice) });
        await written(view, '$ ');
        view.setConnection('reconnecting');
        expect(view.surface.getAttribute('aria-label')).toBe('build, devbox-1, reconnecting');
        view.surface.focus();
        beforeInput(view.surface, 'insertText', 'ls');
        expect(inputs).toEqual([]);
        expect(host.querySelector<HTMLElement>('[data-input-refused]')?.textContent).toBe(
            'Reconnecting — input not sent',
        );
        expect(notices).toEqual([{ kind: 'input-refused', reason: 'reconnecting' }]);
    });

    it('adds the output missed to the buffer for a delta, keeping review mode open, and speaks none of it', async () => {
        const spoken: string[] = [];
        const speech = {
            enabled: () => true,
            speak: (text: string) => spoken.push(text),
            cancel: () => undefined,
            floodThreshold: () => 20,
            summary: (lines: number) => `${lines} lines`,
        };
        const { view } = mount({ speech });
        await written(view, 'before\r\n$ ');
        await settled();
        view.toggleReview();
        view.beginReplay('delta');
        await written(view, 'missed\r\n$ ');
        view.endReplay();
        await settled();
        expect(view.reviewOpen).toBe(true);
        expect(bufferText(view.terminal).lines.slice(0, 3)).toEqual(['before', '$ missed', '$']);
        view.toggleReview();
        await written(view, 'live\r\n$ ');
        await settled();
        expect(spoken).toEqual(['live\n$']);
    });

    it('replaces the buffer for a snapshot or a resync, ending a search', async () => {
        const { view } = mount();
        await written(view, 'old line\r\n$ ');
        view.find('old', { caseSensitive: false, regex: false });
        view.beginReplay('replace');
        expect(view.terminal.hasSelection()).toBe(false);
        await written(view, 'new screen\r\n$ ');
        expect(bufferText(view.terminal).lines.slice(0, 2)).toEqual(['new screen', '$']);
    });
});

describe('TerminalView: commands shell integration marks (US-5.2)', () => {
    const A = '\u001b]133;A\u0007';
    const C = '\u001b]133;C\u0007';
    const ended = (code: number): string => `\u001b]133;D;${code}\u0007`;

    it('reports a live command’s end, not one a replay rebuilds, and keeps the replayed commands for moves', async () => {
        const notices: unknown[] = [];
        const { view } = mount({ onNotice: (notice) => notices.push(notice) });
        view.beginReplay('replace');
        await written(view, `${A}$ make\r\n${C}x\r\n${ended(1)}${A}$ `);
        view.endReplay();
        await view.parsed();
        await frames();
        await written(view, `ls\r\n${C}y\r\n${ended(0)}${A}$ `);
        expect(notices.filter((notice) => (notice as { kind: string }).kind === 'command-finished')).toEqual([
            { kind: 'command-finished', exitCode: 0 },
        ]);
        expect(view.commandStep('previous')).toMatchObject({ kind: 'moved', line: '$ ls' });
        expect(view.commandStep('previous')).toMatchObject({ kind: 'moved', line: '$ make', exitCode: 1 });
        expect(view.lastCommandOutput()).toEqual({ kind: 'output', text: 'y', lines: 1 });
    });

    it('forgets the commands when the session restarts its screen', async () => {
        const { view } = mount();
        await written(view, `${A}$ make\r\n${C}x\r\n${ended(1)}${A}$ `);
        view.restart();
        expect(view.commandStep('previous')).toEqual({ kind: 'unavailable', reason: 'none' });
    });
});

describe('TerminalView: another client took the session (P-27)', () => {
    it('says typing is not sent while another client has the session, until it attaches again (P-27)', async () => {
        const notices: unknown[] = [];
        const { view, host, inputs } = mount({ onNotice: (notice) => notices.push(notice) });
        await written(view, '$ ');
        view.displace();
        view.surface.focus();
        beforeInput(view.surface, 'insertText', 'ls');
        expect(inputs).toEqual([]);
        const refused = host.querySelector<HTMLElement>('[data-input-refused]');
        expect(refused?.textContent).toBe('Opened on another client — input not sent');
        expect(notices).toEqual([{ kind: 'input-refused', reason: 'elsewhere' }]);
        view.newStream();
        expect(refused?.hidden).toBe(true);
        beforeInput(view.surface, 'insertText', 'ls');
        expect(inputs).toEqual(['ls']);
    });

    it('keeps saying another client has the session across a reconnect', async () => {
        const { view, host, inputs } = mount();
        await written(view, '$ ');
        view.displace();
        view.setConnection('reconnecting');
        view.setConnection('connected');
        const refused = host.querySelector<HTMLElement>('[data-input-refused]');
        expect([refused?.hidden, refused?.textContent]).toEqual([false, 'Opened on another client — input not sent']);
        view.surface.focus();
        beforeInput(view.surface, 'insertText', 'ls');
        expect(inputs).toEqual([]);
    });
});

describe('TerminalView: a shared session’s size (US-2.6.2, P-31)', () => {
    const description = (view: TerminalView): string =>
        (view.surface.getAttribute('aria-describedby') ?? '')
            .split(' ')
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ');

    it('shows the session at the size another client set, says so, and takes the size back on focus', async () => {
        const notices: unknown[] = [];
        const { view, sizes } = mount({ onNotice: (notice) => notices.push(notice) });
        await view.ready;
        const fitted = sizes.at(-1);
        view.setSessionSize({ cols: 40, rows: 10 });
        expect([view.terminal.cols, view.terminal.rows]).toEqual([40, 10]);
        expect(sizes.at(-1)).toEqual(fitted);
        expect(description(view)).toContain('Size set by another client.');
        expect(notices).toEqual([{ kind: 'size', setElsewhere: true }]);
        view.surface.focus();
        expect([view.terminal.cols, view.terminal.rows]).toEqual([fitted?.cols, fitted?.rows]);
        expect(sizes.at(-1)).toEqual(fitted);
        expect(sizes).toHaveLength(2);
        expect(description(view)).not.toContain('Size set by another client.');
        expect(notices.at(-1)).toEqual({ kind: 'size', setElsewhere: false });
    });

    it('takes the size back when the user types, and keeps the note with hints off', async () => {
        const { view, sizes, inputs } = mount();
        await view.ready;
        view.setHints(false);
        view.setSessionSize({ cols: 40, rows: 10 });
        expect(description(view)).toBe('Size set by another client.');
        view.surface.blur();
        beforeInput(view.surface, 'insertText', 'ls');
        expect(inputs).toEqual(['ls']);
        expect(view.terminal.cols).not.toBe(40);
        expect(sizes).toHaveLength(2);
        expect(view.surface.hasAttribute('aria-describedby')).toBe(false);
    });

    it('keeps its own size when the daemon reports the size it asked for', async () => {
        const { view, sizes } = mount();
        await view.ready;
        const fitted = sizes.at(-1);
        if (fitted !== undefined) {
            view.setSessionSize(fitted);
        }
        expect([view.terminal.cols, view.terminal.rows]).toEqual([fitted?.cols, fitted?.rows]);
        expect(view.surface.getAttribute('aria-describedby')).not.toBeNull();
    });
});

describe('TerminalView: settings (A11Y-01.2, A11Y-04, NFR-10)', () => {
    it('drops the shortcut hint when hints are off, enforces the contrast set, and keeps the scrollback set', async () => {
        const { view } = mount({ scrollback: 50_000 });
        await view.ready;
        const hint = view.surface.getAttribute('aria-describedby');
        expect(hint).not.toBeNull();
        view.setHints(false);
        expect(view.surface.hasAttribute('aria-describedby')).toBe(false);
        view.setHints(true);
        expect(view.surface.getAttribute('aria-describedby')).toBe(hint);
        view.setMinimumContrast(7);
        expect(view.terminal.options.minimumContrastRatio).toBe(7);
        expect(view.terminal.options.scrollback).toBe(50_000);
    });
});
