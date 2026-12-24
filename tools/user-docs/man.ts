/**
 * Writes the user guide as man pages (P-153): `terminal-remote-control(7)`, which lists the others, one page of
 * section 7 per page of the guide, and `terminal-remote-control-desktop(1)`, the command. The Linux packages install them
 * and each release has them as a zip. Run `node tools/user-docs/man.ts <folder> [--gzip]`; packages want them compressed.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { APP_IDENTITY } from '../../apps/desktop/src/shared/app-identity.ts';
import type { Block } from './markdown.ts';
import { FIRST_PAGE, type GuidePage, guideTarget, readGuide } from './pages.ts';
import { type ManReference, renderMan } from './roff.ts';

/** The product's name as packages and commands spell it (P-150). */
const NAME = 'terminal-remote-control';
/** The page about the command line is the command's own man page. */
const COMMAND_PAGE = 'command-line';
const COMMAND = `${NAME}-desktop`;
const SYNOPSIS = `${COMMAND} [--screen-reader-mode=on|off|auto]`;

/** One man page as a file, such as `man7/terminal-remote-control.7`. */
export interface ManFile {
    readonly path: string;
    readonly text: string;
}

/** Every man page of the guide for `version` of the app. */
export function manPages(version: string, pages: readonly GuidePage[] = readGuide()): readonly ManFile[] {
    return pages.map((page) => {
        const { name, section } = manNameOf(page);
        return {
            path: `man${section}/${name}.${section}`,
            text: renderMan({
                name,
                section,
                summary:
                    section === 1 || page.slug === FIRST_PAGE ? page.description : `${page.title}: ${page.description}`,
                ...(section === 1 ? { synopsis: SYNOPSIS } : {}),
                source: `${APP_IDENTITY.productName} ${version}`,
                blocks: page.slug === FIRST_PAGE ? [...page.blocks, ...listOf(pages)] : page.blocks,
                seeAlso: seeAlso(page, pages),
                reference: referenceFrom(page, pages),
            }),
        };
    });
}

/** Writes the pages into `folder`, laid out as `/usr/share/man` is. */
export function writeManPages(folder: string, version: string, compressed: boolean): void {
    rmSync(folder, { recursive: true, force: true });
    for (const { path, text } of manPages(version)) {
        const file = join(folder, `${path}${compressed ? '.gz' : ''}`);
        mkdirSync(resolve(file, '..'), { recursive: true });
        writeFileSync(file, compressed ? gzipSync(text, { level: 9 }) : text);
    }
}

function manNameOf(page: GuidePage): { readonly name: string; readonly section: 1 | 7 } {
    if (page.slug === COMMAND_PAGE) {
        return { name: COMMAND, section: 1 };
    }
    return { name: page.slug === FIRST_PAGE ? NAME : `${NAME}-${page.slug}`, section: 7 };
}

function nameWithSection(page: GuidePage): string {
    const { name, section } = manNameOf(page);
    return `${name}(${section})`;
}

function seeAlso(page: GuidePage, pages: readonly GuidePage[]): readonly string[] {
    return pages.filter((other) => other !== page && (page.slug === FIRST_PAGE || isMain(other))).map(nameWithSection);
}

/** The pages every other page points to: the first one, which lists all, and the command's. */
function isMain(page: GuidePage): boolean {
    return page.slug === FIRST_PAGE || page.slug === COMMAND_PAGE;
}

/** The list of every page, with what each is about, that ends the first one. */
function listOf(pages: readonly GuidePage[]): readonly Block[] {
    const rows = pages
        .filter((page) => page.slug !== FIRST_PAGE)
        .map((page) => [
            [{ kind: 'text', text: nameWithSection(page) } as const],
            [{ kind: 'text', text: page.description } as const],
        ]);
    const heading = (text: string) => ({ kind: 'text', text }) as const;
    return [
        { kind: 'heading', level: 2, id: 'pages', content: [heading('Pages')] },
        { kind: 'table', header: [[heading('Page')], [heading('What it covers')]], rows },
    ];
}

function referenceFrom(page: GuidePage, pages: readonly GuidePage[]): ManReference {
    return (target) => {
        const place = guideTarget(target, page.path);
        if (place === undefined) {
            return target;
        }
        const found = pages.find((other) => other.path === place.path);
        return found === undefined || found === page ? undefined : nameWithSection(found);
    };
}

if (import.meta.main) {
    const [folder, ...options] = process.argv.slice(2);
    if (folder === undefined) {
        throw new Error('usage: man.ts <folder> [--gzip]');
    }
    const manifest = readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8');
    const { version } = JSON.parse(manifest) as { readonly version: string };
    writeManPages(resolve(folder), version, options.includes('--gzip'));
}
