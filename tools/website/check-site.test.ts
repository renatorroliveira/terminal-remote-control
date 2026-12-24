import { describe, expect, it } from 'vitest';
import { pageProblems, type Site } from './check-site';

const BASE = 'https://example.com/app/';
const DESCRIPTION = 'A description that is long enough to say what a page is about in a search result.';

function page(body: string, head = ''): string {
    return (
        '<!doctype html><html lang="en"><head><title>A page</title>' +
        `<meta name="description" content="${DESCRIPTION}"><link rel="canonical" href="${BASE}a/">` +
        '<meta property="og:type" content="article"><meta property="og:title" content="A">' +
        '<meta property="og:description" content="B"><meta property="og:url" content="C">' +
        '<meta property="og:site_name" content="D"><meta property="og:image" content="https://example.com/app/icon.svg">' +
        '<meta property="og:image:alt" content="F"><meta name="twitter:card" content="summary_large_image">' +
        '<meta name="twitter:image" content="https://example.com/app/icon.svg"><script type="application/ld+json">{"@graph":[{}]}</script>' +
        `${head}</head><body><h1 id="top">A</h1>${body}</body></html>`
    );
}

function problems(html: string): readonly string[] {
    const site: Site = {
        base: BASE,
        pages: new Map([
            ['a/index.html', html],
            ['b/index.html', '<h2 id="there">B</h2>'],
        ]),
        files: new Set(['a/index.html', 'b/index.html', 'icon.svg', 'site.css']),
    };
    return pageProblems('a/index.html', html, site);
}

describe('pageProblems: what keeps the website from being published (US-8.1)', () => {
    it('finds nothing wrong with a whole page', () => {
        const body =
            '<h2 id="x">X</h2><a href="/app/b/#there">b</a> <a href="#x">x</a> <a href="https://other.example">o</a>';
        const image = '<img src="/app/icon.svg" alt width="1" height="1">';
        expect(problems(page(body + image, '<link rel="stylesheet" href="/app/site.css">'))).toEqual([]);
    });

    it.each([
        ['a link to no page', '<a href="/app/c/">c</a>', /leads nowhere/],
        ['a link to no heading', '<a href="/app/b/#gone">b</a>', /names no heading/],
        ['a link out of the site’s folder', '<a href="/b/">b</a>', /leaves the site's folder/],
        ['a second first-level heading', '<h1>B</h1>', /2 first-level headings/],
        ['a skipped heading level', '<h3>C</h3>', /skips a level/],
        ['a repeated id', '<p id="top">x</p>', /repeats the id top/],
        ['a picture without a text alternative', '<img src="/app/icon.svg" width="1" height="1">', /alternative text/],
        [
            'something loaded from another site',
            '<img src="https://cdn.example/x.png" alt="" width="1" height="1">',
            /it loads/,
        ],
        ['an inline style', '<p style="color:red">x</p>', /inline style/],
        ['an inline script', '<script>alert(1)</script>', /inline script/],
        ['an inline module', '<script type="module">alert(1)</script>', /inline script/],
        ['an inline handler', '<p onclick="go()">x</p>', /inline script/],
        ['a link that runs a script', '<a href="javascript:go()">x</a>', /inline script/],
    ])('finds %s', (_what, body, problem) => {
        expect(problems(page(body)).join('\n')).toMatch(problem);
    });

    it('finds missing tags for search and previews', () => {
        const bare = page('')
            .replace(/<meta property="og:image" [^>]*>/, '')
            .replace(BASE, 'https://example.com/');
        expect(problems(bare)).toEqual(['it lacks og:image', 'its canonical address is https://example.com/a/']);
        expect(problems(page('').replace(/icon.svg/, 'gone.png'))).toEqual([
            `it loads ${BASE}gone.png, which the site does not have`,
        ]);
        expect(problems(page('').replace(DESCRIPTION, 'Short.'))).toEqual(['its description has 6 characters']);
    });
});
