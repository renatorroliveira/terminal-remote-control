/**
 * Prints the whole user guide to a tagged PDF with an outline (P-154), with the Chromium the tests use. Run
 * `node tools/user-docs/pdf.ts <file.pdf>`; it fails when the PDF lacks its tags, its title, its language or its outline.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { bindBook, GUIDE_TITLE } from './book.ts';
import { renderPage } from './html.ts';
import type { Block } from './markdown.ts';
import { readGuide } from './pages.ts';
import { pdfProblems } from './pdf-checks.ts';

const REPOSITORY = resolve(import.meta.dirname, '../..');
const FONTS = resolve(REPOSITORY, 'apps/desktop/src/renderer/ui/fonts');

/** The guide's page for printing: the in-app one, with the version under the title and the print stylesheet. */
export function printedGuide(version: string): string {
    const book = bindBook(readGuide());
    const [title, ...rest] = book.blocks;
    const edition: Block = { kind: 'paragraph', content: [{ kind: 'text', text: `Version ${version}` }] };
    const blocks = title === undefined ? rest : [title, edition, ...rest];
    return renderPage({ ...book, blocks, stylesheet: 'print.css' });
}

/** Prints the guide for `version` to `file`. */
async function printGuide(file: string, version: string): Promise<void> {
    const folder = mkdtempSync(join(tmpdir(), 'trc-guide-'));
    try {
        const css = readFileSync(resolve(import.meta.dirname, 'print.css'), 'utf8');
        writeFileSync(join(folder, 'print.css'), css.replaceAll('FONTS/', `${pathToFileURL(FONTS).href}/`));
        writeFileSync(join(folder, 'guide.html'), printedGuide(version));
        const browser = await chromium.launch();
        const page = await browser.newPage();
        await page.goto(pathToFileURL(join(folder, 'guide.html')).href);
        await page.evaluate('document.fonts.ready');
        mkdirSync(dirname(file), { recursive: true });
        await page.pdf({
            path: file,
            format: 'A4',
            tagged: true,
            outline: true,
            printBackground: true,
            preferCSSPageSize: true,
            displayHeaderFooter: true,
            headerTemplate: '<span></span>',
            footerTemplate:
                '<div style="width:100%;text-align:center;font:9pt sans-serif;color:#1f1f1f">' +
                `${GUIDE_TITLE} ${version}, page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
        });
        await browser.close();
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
}

if (import.meta.main) {
    const [target] = process.argv.slice(2);
    if (target === undefined) {
        throw new Error('usage: pdf.ts <file.pdf>');
    }
    const manifest = readFileSync(resolve(REPOSITORY, 'package.json'), 'utf8');
    const { version } = JSON.parse(manifest) as { readonly version: string };
    await printGuide(resolve(target), version);
    const problems = pdfProblems(readFileSync(resolve(target)));
    if (problems.length > 0) {
        throw new Error(`the PDF is not accessible: ${problems.join('; ')}`);
    }
}
