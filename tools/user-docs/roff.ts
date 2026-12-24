import { type Block, type Inline, type ListItem, plainText } from './markdown.ts';

/** What a link says in a man page after its label: another page such as `name(7)`, an address, or nothing. */
export type ManReference = (target: string) => string | undefined;

/** A man page: its name and section, what the header and footer say, and its content. */
export interface ManPage {
    readonly name: string;
    readonly section: 1 | 7;
    /** One line for NAME, which `apropos` and `whatis` search. */
    readonly summary: string;
    /** The command's forms, for a page of section 1. */
    readonly synopsis?: string;
    /** What the footer names, such as the product and its version. */
    readonly source: string;
    readonly blocks: readonly Block[];
    readonly seeAlso: readonly string[];
    readonly reference: ManReference;
}

/**
 * A page in the man macros, which groff and mandoc both read (P-153). A table becomes a list, each row under its first
 * cell and each other cell after its column's name, so it wraps in any width and reads in order with a screen reader.
 * Text outside ASCII is escaped, so a page shows the same whatever the reader's locale.
 */
export function renderMan(page: ManPage): string {
    const lines = [
        `.TH "${quoted(page.name.toUpperCase())}" "${page.section}" "" "${quoted(page.source)}" "User guide"`,
        // Words are not cut at line ends, which a screen reader would read as two, and lines are not stretched. The macros
        // take these at each paragraph, and set their own at .TH, so they come after it.
        '.nr HY 0',
        '.ds AD l',
        '.nh',
        '.ad l',
        '.SH NAME',
        `${escapeCode(page.name)} \\- ${escapeText(page.summary)}`,
        ...(page.synopsis === undefined ? [] : ['.SH SYNOPSIS', textLine(`\\fB${escapeCode(page.synopsis)}\\fR`)]),
        '.SH DESCRIPTION',
        ...blocksRoff(page.blocks, page.reference),
        '.SH SEE ALSO',
        textLine(page.seeAlso.map(manName).join(', ')),
        '',
    ];
    // A heading starts a paragraph itself.
    return lines.filter((line, index) => line !== '.PP' || !/^\.S[HS] /.test(lines[index - 1] ?? '')).join('\n');
}

/** A man page's name in bold with its section, as in `name(7)`. */
function manName(page: string): string {
    const [, name = page, section = ''] = /^(.*)(\(\d\))$/.exec(page) ?? [];
    return `\\fB${escapeCode(name)}\\fR${section}`;
}

function blocksRoff(blocks: readonly Block[], reference: ManReference): readonly string[] {
    return blocks.flatMap((block) => blockRoff(block, reference));
}

function blockRoff(block: Block, reference: ManReference): readonly string[] {
    switch (block.kind) {
        case 'heading':
            return [`${block.level <= 2 ? '.SH' : '.SS'} "${quoted(plainText(block.content))}"`];
        case 'paragraph':
            return ['.PP', textLine(inlineRoff(block.content, reference))];
        case 'code':
            return [
                '.PP',
                '.RS 4',
                '.nf',
                ...block.text.split('\n').map((line) => textLine(escapeCode(line))),
                '.fi',
                '.RE',
            ];
        case 'table':
            return tableRoff(block, reference);
        case 'list':
            return block.items.flatMap((item, index) =>
                itemRoff(item, block.ordered ? `${index + 1}.` : '\\(bu', reference),
            );
    }
}

function tableRoff(table: Extract<Block, { kind: 'table' }>, reference: ManReference): readonly string[] {
    return table.rows.flatMap((row) => {
        const [first = [], ...others] = row;
        const cells = others.flatMap((cell, index) => {
            if (cell.length === 0) {
                return [];
            }
            const column = others.length > 1 ? `${escapeText(plainText(table.header[index + 1] ?? []))}: ` : '';
            return [textLine(`${column}${inlineRoff(cell, reference)}`)];
        });
        return ['.TP', textLine(`\\fB${escapeText(plainText(first))}\\fR`), ...cells.flatMap(brokenBefore)];
    });
}

/** Every cell but the first starts a line of its own. */
function brokenBefore(line: string, index: number): readonly string[] {
    return index === 0 ? [line] : ['.br', line];
}

function itemRoff(item: ListItem, mark: string, reference: ManReference): readonly string[] {
    const [first, ...others] = item.blocks;
    const opening = first?.kind === 'paragraph' ? [textLine(inlineRoff(first.content, reference))] : [];
    const rest = first?.kind === 'paragraph' ? others : item.blocks;
    return [
        `.IP "${mark}" 4`,
        ...opening,
        ...(rest.length === 0 ? [] : ['.RS 4', ...blocksRoff(rest, reference), '.RE']),
    ];
}

function inlineRoff(content: readonly Inline[], reference: ManReference): string {
    return content.map((part) => partRoff(part, reference)).join('');
}

function partRoff(part: Inline, reference: ManReference): string {
    switch (part.kind) {
        case 'text':
            return escapeText(part.text);
        case 'code':
            return `\\fB${escapeCode(part.text)}\\fR`;
        case 'strong':
            return `\\fB${escapeText(plainText(part.children))}\\fR`;
        case 'link':
            return linkRoff(part, reference);
    }
}

function linkRoff(link: Extract<Inline, { kind: 'link' }>, reference: ManReference): string {
    const label = escapeText(plainText(link.children));
    const shown = reference(link.target);
    if (shown === undefined) {
        return label;
    }
    return `${label} (${/\(\d\)$/.test(shown) ? manName(shown) : escapeCode(shown)})`;
}

/** A line of text that a leading `.` or `'` does not turn into a request. */
function textLine(line: string): string {
    return /^[.']/.test(line) ? `\\&${line}` : line;
}

function quoted(text: string): string {
    return escapeText(text).replaceAll('"', '\\(dq');
}

function escapeText(text: string): string {
    return [...text.replaceAll('\\', '\\e')].map(escapeCharacter).join('');
}

/** Code and addresses keep the hyphens and quotes that readers copy, which roff would otherwise make typographic. */
function escapeCode(text: string): string {
    return escapeText(text)
        .replaceAll('-', '\\-')
        .replaceAll("'", '\\(aq')
        .replaceAll('`', '\\(ga')
        .replaceAll('^', '\\(ha')
        .replaceAll('~', '\\(ti');
}

function escapeCharacter(character: string): string {
    const code = character.codePointAt(0) ?? 0;
    return code < 128 ? character : `\\[u${code.toString(16).toUpperCase().padStart(4, '0')}]`;
}
