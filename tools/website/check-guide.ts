import { renderHtml } from '../user-docs/html.ts';
import type { GuidePage } from '../user-docs/pages.ts';
import type { Site } from './check-site.ts';

const CONTENT = /<div class="prose">([\s\S]*?)<\/div>/;
/** An element's start or end, or the text up to the next one. */
const PART = /<([a-z][a-z0-9]*)([^>]*)>|<\/[a-z0-9]+>|([^<]+)/g;
const TOLD_END = /^<\/(?:ol|ul|table|pre|code|strong|em|a)>$/;
const ENTITIES: Readonly<Record<string, string>> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: '\u00a0' };

/**
 * Where a page of the guide says something else on the website than in the app, the man pages and the PDF (P-151). Hugo
 * reads all of Markdown and `tools/user-docs` a part of it, so a page that goes beyond that part would differ in silence.
 */
export function guideProblems(pages: readonly GuidePage[], site: Site): readonly string[] {
    return pages.flatMap((page) => {
        const file = `guide/${page.path.replace(/(?:^|(?<=\/))_index\.md$/, '').replace(/\.md$/, '/')}index.html`;
        const content = CONTENT.exec(site.pages.get(file) ?? '')?.[1];
        if (content === undefined) {
            return [`${file}: the website lacks this page of the guide`];
        }
        const difference = firstDifference(outline(content), outline(renderHtml(page.blocks, (target) => target)));
        return difference === undefined ? [] : [`${file}: ${difference}`];
    });
}

/**
 * The elements of `html` in order, headings with their ids, and its text, where a run of spaces counts as one but in a code
 * block. The ends of lists, tables and what stands inside a line are told too, as they say what belongs to it.
 */
export function outline(html: string): readonly string[] {
    const parts: string[] = [];
    let text = '';
    let code = false;
    const endText = (): void => {
        const shown = code ? text.replace(/\n$/, '') : text.replace(/\s+/g, ' ').trim();
        parts.push(...(shown === '' ? [] : [shown]));
        text = '';
    };
    for (const [whole, name, attributes, words] of html.matchAll(PART)) {
        if (words !== undefined) {
            text += decoded(words);
            continue;
        }
        endText();
        code = name === 'pre' || (code && whole !== '</pre>');
        parts.push(...(name === undefined ? toldEnd(whole) : [`<${name}${idOf(attributes ?? '')}>`]));
    }
    endText();
    return parts;
}

function toldEnd(tag: string): readonly string[] {
    return TOLD_END.test(tag) ? [tag] : [];
}

function idOf(attributes: string): string {
    return / id="[^"]*"/.exec(attributes)?.[0] ?? '';
}

function firstDifference(website: readonly string[], others: readonly string[]): string | undefined {
    const at = Array.from({ length: Math.max(website.length, others.length) }).findIndex(
        (_, index) => website[index] !== others[index],
    );
    const shown = (parts: readonly string[]): string => parts.slice(Math.max(0, at - 1), at + 2).join(' ') || 'nothing';
    return at < 0 ? undefined : `the website shows "${shown(website)}", and the guide's other forms "${shown(others)}"`;
}

function decoded(text: string): string {
    return text.replace(/&(?:#(\d+)|([a-z]+));/g, (whole, code: string | undefined, name: string | undefined) =>
        code === undefined ? (ENTITIES[name ?? ''] ?? whole) : String.fromCodePoint(Number(code)),
    );
}
