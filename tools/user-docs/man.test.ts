import { describe, expect, it } from 'vitest';
import { manPages } from './man';
import { parseMarkdown } from './markdown';
import { readPage } from './pages';
import { type ManPage, renderMan } from './roff';

function man(markdown: string, page: Partial<ManPage> = {}): string {
    return renderMan({
        name: 'trc-test',
        section: 7,
        summary: 'A test',
        source: 'TRC 1.0.0',
        blocks: parseMarkdown(markdown),
        seeAlso: ['other(7)'],
        reference: (target) => (target.endsWith('.md') ? 'other(7)' : target),
        ...page,
    });
}

describe('renderMan: a page in the man macros (P-153)', () => {
    it('has the header, the name with its one line, and the other pages', () => {
        const page = man('Text.');
        expect(page).toContain('.TH "TRC-TEST" "7" "" "TRC 1.0.0" "User guide"\n.SH NAME\ntrc\\-test \\- A test\n');
        expect(page).toContain('.SH DESCRIPTION\nText.\n.SH SEE ALSO\n\\fBother\\fR(7)\n');
        expect(page.indexOf('.nr HY 0')).toBeLessThan(page.indexOf('.TH'));
    });

    it('starts no line of text with a request, and escapes what roff would change', () => {
        const page = man(
            "Text.\n\n`.trc` is a folder.\n\n'quoted' C:\\Users and déjà.\n\n```sh\n.hidden --flag '~'\n```",
        );
        expect(page).toContain('\\fB.trc\\fR is a folder.');
        expect(page).toContain("\\&'quoted' C:\\eUsers and d\\[u00E9]j\\[u00E0].");
        expect(page).toContain('\\&.hidden \\-\\-flag \\(aq\\(ti\\(aq');
    });

    it('turns a table into a list, each cell after its column’s name', () => {
        const page = man('| Action | macOS | Linux |\n| --- | --- | --- |\n| Find | Command-F | Ctrl+Shift+F |');
        expect(page).toContain('.TP\n\\fBFind\\fR\nmacOS: Command-F\n.br\nLinux: Ctrl+Shift+F\n');
        expect(man('| Key | Use |\n| --- | --- |\n| F2 | Rename |')).toContain('.TP\n\\fBF2\\fR\nRename\n');
    });

    it('numbers steps, nests lists and names where a link leads', () => {
        const page = man('1. One\n2. Two:\n\n    - inner\n\n[Hosts](hosts.md), [the site](https://example.com/a-b).');
        expect(page).toContain('.IP "1." 4\nOne\n.IP "2." 4\nTwo:\n.RS 4\n.IP "\\(bu" 4\ninner\n.RE\n');
        expect(page).toContain('Hosts (\\fBother\\fR(7)), the site (https://example.com/a\\-b).');
    });
});

describe('manPages: the whole guide', () => {
    const front = (title: string, weight: number): string =>
        `---\ntitle: '${title}'\ndescription: 'About ${title}.'\nweight: ${weight}\n---\n\nSee [the first](_index.md).\n`;
    const pages = ['_index.md', 'hosts.md', 'command-line.md'].map((path, index) =>
        readPage(path, front(path.replace('.md', ''), index)),
    );

    it('names the pages after the package, and makes the command’s one of section 1', () => {
        const files = manPages('1.2.3', pages);
        expect(files.map((file) => file.path)).toEqual([
            'man7/terminal-remote-control.7',
            'man7/terminal-remote-control-hosts.7',
            'man1/terminal-remote-control-desktop.1',
        ]);
        expect(files[2]?.text).toContain('.SH SYNOPSIS\n\\fBterminal\\-remote\\-control\\-desktop');
        expect(files[1]?.text).toContain('Terminal Remote Control 1.2.3');
        expect(files[1]?.text).toContain('See the first (\\fBterminal\\-remote\\-control\\fR(7)).');
    });

    it('lists every page in the first one', () => {
        const first = manPages('1.2.3', pages)[0]?.text ?? '';
        expect(first).toContain('.TP\n\\fBterminal-remote-control-hosts(7)\\fR\nAbout hosts.');
    });
});
