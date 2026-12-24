/**
 * Reads the Markdown subset the user guide is written in (A11Y-10.4, P-151): headings with GitHub's ids, paragraphs,
 * nested lists, fenced code, tables with a header row, and inline code, bold and links. The guide's HTML page, its man
 * pages and its PDF are rendered from what this returns; Hugo reads the same files for the website.
 */

/** A run of text inside a block. */
export type Inline =
    | { readonly kind: 'text'; readonly text: string }
    | { readonly kind: 'code'; readonly text: string }
    | { readonly kind: 'strong'; readonly children: readonly Inline[] }
    | { readonly kind: 'link'; readonly target: string; readonly children: readonly Inline[] };

/** One item of a list. */
export interface ListItem {
    readonly blocks: readonly Block[];
}

/** A block of a page. */
export type Block =
    | { readonly kind: 'heading'; readonly level: number; readonly id: string; readonly content: readonly Inline[] }
    | { readonly kind: 'paragraph'; readonly content: readonly Inline[] }
    | { readonly kind: 'code'; readonly language: string; readonly text: string }
    | {
          readonly kind: 'table';
          readonly header: readonly (readonly Inline[])[];
          readonly rows: readonly (readonly (readonly Inline[])[])[];
      }
    | {
          readonly kind: 'list';
          readonly ordered: boolean;
          /** Whether no blank line parts its items or their blocks, so that their text is no paragraph. */
          readonly tight: boolean;
          readonly items: readonly ListItem[];
      };

interface Read {
    readonly block: Block;
    readonly next: number;
}

type Slugs = Map<string, number>;
type Reader = (lines: readonly string[], start: number, slugs: Slugs) => Read | undefined;

