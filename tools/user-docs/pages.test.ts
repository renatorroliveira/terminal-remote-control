import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../apps/desktop/src/shared/settings';
import { bindBook } from './book';
import { renderHtml } from './html';
import { GUIDE_FOLDER, guideTarget, readGuide, readPage, repositoryPath } from './pages';

const FRONT = "---\ntitle: 'Hosts'\ndescription: \"What's a host\"\nweight: 30\n---\n\n";

describe('the pages of the guide (P-151)', () => {
    it('reads the front matter in either quotes, and names the page after its file or folder', () => {
        expect(readPage('hosts.md', `${FRONT}Text.`)).toMatchObject({
            slug: 'hosts',
            title: 'Hosts',
            description: "What's a host",
            weight: 30,
            howTo: false,
        });
        expect(readPage('how-to/_index.md', FRONT)).toMatchObject({ slug: 'how-to', howTo: true });
        expect(readPage('_index.md', FRONT).slug).toBe('user-guide');
        expect(readPage('a.md', "---\ntitle: 'It''s'\ndescription: 'x'\nweight: 1\n---\n").title).toBe("It's");
    });

    it('refuses a page without its front matter, or with a line it does not know', () => {
        expect(() => readPage('hosts.md', 'Text.')).toThrow(/no front matter/);
        expect(() => readPage('hosts.md', `${FRONT}\nSince\n2024. It`)).toThrow(/^hosts\.md: .*starts at 1/);
        expect(() => readPage('hosts.md', FRONT.replace('weight: 30', 'draft: true'))).toThrow(/draft: true/);
        expect(() => readPage('hosts.md', FRONT.replace("title: 'Hosts'\n", ''))).toThrow(/no title/);
    });

    it('follows links between files', () => {
        expect(guideTarget('../settings.md#sound', 'how-to/nvda.md')).toEqual({ path: 'settings.md', anchor: 'sound' });
        expect(guideTarget('#links', 'terminal.md')).toEqual({ path: 'terminal.md', anchor: 'links' });
        expect(guideTarget('https://example.com', 'terminal.md')).toBeUndefined();
    });
});

describe('the guide itself', () => {
    const pages = readGuide();

    it('gives each page a slug, a weight and a description that fits a search result', () => {
        expect(new Set(pages.map((page) => page.slug)).size).toBe(pages.length);
        for (const page of pages) {
            expect(page.description.length, repositoryPath(page)).toBeGreaterThanOrEqual(70);
            expect(page.description.length, repositoryPath(page)).toBeLessThanOrEqual(160);
        }
    });

    it('starts each page’s headings at the second level and skips none', () => {
        for (const page of pages) {
            const levels = page.blocks.flatMap((block) => (block.kind === 'heading' ? [block.level] : []));
            const skipped = levels.filter((level, index) => level > (levels[index - 1] ?? 1) + 1 || level < 2);
            expect(skipped, repositoryPath(page)).toEqual([]);
        }
    });

    it('has a target for every link inside it', () => {
        const book = bindBook(pages);
        const html = renderHtml(book.blocks, book.resolve);
        const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
        const targets = [...html.matchAll(/ href="#([^"]+)"/g)].map((match) => match[1]);
        expect(targets.filter((target) => !ids.includes(target))).toEqual([]);
        expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    });

    it('explains every key of config.json', () => {
        const settings = readFileSync(resolve(GUIDE_FOLDER, 'settings.md'), 'utf8');
        const { terminalAppearance, ...settingsOfTheirOwn } = DEFAULT_SETTINGS;
        const appearance = Object.keys(terminalAppearance).map((key) => `terminalAppearance.${key}`);
        const keys = [...Object.keys(settingsOfTheirOwn), ...appearance];
        expect(keys.length).toBeGreaterThan(25);
        expect(keys.filter((key) => !settings.includes(`\`${key}\``))).toEqual([]);
    });
});
