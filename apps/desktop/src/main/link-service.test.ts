import { mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type FileTarget, followLocalLinks, inspectPath, type LinkReader } from './file-links';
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
});

describe('LinkService: file links follow what their path leads to (SEC-06, P-106, P-113)', () => {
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

    it('does nothing for a link whose path leads to another computer through a link on the way (P-106)', async () => {
        const { links, opened, revealed } = service(undefined, 'win32', {
            [`${FOLDER}\\readme.txt`]: { kind: 'remote', path: `${FOLDER}\\readme.txt` },
        });
        await links.open(`${DOWNLOADS}/readme.txt`, false);
        expect([...opened, ...revealed]).toEqual([]);
    });

    it('shows HTML, SVG and XML in their folder, as a browser runs their scripts', async () => {
        const { links, opened, revealed } = service(undefined, 'win32');
        for (const name of ['index.html', 'page.htm', 'logo.svg', 'feed.xml']) {
            await links.open(`${DOWNLOADS}/${name}`, false);
        }
        expect(opened).toEqual([]);
        expect(revealed).toHaveLength(4);
    });

    it('opens folders with a dot on Linux, and shows a Windows folder named for a shell object', async () => {
        const linux = service(undefined, 'linux', {
            '/opt/release-1.2': { kind: 'directory', path: '/opt/release-1.2' },
        });
        await linux.links.open('file:///opt/release-1.2/', false);
        expect(linux.opened).toEqual(['file:///opt/release-1.2']);
        const clsid = `${FOLDER}\\x.{645FF040-5081-101B-9F08-00AA002F954E}`;
        const windows = service(undefined, 'win32', { [clsid]: { kind: 'directory', path: clsid } });
        await windows.links.open(`${DOWNLOADS}/x.%7B645FF040-5081-101B-9F08-00AA002F954E%7D`, false);
        expect(windows.opened).toEqual([]);
        expect(windows.revealed).toEqual([clsid]);
    });

    it('opens a link naming a host on macOS as this computer’s file, as ls --hyperlink names it (P-106)', async () => {
        const { links, opened } = service();
        await links.open('file://my-mac.local/home/me/notes.txt', false);
        expect(opened).toEqual(['file:///home/me/notes.txt']);
    });
});

/** A Windows file system of plain folders and the links `links` names, for following paths without the network. */
function reader(links: Readonly<Record<string, string>>): LinkReader & { readonly read: string[] } {
    const read: string[] = [];
    return {
        read,
        lstat: async (path) => {
            read.push(path);
            return { isSymbolicLink: () => path in links };
        },
        readlink: async (path) => links[path] ?? '',
    };
}

describe('followLocalLinks: Windows links followed without reaching another computer (P-106)', () => {
    it('replaces each link with what it names, absolute or relative to its folder', async () => {
        const links = reader({
            'C:\\repo\\node_modules\\pkg': '..\\.pnpm\\pkg@1\\node_modules\\pkg',
            'C:\\repo\\docs': 'D:\\shared\\docs',
        });
        expect(await followLocalLinks('C:\\repo\\node_modules\\pkg\\README.md', links)).toBe(
            'C:\\repo\\.pnpm\\pkg@1\\node_modules\\pkg\\README.md',
        );
        expect(await followLocalLinks('C:\\repo\\docs\\notes.md', links)).toBe('D:\\shared\\docs\\notes.md');
    });

    it('stops at a link to a share or a device path, before reading anything past it', async () => {
        for (const target of [
            '\\\\server\\share',
            '//server/share',
            '\\??\\UNC\\server\\share',
            '\\\\?\\UNC\\server\\share',
        ]) {
            const links = reader({ 'C:\\repo\\docs': target });
            expect(await followLocalLinks('C:\\repo\\docs\\notes.md', links), target).toBe('remote');
            expect(links.read).toEqual(['C:\\repo', 'C:\\repo\\docs']);
        }
        const device = reader({ 'C:\\repo\\docs': '\\\\?\\C:\\real\\docs' });
        expect(await followLocalLinks('C:\\repo\\docs\\notes.md', device)).toBe('C:\\real\\docs\\notes.md');
    });

    it('takes only a path from a drive or one relative to the link, so an NT path counts as another computer', async () => {
        const raw = [
            '\\Device\\Mup\\server\\share',
            '\\GLOBAL??\\UNC\\server\\share',
            '\\DosDevices\\UNC\\server\\share',
            '\\Device\\HarddiskVolume3\\Windows',
            'C:relative',
        ];
        for (const target of raw) {
            const links = reader({ 'C:\\repo\\docs': target });
            expect(await followLocalLinks('C:\\repo\\docs\\notes.md', links), target).toBe('remote');
        }
        const unreadable: LinkReader = {
            lstat: async () => ({ isSymbolicLink: () => true }),
            readlink: async () => {
                throw new Error('EINVAL');
            },
        };
        expect(await followLocalLinks('C:\\repo\\notes.md', unreadable)).toBe('remote');
    });

    it('gives up on a loop of links', async () => {
        const links = reader({ 'C:\\a': 'C:\\b', 'C:\\b': 'C:\\a' });
        expect(await followLocalLinks('C:\\a\\notes.md', links)).toBe('remote');
    });
});

describe('inspectPath: what a path leads to', () => {
    it('follows a path to a file, a folder or nothing', async () => {
        const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'trc-inspect-')));
        const file = join(folder, 'notes.txt');
        writeFileSync(file, '');
        expect(await inspectPath(file)).toEqual({ kind: 'file', path: file });
        expect(await inspectPath(folder)).toEqual({ kind: 'directory', path: folder });
        expect(await inspectPath(join(folder, 'missing'))).toEqual({ kind: 'missing', path: join(folder, 'missing') });
    });

    it.runIf(process.platform === 'win32')('follows a junction on Windows to what it names', async () => {
        const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'trc-inspect-')));
        const real = join(folder, 'real');
        mkdirSync(real);
        writeFileSync(join(real, 'notes.md'), '');
        symlinkSync(real, join(folder, 'junction'), 'junction');
        expect(await inspectPath(join(folder, 'junction', 'notes.md'))).toEqual({
            kind: 'file',
            path: join(real, 'notes.md'),
        });
    });

    it.runIf(process.platform === 'win32')('leaves a real link to a share unfollowed on Windows', async (context) => {
        const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'trc-inspect-')));
        const docs = join(folder, 'docs');
        try {
            symlinkSync('\\\\trc-probe.invalid\\share', docs, 'dir');
        } catch {
            context.skip('this account may not create symbolic links');
        }
        expect(await inspectPath(join(docs, 'notes.md'))).toEqual({ kind: 'remote', path: join(docs, 'notes.md') });
    });

    it.skipIf(process.platform === 'win32')('follows a symbolic link to what it names', async () => {
        const folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'trc-inspect-')));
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

    it('keeps the user’s file aside when trusting a site replaces one with entries it cannot use', async () => {
        const written = JSON.stringify(['https://github.com/trc/', { prefix: 'https://later.example' }]);
        const { home, links } = service(written);
        await links.open('https://google.com/a', true);
        const stored = JSON.parse(readFileSync(join(home, 'accept_urls.json'), 'utf8'));
        expect(stored).toEqual(['https://github.com/trc/', 'https://google.com']);
        expect(readFileSync(join(home, 'accept_urls.unusable-1.json'), 'utf8')).toBe(written);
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
