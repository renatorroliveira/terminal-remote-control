import { lstat, readlink, realpath, stat } from 'node:fs/promises';
import { posix, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * The file types a `file:` link opens in the app the OS assigns to them (US-1.12.3): documents, data, images, media
 * and source files, whose usual apps show or edit them. Anything else, such as a program, a script, a shortcut, an
 * installer or a type left out here, is shown in its folder instead, as opening it might run it, and terminal output
 * is untrusted (SEC-06, P-113). Script sources, `.js` first (Windows runs it), are left out for that reason, and so are
 * HTML, SVG and XML, which a browser opens with their scripts.
 */
const DOCUMENT_TYPES: ReadonlySet<string> = new Set([
    ...['txt', 'text', 'md', 'markdown', 'rst', 'adoc', 'log', 'csv', 'tsv', 'json', 'jsonc', 'json5', 'ndjson'],
    ...['yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'diff', 'patch'],
    ...['pdf', 'epub', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'],
    ...['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'ico', 'heic', 'heif', 'avif'],
    ...['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'mp4', 'm4v', 'mov', 'mkv', 'webm', 'avi'],
    ...['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'cs', 'rs', 'go', 'java', 'kt', 'swift', 'zig', 'css', 'scss', 'sass'],
    ...['less', 'ts', 'tsx', 'mts', 'cts', 'sql', 'proto', 'graphql', 'gql', 'vue', 'svelte'],
]);

/** What a path leads to once links are followed: its real path, and whether it is a file, a folder or neither. */
export interface FileTarget {
    /** `remote`: a link on the way leads to another computer, or there are too many links to follow (P-106). */
    readonly kind: 'file' | 'directory' | 'other' | 'missing' | 'remote';
    readonly path: string;
}

/** The calls a Windows path's links are followed with, one at a time. */
export interface LinkReader {
    readonly lstat: (path: string) => Promise<{ isSymbolicLink(): boolean }>;
    readonly readlink: (path: string) => Promise<string>;
}

/** More links than this in one path is a loop. */
const MOST_LINKS = 40;

/** Finds what a path leads to. */
export type InspectPath = (path: string) => Promise<FileTarget>;

/** What to do with a `file:` link: open a URL, show a file in its folder, or nothing. */
export type FileLinkAction =
    | { readonly kind: 'open'; readonly url: string }
    | { readonly kind: 'reveal'; readonly path: string }
    | { readonly kind: 'ignore' };

/**
 * Follows links in `path` and says what it leads to; anything that cannot be read is missing. On Windows, the links
 * are read one by one first, and a path with one that leads to another computer is not followed at all, as following
 * it would reach that computer over SMB with the user's credentials (P-106).
 */
export async function inspectPath(path: string, platform: NodeJS.Platform = process.platform): Promise<FileTarget> {
    if (platform === 'win32') {
        const followed = await followLocalLinks(path, { lstat, readlink });
        if (followed === 'remote' || isUncPath(followed)) {
            return { kind: 'remote', path };
        }
    }
    try {
        const real = await realpath(path);
        if (platform === 'win32' && isUncPath(real)) {
            return { kind: 'remote', path };
        }
        const found = await stat(real);
        const kind = found.isFile() ? 'file' : found.isDirectory() ? 'directory' : 'other';
        return { kind, path: real };
    } catch {
        return { kind: 'missing', path };
    }
}

/**
 * What to do with the `file:` link `link` on `platform`: open it only when it leads to a document type, or to a plain
 * folder; show anything else in its folder. A link that names no path on this OS, or an alternate data stream on
 * Windows, does nothing.
 */
export async function fileLinkAction(
    link: string,
    platform: NodeJS.Platform,
    inspect: InspectPath,
): Promise<FileLinkAction> {
    const windows = platform === 'win32';
    const path = linkPath(link, windows);
    if (path === undefined) {
        return { kind: 'ignore' };
    }
    const target = await inspect(path);
    if (target.kind === 'remote') {
        return { kind: 'ignore' };
    }
    if (target.kind === 'file' && DOCUMENT_TYPES.has(extensionOf(target.path, windows))) {
        return { kind: 'open', url: pathToFileURL(target.path, { windows }).href };
    }
    if (target.kind === 'directory' && opensAsFolder(target.path, platform)) {
        return { kind: 'open', url: pathToFileURL(target.path, { windows }).href };
    }
    return { kind: 'reveal', path: target.path };
}

/**
 * Whether a folder opens as a folder: on macOS one with an extension may be a bundle, such as an app, which opening
 * runs; on Windows one named `x.{CLSID}` opens as the shell object that CLSID names.
 */
function opensAsFolder(path: string, platform: NodeJS.Platform): boolean {
    const windows = platform === 'win32';
    const extension = extensionOf(path, windows);
    if (platform === 'darwin') {
        return extension === '';
    }
    return !(windows && extension.startsWith('{'));
}

/**
 * The Windows path `path` with every link on the way replaced by what it names, read link by link, without following
 * any: 'remote' as soon as one names another computer (`\\server\share`, `\\?\UNC\…`) or a device path, or when
 * there are too many to follow. A part that cannot be read ends the walk, with the rest of the path as given.
 */
export async function followLocalLinks(path: string, reader: LinkReader): Promise<string | 'remote'> {
    let [resolved, ...pending] = windowsParts(path);
    let links = 0;
    while (pending.length > 0) {
        const name = pending.shift() as string;
        const next = win32.join(resolved, name);
        let link: boolean;
        try {
            link = (await reader.lstat(next)).isSymbolicLink();
        } catch {
            return win32.join(next, ...pending);
        }
        if (!link) {
            resolved = next;
            continue;
        }
        links += 1;
        const local = links > MOST_LINKS ? 'remote' : await localTarget(next, reader);
        if (local === 'remote') {
            return 'remote';
        }
        [resolved, ...pending] = [...windowsParts(win32.resolve(resolved, local)), ...pending];
    }
    return resolved;
}

/**
 * What the link at `path` names, without a device prefix such as `\\?\` before a drive, when that is a path from a
 * drive or relative to the link's folder; anything else is 'remote': a share on another computer, a device or NT path
 * such as `\Device\Mup\server\share`, which Windows' own calls never write but a link's raw data can hold, or a link
 * that cannot be read.
 */
async function localTarget(path: string, reader: LinkReader): Promise<string | 'remote'> {
    const target = await reader.readlink(path).catch(() => undefined);
    if (target === undefined) {
        return 'remote';
    }
    const local = target.replace(/^\\\\[?.]\\(?=[a-z]:)/i, '').replace(/^\\\?\?\\(?=[a-z]:)/i, '');
    const drivePath = /^[a-z]:[\\/]/i.test(local);
    const relative = !/^([\\/]|[a-z]:)/i.test(local);
    return drivePath || relative ? local : 'remote';
}

/** A Windows path's root, such as `C:\\`, then its names. */
function windowsParts(path: string): [string, ...string[]] {
    const { root } = win32.parse(path);
    return [
        root,
        ...path
            .slice(root.length)
            .split(/[\\/]+/)
            .filter((name) => name !== ''),
    ];
}

/** Whether a Windows path starts with two separators: a share on another computer, or a device path. */
function isUncPath(path: string): boolean {
    return /^[\\/]{2}/.test(path);
}

/**
 * The path `link` names, as the OS would read it: without trailing separators, and on Windows without the trailing
 * dots and spaces it drops, so `setup.exe/` and `setup.exe. ` are `setup.exe`. Undefined for a link that names no
 * path on this OS, or a Windows alternate data stream (`notes.txt:run.exe`).
 */
function linkPath(link: string, windows: boolean): string | undefined {
    if (!windows) {
        return posixPath(link);
    }
    let path: string;
    try {
        path = fileURLToPath(link, { windows });
    } catch {
        return undefined;
    }
    const trimmed = path.replace(/[\\/. ]+$/, '');
    if (/^[a-z]:$/i.test(trimmed)) {
        return `${trimmed}\\`;
    }
    return trimmed.indexOf(':', 2) >= 0 ? undefined : trimmed;
}

/**
 * The path a `file:` link names on macOS and Linux, whatever host it names, as `ls --hyperlink` names the computer
 * itself (P-106), without trailing slashes; undefined for one holding a NUL.
 */
function posixPath(link: string): string | undefined {
    let path: string;
    try {
        path = decodeURIComponent(new URL(link).pathname);
    } catch {
        return undefined;
    }
    if (!path.startsWith('/') || path.includes('\0')) {
        return undefined;
    }
    return path.replace(/\/+$/, '') || '/';
}

/** The lowercase extension of a path's last name, or '' when it has none (a leading dot starts no extension). */
function extensionOf(path: string, windows: boolean): string {
    const name = (windows ? win32 : posix).basename(path);
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}
