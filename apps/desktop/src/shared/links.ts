import { APP_IDENTITY } from './app-identity';

/** The longest link target the app opens. */
export const MAX_LINK_LENGTH = 8_192;

/** What the main process says about a link before it opens (US-1.12.4). */
export interface LinkCheck {
    /** The normalized target, as it will open. */
    readonly target: string;
    /** The prefix the confirmation may offer to trust, absent for a link without a host. */
    readonly origin: string | undefined;
    /** Whether the target starts with a prefix the user trusts, so it opens without asking. */
    readonly trusted: boolean;
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const AUTHORITY = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)(.*)$/is;
const REFUSED_SCHEMES: ReadonlySet<string> = new Set([
    'javascript:',
    'vbscript:',
    'data:',
    'blob:',
    `${APP_IDENTITY.appScheme}:`,
]);
const PREFIX_BOUNDARIES = '/?#';

/**
 * The target normalized as it will open, or undefined when the app must not open it: not an absolute URL, a scheme
 * that runs script or carries content, control characters or spaces (SEC-06.4), or longer than
 * {@link MAX_LINK_LENGTH}. Any other scheme opens in the app the OS assigns to it (US-1.12.3).
 */
export function normalizeLink(target: string): string | undefined {
    if (target.length > MAX_LINK_LENGTH || hasControlOrSpace(target) || !SCHEME.test(target)) {
        return undefined;
    }
    const url = parse(target);
    if (url === undefined || REFUSED_SCHEMES.has(url.protocol) || url.href.length > MAX_LINK_LENGTH) {
        return undefined;
    }
    return url.href;
}

/**
 * Whether Windows would reach another computer to open `link`: a `file:` URL naming a host, or whose path starts
 * with two slashes or backslashes, such as `file:////server/share`, is a UNC path, which Windows opens over SMB,
 * offering that host the user's credentials (SEC-06.2, P-106).
 */
export function reachesNetworkShare(link: string): boolean {
    const url = parse(link);
    if (url?.protocol !== 'file:') {
        return false;
    }
    const namesHost = url.host !== '' && url.host.toLowerCase() !== 'localhost';
    return namesHost || /^[/\\]{2}/.test(decodedPath(url.pathname));
}

function decodedPath(path: string): string {
    try {
        return decodeURIComponent(path);
    } catch {
        return path;
    }
}

/**
 * Extensions Windows runs when a file is opened, or hands to a program that runs or installs what the file holds:
 * the default PATHEXT, scripts, shortcuts, installers and the other types browsers warn before opening (SEC-06).
 */
const WINDOWS_RUNNABLE: ReadonlySet<string> = new Set([
    'appref-ms',
    'appinstaller',
    'appx',
    'appxbundle',
    'bat',
    'chm',
    'cmd',
    'com',
    'cpl',
    'diagcab',
    'exe',
    'gadget',
    'hta',
    'inf',
    'ins',
    'isp',
    'jar',
    'js',
    'jse',
    'lnk',
    'library-ms',
    'msc',
    'msi',
    'msix',
    'msixbundle',
    'msp',
    'mst',
    'pif',
    'ps1',
    'psm1',
    'reg',
    'scf',
    'scr',
    'search-ms',
    'settingcontent-ms',
    'sys',
    'url',
    'vb',
    'vbe',
    'vbs',
    'website',
    'ws',
    'wsc',
    'wsf',
    'wsh',
    'xll',
]);

/** Extensions macOS runs when a file is opened, or hands to a program that runs or installs what it holds. */
const MAC_RUNNABLE: ReadonlySet<string> = new Set([
    'action',
    'app',
    'applescript',
    'command',
    'jar',
    'mpkg',
    'pkg',
    'prefpane',
    'scpt',
    'scptd',
    'terminal',
    'tool',
    'workflow',
]);

/**
 * Whether opening the file at `path` would run something, by its extension, on `platform`: a program, a script, a
 * shortcut or an installer. Terminal output is untrusted, so a link to one shows it in its folder instead (SEC-06).
 */
export function runsWhenOpened(path: string, platform: NodeJS.Platform): boolean {
    // Windows drops a name's trailing dots and spaces, so `setup.exe. ` opens `setup.exe`.
    const name = (path.split(/[\\/]/).at(-1) ?? '').replace(/[. ]+$/, '');
    const dot = name.lastIndexOf('.');
    const extension = dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
    return (platform === 'win32' ? WINDOWS_RUNNABLE : MAC_RUNNABLE).has(extension);
}

/** The scheme and host of a link, such as `https://google.com`, or undefined for a link without a host. */
export function linkOrigin(target: string): string | undefined {
    const url = parse(target);
    return url === undefined || url.host === '' ? undefined : `${url.protocol}//${url.host}`;
}

/**
 * Whether `target` starts with the trusted `prefix` at a boundary: the prefix ends the target, ends with `/` or `:`,
 * or is followed by `/`, `?` or `#`, so `https://google.com` never matches `https://google.com.evil.example` or
 * `https://google.com@evil.example`. Schemes and hosts compare in any letter case.
 */
export function matchesPrefix(target: string, prefix: string): boolean {
    const canonicalTarget = canonical(target);
    const canonicalPrefix = canonical(prefix);
    if (canonicalPrefix === '' || !canonicalTarget.startsWith(canonicalPrefix)) {
        return false;
    }
    const next = canonicalTarget.charAt(canonicalPrefix.length);
    return next === '' || /[/:]$/.test(canonicalPrefix) || PREFIX_BOUNDARIES.includes(next);
}

function canonical(link: string): string {
    const authority = AUTHORITY.exec(link);
    if (authority !== null) {
        return `${authority[1]?.toLowerCase() ?? ''}${authority[2] ?? ''}`;
    }
    const scheme = SCHEME.exec(link)?.[0] ?? '';
    return `${scheme.toLowerCase()}${link.slice(scheme.length)}`;
}

function parse(target: string): URL | undefined {
    try {
        return new URL(target);
    } catch {
        return undefined;
    }
}

const SPACE_END = 0x20;
const DELETE = 0x7f;
const C1_END = 0x9f;

function hasControlOrSpace(text: string): boolean {
    for (const character of text) {
        const code = character.codePointAt(0) ?? 0;
        if (code <= SPACE_END || (code >= DELETE && code <= C1_END) || /\s/u.test(character)) {
            return true;
        }
    }
    return false;
}
