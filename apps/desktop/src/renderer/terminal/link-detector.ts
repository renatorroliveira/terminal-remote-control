/** A link found in plain text: where it sits, as UTF-16 offsets, the text shown there, and what it opens. */
export interface TextLink {
    readonly start: number;
    readonly end: number;
    /** The text as the terminal shows it: the URL, or the file path. */
    readonly text: string;
    readonly target: string;
}

/**
 * How This computer writes absolute file paths, which its terminals detect as links: from a drive on Windows,
 * `D:\Projects\notes.txt`, from the root elsewhere, `/home/me/notes.txt` (US-1.12.3).
 */
export type PathStyle = 'windows' | 'posix';

const URL_PATTERN =
    /\b(?:[a-z][a-z0-9+.-]{0,31}:\/\/|mailto:)[^\s<>"'`{}|\\^\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gi;
/** A drive path; a name may not hold Windows' reserved characters, nor a space, so a path ends where a word does. */
const WINDOWS_PATH = /(?<![\w\\/:.-])[a-z]:\\(?:[^\s\\/:*?"<>|]+\\?)*/gi;
/** A path from the root with at least one name, not part of a word, a URL, a `~/` path or a relative one. */
const POSIX_PATH = /(?<![\w/~.:-])\/[^\s/<>"'`|\\]+(?:\/[^\s/<>"'`|\\]+)*\/?/g;
const TRAILING_PUNCTUATION = /[.,;:!?]$/;
const CLOSERS: Readonly<Record<string, string>> = { ')': '(', ']': '[' };

/**
 * The URLs of any scheme and `mailto:` links in `text`, and, when `paths` names how This computer writes them, its
 * absolute file paths as `file:` URLs, left to right (US-1.12.3). Only This computer's terminals pass `paths`: a
 * path on another host names nothing this computer could open.
 */
export function detectLinks(text: string, paths?: PathStyle): readonly TextLink[] {
    const urls = Array.from(text.matchAll(URL_PATTERN), (match) => {
        const target = trimEnd(match[0]);
        return { start: match.index, end: match.index + target.length, text: target, target };
    });
    if (paths === undefined) {
        return urls;
    }
    const pattern = paths === 'windows' ? WINDOWS_PATH : POSIX_PATH;
    const found = Array.from(text.matchAll(pattern), (match) => {
        const path = trimEnd(match[0]);
        return { start: match.index, end: match.index + path.length, text: path, target: fileUrl(path, paths) };
    });
    const outsideUrls = found.filter((path) => !urls.some((url) => path.start < url.end && url.start < path.end));
    return [...urls, ...outsideUrls].sort((a, b) => a.start - b.start);
}

/** The `file:` URL of an absolute path, each name percent-encoded: `file:///C:/a%20b` or `file:///a%20b`. */
export function fileUrl(path: string, style: PathStyle): string {
    if (style === 'windows') {
        const [drive = '', ...names] = path.split('\\');
        return `file:///${drive}/${names.map(encodeURIComponent).join('/')}`;
    }
    return `file://${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Drops sentence punctuation and closing brackets the URL did not open. */
function trimEnd(candidate: string): string {
    let target = candidate;
    for (;;) {
        const last = target.slice(-1);
        const opener = CLOSERS[last];
        const unbalanced = opener !== undefined && count(target, last) > count(target, opener);
        if (!unbalanced && !TRAILING_PUNCTUATION.test(target)) {
            return target;
        }
        target = target.slice(0, -1);
    }
}

function count(text: string, character: string): number {
    return text.split(character).length - 1;
}
