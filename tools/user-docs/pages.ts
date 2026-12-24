import { readdirSync, readFileSync } from 'node:fs';
import { posix, relative, resolve, sep } from 'node:path';
import { type Block, parseMarkdown } from './markdown.ts';

const REPOSITORY = resolve(import.meta.dirname, '../..');

/** Where the user guide's pages are: the website's own content (P-151). */
export const GUIDE_FOLDER = resolve(REPOSITORY, 'website/content/guide');

/** The slug of the guide's first page, which introduces the others. */
export const FIRST_PAGE = 'user-guide';

/** One page of the user guide. */
export interface GuidePage {
    /** Its file, relative to the guide's folder, with `/`. */
    readonly path: string;
    /** Its short name: the file's, or its folder's for an `_index.md`. */
    readonly slug: string;
    readonly title: string;
    readonly description: string;
    /** Whether it is one of the pages about how to use the app, under `how-to/`. */
    readonly howTo: boolean;
    readonly blocks: readonly Block[];
}

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;
/** A line of front matter: its value is a number, or text in the quotes Prettier leaves, single unless the text has one. */
const FIELD = /^(title|description|weight): (?:'(.*)'|"(.*)"|(\d+))$/;

/** Every page of the guide in reading order: the first page, the reference pages, then the how-to pages. */
export function readGuide(folder: string = GUIDE_FOLDER): readonly GuidePage[] {
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.md'));
    return files
        .map((file) => readPage(file.split(sep).join('/'), readFileSync(resolve(folder, file), 'utf8')))
        .sort((one, other) => one.weight - other.weight)
        .map(({ weight: _weight, ...page }) => page);
}

/** Reads one page: its front matter, `title`, `description` and `weight`, and its blocks. */
export function readPage(path: string, text: string): GuidePage & { readonly weight: number } {
    const source = text.replaceAll('\r\n', '\n');
    const matter = FRONT_MATTER.exec(source);
    if (matter === null) {
        throw new Error(`${path} has no front matter`);
    }
    const fields = new Map<string, string>();
    // Prettier moves a long value to a line of its own, indented, which YAML reads as one line.
    for (const line of (matter[1] ?? '').replace(/\n\s+/g, ' ').split('\n')) {
        const field = FIELD.exec(line);
        if (field?.[1] === undefined) {
            throw new Error(`${path}: the front matter line "${line}" is no title, description or weight`);
        }
        const [, name, single, double, number] = field;
        fields.set(name ?? '', single?.replaceAll("''", "'") ?? double?.replaceAll('\\"', '"') ?? number ?? '');
    }
    return {
        path,
        slug: slugOfPath(path),
        title: required(fields, 'title', path),
        description: required(fields, 'description', path),
        weight: Number(required(fields, 'weight', path)),
        howTo: path.startsWith('how-to/'),
        blocks: blocksOf(source.slice(matter[0].length), path),
    };
}

function blocksOf(markdown: string, path: string): readonly Block[] {
    try {
        return parseMarkdown(markdown);
    } catch (error) {
        throw new Error(`${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
}

/** What a link of the page at `from` leads to: a page of the guide and a heading in it, or neither for another address. */
export function guideTarget(
    target: string,
    from: string,
): { readonly path: string; readonly anchor: string } | undefined {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
        return undefined;
    }
    const [file = '', anchor = ''] = target.split('#');
    return { path: file === '' ? from : posix.normalize(posix.join(posix.dirname(from), file)), anchor };
}

/** The guide's files as the repository names them, for messages. */
export function repositoryPath(page: GuidePage): string {
    return `${relative(REPOSITORY, GUIDE_FOLDER).split(sep).join('/')}/${page.path}`;
}

function slugOfPath(path: string): string {
    if (path === '_index.md') {
        return FIRST_PAGE;
    }
    return path.endsWith('/_index.md') ? posix.basename(posix.dirname(path)) : posix.basename(path, '.md');
}

function required(fields: ReadonlyMap<string, string>, name: string, path: string): string {
    const value = fields.get(name);
    if (value === undefined || value === '') {
        throw new Error(`${path} has no ${name}`);
    }
    return value;
}
