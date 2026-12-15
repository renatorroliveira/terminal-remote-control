import { mkdtempSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type FileTarget, inspectPath } from './file-links';
import { LinkService } from './link-service';

/** Windows has no POSIX modes; the user profile's ACL keeps these files private there (SEC-02, E6). */
const POSIX_MODES = process.platform !== 'win32';

/** A path's target in a test: a file at the same path unless `targets` says otherwise. */
type Targets = Readonly<Record<string, FileTarget>>;

function service(contents?: string, platform: NodeJS.Platform = 'darwin', targets: Targets = {}) {
    const home = mkdtempSync(join(tmpdir(), 'trc-links-'));
    if (contents !== undefined) {
        writeFileSync(join(home, 'accept_urls.json'), contents);
    }
    const opened: string[] = [];
    const revealed: string[] = [];
    const inspected: string[] = [];
    const open = async (url: string): Promise<void> => {
        opened.push(url);
    };
    const files = {
        reveal: (path: string) => revealed.push(path),
        inspect: async (path: string): Promise<FileTarget> => {
            inspected.push(path);
            return targets[path] ?? { kind: 'file', path };
        },
    };
    return { home, links: new LinkService(home, open, platform, files), opened, revealed, inspected };
}

const DOWNLOADS = 'file:///E:/Accounts/someone/Downloads';
const FOLDER = 'E:\\Accounts\\someone\\Downloads';

describe('LinkService: file links open documents and folders only (SEC-06, P-113)', () => {
    it('opens a document or a folder on Windows, and shows anything else in its folder', async () => {
        const { links, opened, revealed } = service(undefined, 'win32', {
            [`${FOLDER}\\project`]: { kind: 'directory', path: `${FOLDER}\\project` },
            [`${FOLDER}\\gone.txt`]: { kind: 'missing', path: `${FOLDER}\\gone.txt` },
        });
        for (const name of ['notes.md', 'invoice.exe', 'run.py', 'build.sh', 'Tools.lnk', 'deploy.application', 'x']) {
            await links.open(`${DOWNLOADS}/${name}`, false);
        }
        await links.open(`${DOWNLOADS}/project`, false);
        await links.open(`${DOWNLOADS}/gone.txt`, false);
        expect(opened).toEqual([`${DOWNLOADS}/notes.md`, `${DOWNLOADS}/project`]);
        expect(revealed).toEqual(
            ['invoice.exe', 'run.py', 'build.sh', 'Tools.lnk', 'deploy.application', 'x', 'gone.txt'].map(
                (name) => `${FOLDER}\\${name}`,
            ),
        );
    });

    it('reads a Windows path as Windows does, without trailing separators, dots or spaces', async () => {
        const { links, opened, revealed, inspected } = service(undefined, 'win32');
        for (const spelling of ['setup.cmd/', 'setup.cmd/.', 'setup.cmd.%20', 'SETUP.CMD']) {
            await links.open(`${DOWNLOADS}/${spelling}`, false);
        }
        expect(opened).toEqual([]);
        expect(inspected).toEqual([...Array(3).fill(`${FOLDER}\\setup.cmd`), `${FOLDER}\\SETUP.CMD`]);
        expect(revealed).toEqual(inspected);
    });

    it('does nothing for an alternate data stream or a path Windows cannot name', async () => {
        const { links, opened, revealed, inspected } = service(undefined, 'win32');
        await links.open(`${DOWNLOADS}/notes.txt:run.exe`, false);
        await links.open(`${DOWNLOADS}/a%2Fb.txt`, false);
        await links.open(`${DOWNLOADS}/setup.cmd%5C`, false);
        expect([...opened, ...revealed, ...inspected]).toEqual([]);
    });

    it('opens what a link leads to, so a document named like one but linking to a program is shown instead', async () => {
        const { links, opened, revealed } = service(undefined, 'darwin', {
            '/home/me/readme.md': { kind: 'directory', path: '/Applications/Installer.app' },
            '/home/me/notes.md': { kind: 'file', path: '/home/me/real/notes.md' },
        });
        await links.open('file:///home/me/readme.md', false);
        await links.open('file:///home/me/notes.md', false);
        expect(revealed).toEqual(['/Applications/Installer.app']);
        expect(opened).toEqual(['file:///home/me/real/notes.md']);
    });

    it('shows an app bundle or a file with no document type in its folder on macOS, and opens plain folders', async () => {
        const { links, opened, revealed } = service(undefined, 'darwin', {
            '/home/me/Downloads/Installer.app': { kind: 'directory', path: '/home/me/Downloads/Installer.app' },
            '/home/me/project': { kind: 'directory', path: '/home/me/project' },
        });
        await links.open('file:///home/me/Downloads/Installer.app/', false);
        await links.open('file:///home/me/run.command', false);
        await links.open('file:///home/me/bin/tool', false);
        await links.open('file:///home/me/project/', false);
        await links.open('https://example.com/setup.exe', false);
        expect(revealed).toEqual(['/home/me/Downloads/Installer.app', '/home/me/run.command', '/home/me/bin/tool']);
        expect(opened).toEqual(['file:///home/me/project', 'https://example.com/setup.exe']);
    });

    it('opens a link naming a host on macOS as this computer’s file, as ls --hyperlink names it (P-106)', async () => {
        const { links, opened } = service();
        await links.open('file://my-mac.local/home/me/notes.txt', false);
        expect(opened).toEqual(['file:///home/me/notes.txt']);
    });
});

