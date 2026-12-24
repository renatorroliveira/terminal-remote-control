/**
 * Downloads the pinned Hugo (P-152), which builds the website, verifies the archive's SHA-256 and unpacks it into the build
 * cache. The hashes are those of the release's own checksums file, which GitHub's digests of the files match.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The pinned version, released on 2026-12-08. */
export const HUGO_VERSION = '0.172.0';

/** A release archive and its SHA-256. */
export interface HugoArchive {
    readonly file: string;
    readonly sha256: string;
}

/** The archive for each system and processor the site is built on. */
export const HUGO_ARCHIVES: Readonly<Record<string, HugoArchive>> = {
    'linux-x64': {
        file: `hugo_${HUGO_VERSION}_linux-amd64.tar.gz`,
        sha256: '6c945801f805c730c37dfc6ab98a06f98bd75f105bb5f9d8ce8ad4c1b7f15034',
    },
    'linux-arm64': {
        file: `hugo_${HUGO_VERSION}_linux-arm64.tar.gz`,
        sha256: 'df53a369510ea651555eb07f3146783015839ef5135b03ab8dff0f1a6d4285bf',
    },
    'darwin-arm64': {
        file: `hugo_${HUGO_VERSION}_darwin-universal.pkg`,
        sha256: '1585ddf37e35cbb3e35e9097cba7a34f568b872566ec0ab3147e55deb469ca40',
    },
    'darwin-x64': {
        file: `hugo_${HUGO_VERSION}_darwin-universal.pkg`,
        sha256: '1585ddf37e35cbb3e35e9097cba7a34f568b872566ec0ab3147e55deb469ca40',
    },
    'win32-x64': {
        file: `hugo_${HUGO_VERSION}_windows-amd64.zip`,
        sha256: '60f32e9d837b3c606e52900f86ecdecae074f7c8e4a391eccd3b700b8f630155',
    },
    'win32-arm64': {
        file: `hugo_${HUGO_VERSION}_windows-arm64.zip`,
        sha256: '47265fae549bdea3e1344cf5f86c24d3282ff009aadbef4491b14b7fb5c63192',
    },
};

/** The build cache's folder for the pinned version. */
export function hugoFolder(env: NodeJS.ProcessEnv = process.env): string {
    const cache = env['TRC_CACHE_DIR'] ?? join(env['XDG_CACHE_HOME'] ?? join(homedir(), '.cache'), 'trc');
    return join(cache, 'hugo', `${HUGO_VERSION}-${process.platform}-${process.arch}`);
}

/** Throws unless `bytes` are those of `archive`. */
export function verifyArchive(bytes: Uint8Array, archive: HugoArchive): void {
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== archive.sha256) {
        throw new Error(`${archive.file} has SHA-256 ${actual}, not ${archive.sha256}`);
    }
}

/** The pinned Hugo's program, downloaded and verified first when the cache lacks it. */
export async function fetchHugo(env: NodeJS.ProcessEnv = process.env): Promise<string> {
    const archive = HUGO_ARCHIVES[`${process.platform}-${process.arch}`];
    if (archive === undefined) {
        throw new Error(`the website can't be built on ${process.platform} ${process.arch}`);
    }
    const folder = hugoFolder(env);
    const stamp = join(folder, 'verified');
    const program = join(folder, 'hugo', programPath());
    if (existsSync(program) && existsSync(stamp) && readFileSync(stamp, 'utf8') === archive.sha256) {
        return program;
    }
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    const url = `https://github.com/gohugoio/hugo/releases/download/v${HUGO_VERSION}/${archive.file}`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`downloading ${url} failed: ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    verifyArchive(bytes, archive);
    const file = join(folder, archive.file);
    writeFileSync(file, bytes);
    unpack(file, join(folder, 'hugo'));
    writeFileSync(stamp, archive.sha256);
    return program;
}

function programPath(): string {
    return { darwin: 'Payload/hugo', win32: 'hugo.exe' }[process.platform as string] ?? 'hugo';
}

/** Unpacks `file` into the new folder `target`: a package with macOS's own tool, any other archive with tar. */
function unpack(file: string, target: string): void {
    if (process.platform === 'darwin') {
        execFileSync('/usr/sbin/pkgutil', ['--expand-full', file, target], { stdio: 'inherit' });
        return;
    }
    mkdirSync(target);
    const tar =
        process.platform === 'win32' ? join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    execFileSync(tar, ['-xf', file, '-C', target], { stdio: 'inherit', windowsHide: true });
}
