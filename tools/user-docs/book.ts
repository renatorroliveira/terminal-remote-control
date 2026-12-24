import { APP_IDENTITY } from '../../apps/desktop/src/shared/app-identity.ts';
import type { LinkResolver } from './html.ts';
import type { Block, Inline } from './markdown.ts';
import { FIRST_PAGE, type GuidePage, guideTarget } from './pages.ts';

/** The whole guide as one page, for the app's Help window and the PDF. */
export interface Book {
    readonly title: string;
    readonly blocks: readonly Block[];
    readonly resolve: LinkResolver;
}

/** The guide's title. */
export const GUIDE_TITLE = `${APP_IDENTITY.productName} user guide`;

/**
 * The guide's pages as one document (A11Y-10.4): its title, the first page's text, a table of contents, then every
 * page under a heading that has the page's slug as its id. The how-to pages sit one level below the page that lists
 * them. A heading inside a page has the page's slug before its own id, as several pages have the same headings.
 */
export function bindBook(pages: readonly GuidePage[]): Book {
    const [first, ...others] = pages;
    if (first?.slug !== FIRST_PAGE) {
        throw new Error('the guide has no first page, _index.md');
    }
    const blocks = [
        heading(1, FIRST_PAGE, GUIDE_TITLE),
        ...first.blocks.map((block) => placed(block, first, 0)),
        heading(2, 'contents', 'Contents'),
        contents(others),
        ...others.flatMap((page) => [
            heading(depthOf(page), page.slug, page.title),
            ...page.blocks.map((block) => placed(block, page, depthOf(page) - 1)),
        ]),
    ];
    return { title: GUIDE_TITLE, blocks, resolve: (target) => target };
}

/** The id of `anchor` of the page `slug` in the book. */
export function bookId(slug: string, anchor: string): string {
    return anchor === '' ? slug : `${slug}-${anchor}`;
}

function depthOf(page: GuidePage): number {
    return page.howTo && page.slug !== 'how-to' ? 3 : 2;
}

function heading(level: number, id: string, text: string): Block {
    return { kind: 'heading', level, id, content: [{ kind: 'text', text }] };
}

function contents(pages: readonly GuidePage[]): Block {
    const items = (listed: readonly GuidePage[]): Extract<Block, { kind: 'list' }> => ({
        kind: 'list',
        ordered: false,
        items: listed.map((page) => ({
            tight: true,
            blocks: [
                { kind: 'paragraph', content: [link(`#${page.slug}`, page.title)] },
                ...(page.slug === 'how-to' ? [items(pages.filter((other) => depthOf(other) === 3))] : []),
            ],
        })),
    });
    return items(pages.filter((page) => depthOf(page) === 2));
}

function link(target: string, text: string): Inline {
    return { kind: 'link', target, children: [{ kind: 'text', text }] };
}

/** `block` of `page` as it stands in the book: headings `deeper`, and links to the guide's pages inside the book. */
function placed(block: Block, page: GuidePage, deeper: number): Block {
    const inline = (content: readonly Inline[]): readonly Inline[] => content.map((part) => placedInline(part, page));
    switch (block.kind) {
        case 'heading':
            return {
                ...block,
                level: block.level + deeper,
                id: bookId(page.slug, block.id),
                content: inline(block.content),
            };
        case 'paragraph':
            return { ...block, content: inline(block.content) };
        case 'code':
            return block;
        case 'table':
            return { ...block, header: block.header.map(inline), rows: block.rows.map((row) => row.map(inline)) };
        case 'list':
            return { ...block, items: block.items.map((item) => placedItem(item, page, deeper)) };
    }
}

function placedItem(
    item: Extract<Block, { kind: 'list' }>['items'][number],
    page: GuidePage,
    deeper: number,
): Extract<Block, { kind: 'list' }>['items'][number] {
    return { ...item, blocks: item.blocks.map((block) => placed(block, page, deeper)) };
}

function placedInline(part: Inline, page: GuidePage): Inline {
    if (part.kind === 'strong') {
        return { ...part, children: part.children.map((child) => placedInline(child, page)) };
    }
    if (part.kind !== 'link') {
        return part;
    }
    const target = guideTarget(part.target, page.path);
    return target === undefined ? part : { ...part, target: `#${bookId(slugOf(target.path), target.anchor)}` };
}

function slugOf(path: string): string {
    if (path === '_index.md') {
        return FIRST_PAGE;
    }
    const parts = path.replace(/(?:\/_index)?\.md$/, '').split('/');
    return parts.at(-1) ?? path;
}