const FENCE = /^(\s*)```(\w*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const TABLE_SEPARATOR = /^\|[\s|:-]+\|$/;
/** A comment on a line of its own, such as the marks around a generated table: no output shows it. */
const COMMENT = /^<!--.*-->$/;
const INLINE = /`([^`]+)`|\[((?:`[^`]*`|[^\]`])+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*/g;

/** The blocks of a page. */
export function parseMarkdown(markdown: string): readonly Block[] {
    return readBlocks(markdown.replaceAll('\r\n', '\n').split('\n'), new Map()).blocks;
}

/** The text of `content` without its formatting. */
export function plainText(content: readonly Inline[]): string {
    return content.map((part) => ('children' in part ? plainText(part.children) : part.text)).join('');
}

/** Inline code, links and bold in a line of text. */
export function parseInline(text: string): readonly Inline[] {
    const parts: Inline[] = [];
    let end = 0;
    for (const match of text.matchAll(INLINE)) {
        if (match.index > end) {
            parts.push({ kind: 'text', text: text.slice(end, match.index) });
        }
        parts.push(inlinePart(match));
        end = match.index + match[0].length;
    }
    return end < text.length ? [...parts, { kind: 'text', text: text.slice(end) }] : parts;
}

/** GitHub's id for a heading: lower case, without punctuation, spaces as hyphens. */
export function slugOf(heading: string): string {
    return heading
        .toLowerCase()
        .replace(/[^a-z0-9 _-]/g, '')
        .replaceAll(' ', '-');
}

function inlinePart(match: RegExpExecArray): Inline {
    const [, code, label, target, bold] = match;
    if (code !== undefined) {
        return { kind: 'code', text: code };
    }
    return label !== undefined && target !== undefined
        ? { kind: 'link', target, children: parseInline(label) }
        : { kind: 'strong', children: parseInline(bold ?? '') };
}

const READERS: readonly Reader[] = [readFence, readHeading, readTable, readList, readParagraph];

/** The blocks of `lines`, and whether a blank line parts two of them. */
function readBlocks(lines: readonly string[], slugs: Slugs): { blocks: readonly Block[]; parted: boolean } {
    const blocks: Block[] = [];
    let index = 0;
    let parted = false;
    while (index < lines.length) {
        const line = (lines[index] ?? '').trim();
        const read = line === '' || COMMENT.test(line) ? undefined : firstRead(lines, index, slugs);
        if (read !== undefined) {
            parted ||= blocks.length > 0 && (lines[index - 1] ?? '').trim() === '';
            blocks.push(read.block);
        }
        index = read?.next ?? index + 1;
    }
    return { blocks, parted };
}

function firstRead(lines: readonly string[], start: number, slugs: Slugs): Read | undefined {
    for (const reader of READERS) {
        const read = reader(lines, start, slugs);
        if (read !== undefined) {
            return read;
        }
    }
    return undefined;
}

function readFence(lines: readonly string[], start: number): Read | undefined {
    const open = FENCE.exec(lines[start] ?? '');
    if (open === null) {
        return undefined;
    }
    const indent = open[1]?.length ?? 0;
    const code: string[] = [];
    let index = start + 1;
    while (index < lines.length && !FENCE.test(lines[index] ?? '')) {
        code.push(dedent(lines[index] ?? '', indent));
        index += 1;
    }
    return { block: { kind: 'code', language: open[2] ?? '', text: code.join('\n') }, next: index + 1 };
}

function readHeading(lines: readonly string[], start: number, slugs: Slugs): Read | undefined {
    const heading = HEADING.exec(lines[start] ?? '');
    if (heading === null) {
        return undefined;
    }
    const content = parseInline(heading[2] ?? '');
    const id = uniqueSlug(plainText(content), slugs);
    return { block: { kind: 'heading', level: heading[1]?.length ?? 1, id, content }, next: start + 1 };
}

function readTable(lines: readonly string[], start: number): Read | undefined {
    const header = lines[start] ?? '';
    if (!header.startsWith('|') || !TABLE_SEPARATOR.test((lines[start + 1] ?? '').trim())) {
        return undefined;
    }
    let index = start + 2;
    const rows: (readonly (readonly Inline[])[])[] = [];
    while (index < lines.length && (lines[index] ?? '').startsWith('|')) {
        rows.push(cells(lines[index] ?? ''));
        index += 1;
    }
    return { block: { kind: 'table', header: cells(header), rows }, next: index };
}

function readList(lines: readonly string[], start: number, slugs: Slugs): Read | undefined {
    const first = LIST_ITEM.exec(lines[start] ?? '');
    if (first === null) {
        return undefined;
    }
    const base = first[1]?.length ?? 0;
    const ordered = /\d/.test(first[2] ?? '');
    if (ordered && first[2] !== '1.') {
        throw new Error(`a numbered list starts at 1, not as in "${lines[start]}"`);
    }
    const items: ListItem[] = [];
    let tight = true;
    let end = start;
    let next = start;
    while (isItem(lines[next], base, ordered)) {
        const item = listItem(lines, next, base);
        const { blocks, parted } = readBlocks(item.body, slugs);
        items.push({ blocks });
        tight &&= !parted && (next === end || items.length === 1);
        end = item.next;
        next = afterBlankLines(lines, end);
    }
    return { block: { kind: 'list', ordered, tight, items }, next: end };
}

function afterBlankLines(lines: readonly string[], start: number): number {
    const next = lines.findIndex((line, index) => index >= start && line.trim() !== '');
    return next < 0 ? lines.length : next;
}

function readParagraph(lines: readonly string[], start: number): Read {
    const text: string[] = [];
    let index = start;
    while (index < lines.length && (index === start || continuesParagraph(lines, index))) {
        text.push((lines[index] ?? '').trim());
        index += 1;
    }
    return { block: { kind: 'paragraph', content: parseInline(text.join(' ')) }, next: index };
}

function continuesParagraph(lines: readonly string[], index: number): boolean {
    const line = lines[index] ?? '';
    if (line.trim() === '' || FENCE.test(line) || HEADING.test(line) || LIST_ITEM.test(line)) {
        return false;
    }
    return !(line.startsWith('|') && TABLE_SEPARATOR.test((lines[index + 1] ?? '').trim()));
}

function isItem(line: string | undefined, base: number, ordered: boolean): boolean {
    const item = LIST_ITEM.exec(line ?? '');
    return item !== null && (item[1]?.length ?? 0) === base && /\d/.test(item[2] ?? '') === ordered;
}

function listItem(lines: readonly string[], start: number, base: number): { body: string[]; next: number } {
    const item = LIST_ITEM.exec(lines[start] ?? '');
    const width = base + (item?.[2]?.length ?? 1) + 1;
    const body = [item?.[3] ?? ''];
    let index = start + 1;
    while (index < lines.length && belongsToItem(lines, index, base)) {
        body.push(dedent(lines[index] ?? '', width));
        index += 1;
    }
    while (body.at(-1)?.trim() === '') {
        body.pop();
    }
    return { body, next: index };
}

function belongsToItem(lines: readonly string[], index: number, base: number): boolean {
    const line = lines[index] ?? '';
    if (line.trim() === '') {
        const following = lines.slice(index + 1).find((next) => next.trim() !== '');
        return following !== undefined && indentOf(following) > base;
    }
    return indentOf(line) > base;
}

function cells(row: string): readonly (readonly Inline[])[] {
    return row
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => parseInline(cell.trim()));
}

function uniqueSlug(text: string, slugs: Slugs): string {
    const slug = slugOf(text);
    const seen = slugs.get(slug) ?? 0;
    slugs.set(slug, seen + 1);
    return seen === 0 ? slug : `${slug}-${seen}`;
}

function dedent(line: string, width: number): string {
    return line.slice(Math.min(width, indentOf(line)));
}

function indentOf(line: string): number {
    return line.length - line.trimStart().length;
}