describe('inspectPath: what a path leads to', () => {
    it('follows a path to a file, a folder or nothing', async () => {
        const folder = realpathSync(mkdtempSync(join(tmpdir(), 'trc-inspect-')));
        const file = join(folder, 'notes.txt');
        writeFileSync(file, '');
        expect(await inspectPath(file)).toEqual({ kind: 'file', path: file });
        expect(await inspectPath(folder)).toEqual({ kind: 'directory', path: folder });
        expect(await inspectPath(join(folder, 'missing'))).toEqual({ kind: 'missing', path: join(folder, 'missing') });
    });

    it.skipIf(process.platform === 'win32')('follows a symbolic link to what it names', async () => {
        const folder = realpathSync(mkdtempSync(join(tmpdir(), 'trc-inspect-')));
        const program = join(folder, 'program');
        writeFileSync(program, '');
        symlinkSync(program, join(folder, 'notes.md'));
        expect(await inspectPath(join(folder, 'notes.md'))).toEqual({ kind: 'file', path: program });
    });
});

describe('LinkService on Windows: no network shares (SEC-06.2, P-106)', () => {
    it('refuses a file link naming a host, which Windows would open over SMB, and opens local files', async () => {
        const { links, opened } = service(undefined, 'win32');
        expect(await links.check('file://fileserver/share/notes.txt')).toBeUndefined();
        await links.open('file://fileserver/share/notes.txt', false);
        expect(await links.check('file:///C:/Users/notes.txt')).toMatchObject({ target: 'file:///C:/Users/notes.txt' });
        expect(await links.check('file://localhost/C:/notes.txt')).toBeDefined();
        await links.open('file:///C:/Users/notes.txt', false);
        expect(opened).toEqual(['file:///C:/Users/notes.txt']);
    });

    it('refuses the spellings of a network share without a host, which Windows opens as UNC paths too', async () => {
        const { links } = service(undefined, 'win32');
        for (const target of [
            'file:////fileserver/share/a.txt',
            'file://///fileserver/share/a.txt',
            'file://localhost//fileserver/share/a.txt',
            'file:///\\\\fileserver\\share\\a.txt',
            'file:///%5C%5Cfileserver%5Cshare/a.txt',
        ]) {
            expect(await links.check(target), target).toBeUndefined();
        }
    });

    it('leaves file links with a host to macOS, where ls --hyperlink names the computer itself', async () => {
        const { links } = service();
        expect(await links.check('file://my-mac/Users/notes.txt')).toBeDefined();
    });
});

describe('LinkService: opening links from the terminal (US-1.12.3, US-1.12.4, SEC-06.2)', () => {
    it('reports a link as untrusted with the origin it may trust, and opens it once confirmed', async () => {
        const { links, opened } = service();
        expect(await links.check('https://google.com/search?q=trc')).toEqual({
            target: 'https://google.com/search?q=trc',
            origin: 'https://google.com',
            trusted: false,
        });
        await links.open('https://google.com/search?q=trc', false);
        expect(opened).toEqual(['https://google.com/search?q=trc']);
    });

    it('keeps a trusted origin in accept_urls.json, readable only by the user, and trusts its links after', async () => {
        const { home, links, opened } = service();
        await links.open('https://google.com/a', true);
        expect(JSON.parse(readFileSync(join(home, 'accept_urls.json'), 'utf8'))).toEqual(['https://google.com']);
        if (POSIX_MODES) {
            expect(statSync(join(home, 'accept_urls.json')).mode & 0o777).toBe(0o600);
        }
        expect((await links.check('https://google.com/b'))?.trusted).toBe(true);
        expect((await links.check('https://google.com.evil.example/b'))?.trusted).toBe(false);
        await links.open('https://google.com/b', true);
        expect(JSON.parse(readFileSync(join(home, 'accept_urls.json'), 'utf8'))).toEqual(['https://google.com']);
        expect(opened).toEqual(['https://google.com/a', 'https://google.com/b']);
    });

    it('trusts prefixes the user wrote in the file, and ignores entries it cannot use', async () => {
        const { links } = service(JSON.stringify(['https://github.com/trc/', 42, 'ssh://build']));
        expect((await links.check('https://github.com/trc/issues'))?.trusted).toBe(true);
        expect((await links.check('ssh://build/home'))?.trusted).toBe(true);
        expect((await links.check('https://github.com/other'))?.trusted).toBe(false);
    });

    it('treats an unreadable file as no trusted prefixes', async () => {
        const { links } = service('{ not json');
        expect((await links.check('https://google.com'))?.trusted).toBe(false);
    });

    it('refuses targets it must never open, and never trusts a link without a host', async () => {
        const { home, links, opened } = service();
        expect(await links.check('javascript:alert(1)')).toBeUndefined();
        await links.open('javascript:alert(1)', true);
        await links.open('mailto:dev@example.com', true);
        expect(opened).toEqual(['mailto:dev@example.com']);
        expect(() => readFileSync(join(home, 'accept_urls.json'))).toThrow();
    });
});
