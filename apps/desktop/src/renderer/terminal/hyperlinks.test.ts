import { Terminal } from '@xterm/xterm';
import { afterEach, describe, expect, it } from 'vitest';
import { TerminalLinks } from './hyperlinks';
import type { PathStyle } from './link-detector';

const disposables: { dispose(): void }[] = [];

afterEach(() => {
    for (const disposable of disposables.splice(0)) {
        disposable.dispose();
    }
});

function setUp(cols = 40, paths?: PathStyle) {
    const terminal = new Terminal({ cols, rows: 6, scrollback: 100, allowProposedApi: true });
    const activated: string[] = [];
    const links = new TerminalLinks(terminal, (link) => activated.push(link.target), undefined, paths);
    disposables.push(links, terminal);
    const write = (text: string): Promise<void> => new Promise((resolve) => terminal.write(text, resolve));
    return { terminal, links, write, activated };
}

const osc8 = (target: string, text: string): string => `\u001b]8;;${target}\u001b\\${text}\u001b]8;;\u001b\\`;

describe('TerminalLinks: the link under a cell (US-1.12.3)', () => {
    it('finds a detected URL at any of its cells, and nothing beside it', async () => {
        const { links, write } = setUp();
        const line = 'go to https://example.com/docs now';
        await write(line);
        const first = line.indexOf('https');
        const last = first + 'https://example.com/docs'.length - 1;
        expect(links.linkAt(0, first)).toEqual({
            text: 'https://example.com/docs',
            target: 'https://example.com/docs',
        });
        expect(links.linkAt(0, last)?.target).toBe('https://example.com/docs');
        expect(links.linkAt(0, first - 1)).toBeUndefined();
        expect(links.linkAt(0, last + 1)).toBeUndefined();
    });

    it('finds a URL that wraps onto the next row', async () => {
        const { links, write } = setUp(20);
        await write('x https://example.com/a/long/path');
        expect(links.linkAt(1, 0)?.target).toBe('https://example.com/a/long/path');
    });

    it('counts a wide character before the URL as two columns', async () => {
        const { links, write } = setUp();
        const wide = '日本';
        await write(`${wide} https://example.com`);
        const urlColumn = [...wide].length * 2 + ' '.length;
        expect(links.linkAt(0, urlColumn)?.target).toBe('https://example.com');
        expect(links.linkAt(0, urlColumn - 1)).toBeUndefined();
    });

    it('finds an OSC 8 hyperlink by its text, with the target its text may hide', async () => {
        const { links, write } = setUp();
        const before = 'see ';
        const text = 'the docs';
        await write(`${before}${osc8('https://example.com/real', text)} today`);
        const end = before.length + text.length;
        expect(links.linkAt(0, before.length)).toEqual({ text, target: 'https://example.com/real' });
        expect(links.linkAt(0, end - 1)?.target).toBe('https://example.com/real');
        expect(links.linkAt(0, end)).toBeUndefined();
    });

    it('lists the links on the screen once each, hyperlinks first', async () => {
        const { links, write } = setUp();
        await write(`${osc8('file:///tmp/a.txt', 'a.txt')} https://example.com\r\nhttps://example.com again`);
        expect(links.visible()).toEqual([
            { text: 'a.txt', target: 'file:///tmp/a.txt' },
            { text: 'https://example.com', target: 'https://example.com' },
        ]);
    });

    it('finds and lists This computer’s file paths by the text they show, opening their file URL (US-1.12.3)', async () => {
        const { links, write } = setUp(40, 'windows');
        const path = 'D:\\Projects\\notes.txt';
        await write(`edit ${path} now`);
        const link = { text: path, target: 'file:///D:/Projects/notes.txt' };
        expect(links.linkAt(0, 'edit '.length)).toEqual(link);
        expect(links.visible()).toEqual([link]);
        const remote = setUp(40);
        await remote.write(`edit ${path} now`);
        expect(remote.links.visible()).toEqual([]);
    });

    it('forgets hyperlinks of a full-screen program when it exits', async () => {
        const { links, write } = setUp();
        await write(`\u001b[?1049h${osc8('https://example.com/tui', 'tui')}`);
        expect(links.linkAt(0, 0)?.target).toBe('https://example.com/tui');
        await write('\u001b[?1049l');
        expect(links.linkAt(0, 0)).toBeUndefined();
    });
});

describe('TerminalLinks: untrusted hyperlinks (SEC-06.4)', () => {
    it('ignores a hyperlink whose target hides its direction or is longer than the app opens', async () => {
        const { links, write } = setUp();
        await write(osc8('https://good.example\u202elave/moc.live//:sptth', 'one'));
        await write(osc8(`https://example.com/${'a'.repeat(9_000)}`, 'two'));
        expect(links.visible()).toEqual([]);
        expect(links.linkAt(0, 0)).toBeUndefined();
    });

    it('opens through xterm’s own OSC 8 path only a target it would list', () => {
        const { terminal, activated } = setUp();
        const click = { metaKey: true } as MouseEvent;
        const range = { start: { x: 1, y: 1 }, end: { x: 1, y: 1 } };
        terminal.options.linkHandler?.activate(click, 'https://good.example\u202elave/moc', range);
        terminal.options.linkHandler?.activate(click, `https://example.com/${'a'.repeat(9_000)}`, range);
        terminal.options.linkHandler?.activate(click, 'https://example.com/ok', range);
        expect(activated).toEqual(['https://example.com/ok']);
    });

    it('lists a hyperlink’s text without control or bidirectional formatting characters', async () => {
        const { links, write } = setUp();
        await write(osc8('https://example.com', 'a\u202eb\u2066c'));
        expect(links.visible()).toEqual([{ text: 'abc', target: 'https://example.com' }]);
    });
});
