import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

/** The built site: its address and its files, each path relative to the address. */
export interface Site {
    /** The address of the home page, with a `/` at the end. */
    readonly base: string;
    readonly pages: ReadonlyMap<string, string>;
    readonly files: ReadonlySet<string>;
}

const NOT_FOUND = '404.html';
const TITLE_LIMIT = 100;
const DESCRIPTION = { least: 70, most: 170 };
/** The tags every page but the 404 page has, by what a page without one lacks. */
const HEAD_TAGS: Readonly<Record<string, RegExp>> = {
    'a canonical address': /<link rel="canonical" href="[^"]+"/,
    'og:type': /<meta property="og:type" content="(website|article)"/,
    'og:title': /<meta property="og:title" content="[^"]+"/,
    'og:description': /<meta property="og:description" content="[^"]+"/,
    'og:url': /<meta property="og:url" content="[^"]+"/,
    'og:site_name': /<meta property="og:site_name" content="[^"]+"/,
    'og:image': /<meta property="og:image" content="[^"]+"/,
    'og:image:alt': /<meta property="og:image:alt" content="[^"]+"/,
    'twitter:card': /<meta name="twitter:card" content="summary_large_image"/,
    'twitter:image': /<meta name="twitter:image" content="[^"]+"/,
};

/** Reads the site that Hugo wrote into `folder`. */
export function readSite(folder: string): Site {
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
        .filter((file) => statSync(join(folder, file)).isFile())
        .map((file) => file.split(sep).join('/'));
    const pages = new Map(
        files.filter((file) => file.endsWith('.html')).map((file) => [file, readFileSync(join(folder, file), 'utf8')]),
    );
    const base = attribute(pages.get('index.html') ?? '', /<link rel="canonical" href="([^"]+)"/);
    if (base === undefined) {
        throw new Error(`${folder} has no home page with a canonical address`);
    }
    return { base, pages, files: new Set(files) };
}

/** Everything wrong with the site in `folder`; none means it may be published. */
export function siteProblems(folder: string): readonly string[] {
    if (!existsSync(folder)) {
        return [`${folder} is missing`];
    }
    const site = readSite(folder);
    const text = (file: string): string => (site.files.has(file) ? readFileSync(join(folder, file), 'utf8') : '');
    return [
        ...[...site.pages].flatMap(([file, html]) =>
            pageProblems(file, html, site).map((problem) => `${file}: ${problem}`),
        ),
        ...sitemapProblems(text('sitemap.xml'), site),
        ...(text('robots.txt').includes(`Sitemap: ${site.base}sitemap.xml`) ? [] : ['robots.txt names no sitemap']),
        ...(text('llms.txt') === '' ? ['llms.txt is missing'] : []),
    ];
}

/** What is wrong with one page. */
export function pageProblems(file: string, html: string, site: Site): readonly string[] {
    return [
        ...headProblems(file, html, site),
        ...headingProblems(html),
        ...repeatedIds(html),
        ...linkProblems(file, html, site),
        ...sourceProblems(html, site),
    ];
}

function headProblems(file: string, html: string, site: Site): readonly string[] {
    if (file === NOT_FOUND) {
        return [...textProblems(html), ...(html.includes('content="noindex"') ? [] : ['it asks to be indexed'])];
    }
    const canonical = attribute(html, /<link rel="canonical" href="([^"]+)"/);
    return [
        ...textProblems(html),
        ...Object.entries(HEAD_TAGS).flatMap(([name, tag]) => (tag.test(html) ? [] : [`it lacks ${name}`])),
        ...(canonical === addressOf(file, site) ? [] : [`its canonical address is ${canonical}`]),
        ...structuredDataProblems(html),
    ];
}

/** The language, the title and the description, which search results and link previews show. */
function textProblems(html: string): readonly string[] {
    const title = plain(attribute(html, /<title>([^<]*)<\/title>/) ?? '');
    const description = plain(attribute(html, /<meta name="description" content="([^"]*)"/) ?? '');
    return [
        ...(/<html lang="en">/.test(html) ? [] : ['it names no language']),
        ...(title.length > 0 && title.length <= TITLE_LIMIT ? [] : [`its title has ${title.length} characters`]),
        ...(description.length >= DESCRIPTION.least && description.length <= DESCRIPTION.most
            ? []
            : [`its description has ${description.length} characters`]),
    ];
}

