import { realpath, stat } from 'node:fs/promises';
import { posix, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * The file types a `file:` link opens in the app the OS assigns to them (US-1.12.3): documents, data, images, media
 * and source files, whose usual apps show or edit them. Anything else, such as a program, a script, a shortcut, an
 * installer or a type left out here, is shown in its folder instead, as opening it might run it, and terminal output
 * is untrusted (SEC-06, P-113). Script sources, `.js` first (Windows runs it), are left out for that reason.
 */
const DOCUMENT_TYPES: ReadonlySet<string> = new Set([
    ...['txt', 'text', 'md', 'markdown', 'rst', 'adoc', 'log', 'csv', 'tsv', 'json', 'jsonc', 'json5', 'ndjson'],
    ...['yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'xml', 'html', 'htm', 'diff', 'patch'],
    ...['pdf', 'epub', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'],
    ...['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'ico', 'heic', 'heif', 'avif', 'svg'],
    ...['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'mp4', 'm4v', 'mov', 'mkv', 'webm', 'avi'],
    ...['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'cs', 'rs', 'go', 'java', 'kt', 'swift', 'zig', 'css', 'scss', 'sass'],
    ...['less', 'ts', 'tsx', 'mts', 'cts', 'sql', 'proto', 'graphql', 'gql', 'vue', 'svelte'],
]);

/** What a path leads to once links are followed: its real path, and whether it is a file, a folder or neither. */
export interface FileTarget {
    readonly kind: 'file' | 'directory' | 'other' | 'missing';
    readonly path: string;
}

/** Finds what a path leads to. */
export type InspectPath = (path: string) => Promise<FileTarget>;

/** What to do with a `file:` link: open a URL, show a file in its folder, or nothing. */
export type FileLinkAction =
    | { readonly kind: 'open'; readonly url: string }
    | { readonly kind: 'reveal'; readonly path: string }
    | { readonly kind: 'ignore' };

/** Follows links in `path` and says what it leads to; anything that cannot be read is missing. */
export async function inspectPath(path: string): Promise<FileTarget> {
    try {
        const real = await realpath(path);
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
    if (target.kind === 'file' && DOCUMENT_TYPES.has(extensionOf(target.path, windows))) {
        return { kind: 'open', url: pathToFileURL(target.path, { windows }).href };
    }
    if (target.kind === 'directory' && (windows || extensionOf(target.path, windows) === '')) {
        return { kind: 'open', url: pathToFileURL(target.path, { windows }).href };
    }
    return { kind: 'reveal', path: target.path };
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
