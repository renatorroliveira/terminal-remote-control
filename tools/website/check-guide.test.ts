import { describe, expect, it } from 'vitest';
import { readPage } from '../user-docs/pages';
import { guideProblems, outline } from './check-guide';

const BODY = "1. One & `a < b`\n\n2. **Two**\n\nSee [the first](_index.md), it's short.\n";
const SITE =
    '<h1>Hosts</h1><div class="prose"><ol><li><p>One &amp; <code>a &lt; b</code></p></li>' +
    '<li><p><strong>Two</strong></p></li></ol><p>See <a href="/guide/">the first</a>, it&#39;s short.</p></div><nav></nav>';

function problems(html: string, path = 'how-to/hosts.md'): readonly string[] {
    const page = readPage(path, `---\ntitle: 'Hosts'\ndescription: 'About hosts.'\nweight: 1\n---\n\n${BODY}`);
    const file = 'guide/how-to/hosts/index.html';
    return guideProblems([page], {
        base: 'https://example.com/',
        pages: new Map([[file, html]]),
        files: new Set([file]),
    });
}

describe('guideProblems: the website says what the guide’s other forms say (P-151)', () => {
    it('finds no difference in the same page', () => {
        expect(problems(SITE)).toEqual([]);
    });

    it.each([
        ['a list in two', SITE.replace('</li><li>', '</li></ol><ol><li>'), /<\/ol>/],
        ['other text', SITE.replace('short', 'long'), /it's long/],
        ['another element', SITE.replace('strong>', 'em>'), /<em>/],
        ['less text', SITE.replace(/<p>See.*<\/p>/, ''), /website shows "<\/ol>"/],
    ])('finds %s', (_what, html, difference) => {
        expect(problems(html).join('\n')).toMatch(difference);
    });

    it('finds a page that the website lacks', () => {
        expect(problems(SITE, '_index.md')).toEqual(['guide/index.html: the website lacks this page of the guide']);
    });

    it('reads headings with their ids, and takes any run of spaces as one', () => {
        expect(outline('<h2 class="a" id="b">C\n  d</h2>')).toEqual(['<h2 id="b">', 'C d']);
    });

    it('keeps the lines and the indentation of code, and tells where bold text ends', () => {
        const code = ['<pre>', '<code>', 'a\n    b', '</code>', '</pre>'];
        expect(outline('<pre><code class="language-sh">a\n    b\n</code></pre>')).toEqual(code);
        expect(outline('<strong>a <code>b</code></strong> c')).not.toEqual(
            outline('<strong>a <code>b</code> c</strong>'),
        );
    });
});