function structuredDataProblems(html: string): readonly string[] {
    const data = attribute(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    try {
        const graph = (JSON.parse(data ?? '') as { readonly '@graph'?: readonly unknown[] })['@graph'];
        return graph === undefined || graph.length === 0 ? ['its structured data is empty'] : [];
    } catch {
        return ['its structured data is no JSON'];
    }
}

function headingProblems(html: string): readonly string[] {
    const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((match) => Number(match[1]));
    const first = levels.filter((level) => level === 1).length;
    const skipped = levels.findIndex((level, index) => index > 0 && level > (levels[index - 1] ?? 0) + 1);
    return [
        ...(first === 1 ? [] : [`it has ${first} first-level headings`]),
        ...(skipped < 0 ? [] : [`heading ${skipped + 1} skips a level`]),
    ];
}

function repeatedIds(html: string): readonly string[] {
    const ids = idsOf(html);
    return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map((id) => `it repeats the id ${id}`);
}

function linkProblems(file: string, html: string, site: Site): readonly string[] {
    const targets = [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((match) => plain(match[1] ?? ''));
    return [...new Set(targets)].flatMap((target) => {
        const url = new URL(target, addressOf(file, site));
        if (url.href.startsWith(site.base)) {
            return innerLinkProblems(target, url, site);
        }
        // A link that forgets the folder a project's site is in would lead to another site on the same server.
        return url.origin === new URL(site.base).origin ? [`its link to ${target} leaves the site's folder`] : [];
    });
}

function innerLinkProblems(target: string, url: URL, site: Site): readonly string[] {
    const page = url.href
        .slice(site.base.length)
        .replace(/[?#].*$/, '')
        .replace(/(^|\/)$/, '$1index.html');
    if (!site.files.has(page)) {
        return [`its link to ${target} leads nowhere`];
    }
    const anchor = decodeURIComponent(url.hash.slice(1));
    const found = anchor === '' || idsOf(site.pages.get(page) ?? '').includes(anchor);
    return found ? [] : [`its link to ${target} names no heading there`];
}

/** A script without an address other than data, a stylesheet, a handler such as `onclick`, or a `javascript:` link. */
const INLINE_CODE =
    /<script(?![^>]*\ssrc=)(?![^>]*\stype="application\/ld\+json")|<style\b|<[^>]+\son[a-z]+=|href="\s*javascript:/i;

/** Whatever a page loads comes from this site (US-8.1), and nothing is inline, which its CSP would refuse. */
function sourceProblems(html: string, site: Site): readonly string[] {
    const loaded = [
        ...html.matchAll(/<(?:img|script)\b[^>]*\bsrc="([^"]+)"/g),
        ...html.matchAll(/<link rel="(?:stylesheet|icon|preload|apple-touch-icon)"[^>]*\bhref="([^"]+)"/g),
        ...html.matchAll(/<meta (?:property="og:image"|name="twitter:image") content="([^"]+)"/g),
    ].map((match) => new URL(match[1] ?? '', site.base).href);
    const images = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
    return [
        ...loaded
            .filter((url) => !(url.startsWith(site.base) && site.files.has(url.slice(site.base.length))))
            .map((url) => `it loads ${url}, which the site does not have`),
        ...(/<[^>]+\sstyle="/.test(html) ? ['it has an inline style'] : []),
        ...(INLINE_CODE.test(html) ? ['it has an inline script or stylesheet'] : []),
        ...images
            .filter((image) => !(/\salt[\s=>]/.test(image) && /\swidth="/.test(image) && /\sheight="/.test(image)))
            .map((image) => `${image} lacks its alternative text or its size`),
    ];
}

function sitemapProblems(sitemap: string, site: Site): readonly string[] {
    const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? '');
    const pages = [...site.pages.keys()].filter((file) => file !== NOT_FOUND).map((file) => addressOf(file, site));
    return [
        ...pages.filter((page) => !listed.includes(page)).map((page) => `the sitemap lacks ${page}`),
        ...listed.filter((page) => !pages.includes(page)).map((page) => `the sitemap lists ${page}, which is no page`),
    ];
}

function addressOf(file: string, site: Site): string {
    return `${site.base}${file.replace(/(?:^|(?<=\/))index\.html$/, '')}`;
}

function idsOf(html: string): readonly string[] {
    return [...html.matchAll(/<[^>]+\sid="([^"]+)"/g)].map((match) => plain(match[1] ?? ''));
}

function attribute(html: string, pattern: RegExp): string | undefined {
    return pattern.exec(html)?.[1];
}

function plain(text: string): string {
    return text
        .replaceAll('&#39;', "'")
        .replaceAll('&#34;', '"')
        .replaceAll('&quot;', '"')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&');
}
