import { describe, expect, it } from 'vitest';
import { detectLinks, fileUrl } from './link-detector';

describe('detectLinks: URLs in terminal text (US-1.12.3)', () => {
    it('finds a URL and where it sits in the text, without the punctuation that ends the sentence', () => {
        const target = 'https://example.com/a?b=1';
        const text = `see ${target}. Then`;
        expect(detectLinks(text)).toEqual([
            { start: text.indexOf(target), end: text.indexOf(target) + target.length, text: target, target },
        ]);
    });

    it('finds URLs of any scheme, and mail links', () => {
        expect(
            detectLinks('ssh://build:22 vscode://file/x mailto:dev@example.com,').map((link) => link.target),
        ).toEqual(['ssh://build:22', 'vscode://file/x', 'mailto:dev@example.com']);
    });

    it('keeps parentheses the URL opens itself, and drops ones around it', () => {
        expect(detectLinks('(https://en.wikipedia.org/wiki/Rust_(language))').map((link) => link.target)).toEqual([
            'https://en.wikipedia.org/wiki/Rust_(language)',
        ]);
        expect(detectLinks('<https://example.com> "https://example.org"').map((link) => link.target)).toEqual([
            'https://example.com',
            'https://example.org',
        ]);
    });

    it('finds nothing in text without a scheme', () => {
        expect(detectLinks('example.com and /home/dev/notes.md and C: drive')).toEqual([]);
    });
});

describe('detectLinks: untrusted text (SEC-06.4)', () => {
    it('ends a URL at a bidirectional formatting character, so it cannot read as another', () => {
        expect(detectLinks('https://good.example\u202elave/moc.live//:sptth').map((link) => link.target)).toEqual([
            'https://good.example',
        ]);
    });
});

describe('detectLinks: file paths on This computer (US-1.12.3)', () => {
    it('finds Windows drive paths as file URLs, ending where a name cannot go on', () => {
        const text = 'PS C:\\Accounts\\me> notepad C:\\Accounts\\me\\notes.txt, then D:\\.';
        expect(detectLinks(text, 'windows').map((link) => [link.text, link.target])).toEqual([
            ['C:\\Accounts\\me', 'file:///C:/Accounts/me'],
            ['C:\\Accounts\\me\\notes.txt', 'file:///C:/Accounts/me/notes.txt'],
            ['D:\\', 'file:///D:/'],
        ]);
    });

    it('finds absolute POSIX paths, but not relative or home paths, fractions or the paths inside URLs', () => {
        const text = 'open /home/me/My%20notes/a.md and ./b, ~/c, 1/2, https://x.example/d/e (/tmp/f).';
        expect(detectLinks(text, 'posix').map((link) => [link.text, link.target])).toEqual([
            ['/home/me/My%20notes/a.md', 'file:///home/me/My%2520notes/a.md'],
            ['https://x.example/d/e', 'https://x.example/d/e'],
            ['/tmp/f', 'file:///tmp/f'],
        ]);
    });

    it('finds no paths where none is asked for, as on another host', () => {
        expect(detectLinks('C:\\Accounts\\me /home/me')).toEqual([]);
    });

    it('percent-encodes each name of the path', () => {
        expect(fileUrl('C:\\a b\\#c', 'windows')).toBe('file:///C:/a%20b/%23c');
        expect(fileUrl('/a b/é', 'posix')).toBe('file:///a%20b/%C3%A9');
    });
});
