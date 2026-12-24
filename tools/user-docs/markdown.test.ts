import { describe, expect, it } from 'vitest';
import { renderHtml, renderPage } from './html';
import { parseInline, parseMarkdown, plainText } from './markdown';

function html(markdown: string): string {
    return renderHtml(parseMarkdown(markdown), (target) => target);
}

describe('parseMarkdown and renderHtml: the subset the user guide uses (A11Y-10.4)', () => {
    it('gives headings the ids GitHub gives them, and joins a paragraph’s lines', () => {
        expect(html("## What's not there yet\n\nOne\nline <host>.")).toBe(
            '<h2 id="whats-not-there-yet">What\'s not there yet</h2>\n<p>One line &lt;host&gt;.</p>',
        );
        expect(html('## Same\n\n## Same')).toBe('<h2 id="same">Same</h2>\n<h2 id="same-1">Same</h2>');
    });

    it('renders code, bold and links, code inside a link’s label included', () => {
        expect(html('**Bold** `a<b>` [x](#x), [`ls`](y.md) and [y](https://y.example/a?b=1&c=2).')).toBe(
            '<p><strong>Bold</strong> <code>a&lt;b&gt;</code> <a href="#x">x</a>, ' +
                '<a href="y.md"><code>ls</code></a> and <a href="https://y.example/a?b=1&amp;c=2">y</a>.</p>',
        );
        expect(plainText(parseInline('**Bold** `code` [label](x)'))).toBe('Bold code label');
    });

    it('leaves out the comments around generated tables', () => {
        expect(html('One.\n\n<!-- shortcuts:start -->\n\nTwo.')).toBe('<p>One.</p>\n<p>Two.</p>');
    });

    it('nests lists, keeps continued lines in their item, and holds code blocks inside items', () => {
        const markdown = [
            '1. First',
            '   continued.',
            '2. Second:',
            '',
            '    ```sh',
            '    echo <hi>',
            '    ```',
            '',
            '- **A.** one',
            '    - nested',
        ].join('\n');
        expect(html(markdown)).toBe(
            [
                '<ol>',
                '<li><p>First continued.</p></li>',
                '<li><p>Second:</p>\n<pre><code class="language-sh">echo &lt;hi&gt;</code></pre></li>',
                '</ol>',
                '<ul>',
                '<li><strong>A.</strong> one\n<ul>\n<li>nested</li>\n</ul></li>',
                '</ul>',
            ].join('\n'),
        );
    });

    it('keeps one list where blank lines part its items, whose text is then paragraphs, as Hugo does', () => {
        expect(html('1. One\n\n2. Two\n    - a\n\n    - b\n\nAfter.')).toBe(
            [
                '<ol>',
                '<li><p>One</p></li>',
                '<li><p>Two</p>\n<ul>\n<li><p>a</p></li>\n<li><p>b</p></li>\n</ul></li>',
                '</ol>\n<p>After.</p>',
            ].join('\n'),
        );
        expect(html('- One\n    1. a\n\n        ```sh\n        b\n        ```\n\n- Two')).toContain(
            '<li><p>Two</p></li>',
        );
        expect(html('- One\n- Two\n\n1. Three')).toBe(
            '<ul>\n<li>One</li>\n<li>Two</li>\n</ul>\n<ol>\n<li>Three</li>\n</ol>',
        );
    });

    it('refuses a numbered list that starts elsewhere, such as a wrapped line that starts with a year', () => {
        expect(() => html('It shipped in\n2024. Then')).toThrow(/starts at 1/);
    });

    it('renders tables with column headers, whose cells name their columns for a narrow window', () => {
        expect(html('| Action | Keys |\n| ------ | ---- |\n| Copy   | `Cmd-C` |')).toBe(
            [
                '<table role="table">',
                '<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Action</th>' +
                    '<th scope="col" role="columnheader">Keys</th></tr></thead>',
                '<tbody role="rowgroup">',
                '<tr role="row"><td role="cell" data-column="Action">Copy</td>' +
                    '<td role="cell" data-column="Keys"><code>Cmd-C</code></td></tr>',
                '</tbody>',
                '</table>',
            ].join('\n'),
        );
    });
});

describe('renderPage: a whole accessible page', () => {
    it('has a title, its language and a main landmark', () => {
        const page = renderPage({
            title: 'A guide',
            stylesheet: 'guide.css',
            blocks: parseMarkdown('# A guide\n\nText.'),
            resolve: (target) => target,
        });
        expect(page).toContain('<html lang="en">');
        expect(page).toContain('<title>A guide</title>');
        expect(page).toContain('<link rel="stylesheet" href="guide.css">');
        expect(page).toContain('<main>\n<h1 id="a-guide">A guide</h1>\n<p>Text.</p>\n</main>');
    });
});
