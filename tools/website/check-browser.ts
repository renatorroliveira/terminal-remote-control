/**
 * Checks every page of the built website in Chromium (US-8.1.2, A11Y-07): axe finds no violation of WCAG 2.2 AA in the dark,
 * the light and the high-contrast colors, nothing scrolls sideways at 320 CSS pixels, as at 400% zoom, with the user's own
 * spacing either, and the page loads everything it asks for without an error, under its own CSP. Run `pnpm site:check` after `pnpm site`.
 */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { extname, resolve } from 'node:path';
import { type Browser, type BrowserContextOptions, chromium, type Page } from 'playwright';
import { readSite } from './check-site.ts';

const OUTPUT = resolve(process.argv[2] ?? resolve(import.meta.dirname, '../../website/public'));
const AXE = readFileSync(
    createRequire(resolve(import.meta.dirname, '../../apps/desktop/package.json')).resolve('axe-core'),
    'utf8',
);
const TYPES: Readonly<Record<string, string>> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
};
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
/** Runs axe in the page, and names each rule broken with the first element that breaks it. */
const FIND_VIOLATIONS = `axe.run({ runOnly: { type: 'tag', values: ${JSON.stringify(WCAG)} } }).then(({ violations }) =>
    violations.map(({ id, nodes }) => id + ': ' + nodes[0].target.join(' ') + ' (' + nodes.length + ')'))`;
/** The colors and widths each page is checked in. */
const VIEWS: Readonly<Record<string, BrowserContextOptions>> = {
    dark: { colorScheme: 'dark', viewport: { width: 1280, height: 900 } },
    light: { colorScheme: 'light', viewport: { width: 1280, height: 900 } },
    'more contrast': { colorScheme: 'dark', contrast: 'more', viewport: { width: 1280, height: 900 } },
    'more contrast, light': { colorScheme: 'light', contrast: 'more', viewport: { width: 1280, height: 900 } },
    'forced colors': { forcedColors: 'active', viewport: { width: 1280, height: 900 } },
    narrow: { colorScheme: 'dark', viewport: { width: 320, height: 640 } },
};
/** Adds the least spacing of their own that readers may set (WCAG 1.4.12), in a way that the page's CSP allows. */
const SPACE_OUT = `const spacing = new CSSStyleSheet();
    spacing.replaceSync('* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important }' +
        'p { margin-bottom: 2em !important }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, spacing];`;

/** Serves the built site on this computer, under the folder its address names. */
async function serve(folder: string, prefix: string, files: ReadonlySet<string>): Promise<Server> {
    const server = createServer((request, response) => {
        const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
        const file = path.startsWith(prefix) ? path.slice(prefix.length).replace(/(^|\/)$/, '$1index.html') : '';
        if (!files.has(file)) {
            response.writeHead(404).end();
            return;
        }
        response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' });
        response.end(readFileSync(resolve(folder, file)));
    });
    await new Promise<void>((started) => server.listen(0, '127.0.0.1', started));
    return server;
}

async function pageProblems(page: Page, view: string): Promise<readonly string[]> {
    await page.evaluate(AXE);
    const violations = await page.evaluate<readonly string[]>(FIND_VIOLATIONS);
    const sideways = view === 'narrow' ? await sidewaysProblems(page) : [];
    return [...violations, ...sideways];
}

/** Whether the page scrolls sideways at 320 pixels, as it is and with the reader's own spacing. */
async function sidewaysProblems(page: Page): Promise<readonly string[]> {
    const wider = (): Promise<number> =>
        page.evaluate<number>('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    const plain = await wider();
    await page.evaluate(SPACE_OUT);
    const spaced = await wider();
    return [
        ...(plain > 0 ? [`it scrolls sideways by ${plain} pixels`] : []),
        ...(spaced > 0 ? [`with wider spacing it scrolls sideways by ${spaced} pixels`] : []),
    ];
}

/** The problems of every page in one view, each naming the page and the view. */
async function checkView(browser: Browser, view: string, addresses: readonly string[]): Promise<readonly string[]> {
    const context = await browser.newContext(VIEWS[view]);
    const page = await context.newPage();
    const problems: string[] = [];
    const say = (problem: string): number => problems.push(`${new URL(page.url()).pathname} (${view}): ${problem}`);
    page.on('console', (message) => message.type() === 'error' && say(message.text()));
    page.on('pageerror', (error) => say(error.message));
    page.on('requestfailed', (request) => say(`${request.url()} did not load`));
    for (const address of addresses) {
        await page.goto(address);
        for (const problem of await pageProblems(page, view)) {
            say(problem);
        }
    }
    await context.close();
    return problems;
}

const site = readSite(OUTPUT);
const prefix = new URL(site.base).pathname;
const server = await serve(OUTPUT, prefix, site.files);
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const addresses = [...site.pages.keys()].map((file) => `${origin}${prefix}${file.replace(/(^|\/)index\.html$/, '$1')}`);
const browser = await chromium.launch();
const problems = (await Promise.all(Object.keys(VIEWS).map((view) => checkView(browser, view, addresses)))).flat();
await browser.close();
server.close();
for (const problem of problems) {
    console.error(problem);
}
process.exitCode = problems.length === 0 ? 0 : 1;
if (problems.length === 0) {
    process.stdout.write(`${addresses.length} pages checked in ${Object.keys(VIEWS).length} views\n`);
}
