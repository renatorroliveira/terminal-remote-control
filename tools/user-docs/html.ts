import { type Block, type Inline, type ListItem, plainText } from './markdown.ts';

/** How links render: the address a Markdown target becomes. */
export type LinkResolver = (target: string) => string;

/** A whole page: its title, its stylesheet and what its `<main>` holds. */
export interface HtmlPage {
    readonly title: string;
    readonly stylesheet: string;
    readonly blocks: readonly Block[];
    readonly resolve: LinkResolver;
}

/** The HTML of `blocks`, one element per line group. */
export function renderHtml(blocks: readonly Block[], resolve: LinkResolver): string {
    return blocks.map((block) => blockHtml(block, resolve)).join('\n');
}

/** A whole accessible page: its language, its title, the stylesheet, and the content in `<main>`. */
export function renderPage({ title, stylesheet, blocks, resolve }: HtmlPage): string {
    return [
        '<!doctype html>',
        '<html lang="en">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<title>${escapeHtml(title)}</title>`,
        `<link rel="stylesheet" href="${escapeHtml(stylesheet)}">`,
        '</head>',
        '<body>',
        '<main>',
        renderHtml(blocks, resolve),
        '</main>',
        '</body>',
        '</html>',
        '',
    ].join('\n');
}

function blockHtml(block: Block, resolve: LinkResolver): string {
    switch (block.kind) {
        case 'heading':
            return `<h${block.level} id="${block.id}">${inlineHtml(block.content, resolve)}</h${block.level}>`;
        case 'paragraph':
            return `<p>${inlineHtml(block.content, resolve)}</p>`;
        case 'code': {
            const language = block.language === '' ? '' : ` class="language-${block.language}"`;
            return `<pre><code${language}>${escapeHtml(block.text)}</code></pre>`;
        }
        case 'table':
            return tableHtml(block, resolve);
        case 'list': {
            const tag = block.ordered ? 'ol' : 'ul';
            return [`<${tag}>`, ...block.items.map((item) => itemHtml(item, block.tight, resolve)), `</${tag}>`].join(
                '\n',
            );
        }
    }
}

/**
 * A table whose cells name their columns, for the stylesheet to show each row as a block in a narrow window. Explicit roles
 * keep it a table for assistive technology, which browsers forget once its display changes.
 */
function tableHtml(table: Extract<Block, { kind: 'table' }>, resolve: LinkResolver): string {
    const headers = table.header.map((cell) => `<th scope="col" role="columnheader">${inlineHtml(cell, resolve)}</th>`);
    const rows = table.rows.map((row) => {
        const shown = row.map((cell, index) => {
            const column = escapeHtml(plainText(table.header[index] ?? []));
            return `<td role="cell" data-column="${column}">${inlineHtml(cell, resolve)}</td>`;
        });
        return `<tr role="row">${shown.join('')}</tr>`;
    });
    return [
        '<table role="table">',
        `<thead role="rowgroup"><tr role="row">${headers.join('')}</tr></thead>`,
        '<tbody role="rowgroup">',
        ...rows,
        '</tbody>',
        '</table>',
    ].join('\n');
}

function itemHtml(item: ListItem, tight: boolean, resolve: LinkResolver): string {
    const shown = item.blocks.map((block) =>
        tight && block.kind === 'paragraph' ? inlineHtml(block.content, resolve) : blockHtml(block, resolve),
    );
    return `<li>${shown.join('\n')}</li>`;
}

function inlineHtml(content: readonly Inline[], resolve: LinkResolver): string {
    return content.map((part) => partHtml(part, resolve)).join('');
}

function partHtml(part: Inline, resolve: LinkResolver): string {
    switch (part.kind) {
        case 'text':
            return escapeHtml(part.text);
        case 'code':
            return `<code>${escapeHtml(part.text)}</code>`;
        case 'strong':
            return `<strong>${inlineHtml(part.children, resolve)}</strong>`;
        case 'link':
            return `<a href="${escapeHtml(resolve(part.target))}">${inlineHtml(part.children, resolve)}</a>`;
    }
}

function escapeHtml(text: string): string {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
