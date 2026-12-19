import { stripControlCharacters } from '../../shared/text';

const HOME_MARK = '~';
const SHOWN_FOLDERS = 2;
const ASCII_LAST = 0x7f;

/** A drive path, `C:\Accounts\me`, also as `C:/Accounts/me` or the bare drive `C:`. */
const DRIVE = /^([A-Za-z]:)(?:[\\/]|$)/;
/** A path on a network share, `\\server\share\folder`. */
const SHARE = /^\\\\([^\\/]+)\\([^\\/]+)(?:[\\/]|$)/;
/** A verbatim or device path's prefix, `\\?\` or `\\.\`, with `UNC\` when the path is on a share. */
const VERBATIM = /^\\\\[?.]\\(UNC\\)?/i;

/** An absolute working directory: where it starts, its folders below that, and the separator its system writes. */
interface SplitPath {
    /** `/` on Unix; the drive, `C:\`, or the share, `\\server\share\`, on Windows. */
    readonly root: string;
    readonly folders: readonly string[];
    readonly windows: boolean;
}

/**
 * Where a session is, as its list item shows it before its name (P-48): the last two folders of its working
 * directory, with the home folder as `~` counted as one folder. A path that fits in two folders shows whole, from
 * `/`, the drive, the share or `~`; none shows without an absolute working directory. Windows paths keep their
 * backslashes, lose any `\\?\` prefix, and compare their folder names as Windows does, without regard to case.
 */
export function sessionPlace(cwd: string | undefined, home: string | undefined): string | undefined {
    const path = cwd === undefined ? undefined : splitPath(cwd);
    if (path === undefined) {
        return undefined;
    }
    const homePath = home === undefined ? undefined : splitPath(home);
    const inHome = homePath !== undefined && isWithin(path, homePath);
    const shown = inHome ? [HOME_MARK, ...path.folders.slice(homePath.folders.length)] : path.folders;
    const separator = path.windows ? '\\' : '/';
    if (shown.length > SHOWN_FOLDERS) {
        return stripControlCharacters(shown.slice(-SHOWN_FOLDERS).join(separator));
    }
    return stripControlCharacters(inHome ? shown.join(separator) : path.root + shown.join(separator));
}

function splitPath(path: string): SplitPath | undefined {
    if (path.startsWith('/')) {
        return { root: '/', folders: foldersOf(path, '/'), windows: false };
    }
    const windows = withoutVerbatimPrefix(path);
    const share = SHARE.exec(windows);
    if (share !== null) {
        const [whole, server, name] = share;
        return {
            root: `\\\\${server}\\${name}\\`,
            folders: foldersOf(windows.slice(whole.length), /[\\/]/),
            windows: true,
        };
    }
    const drive = DRIVE.exec(windows);
    if (drive !== null) {
        const [whole, letter] = drive;
        return {
            root: `${letter?.toUpperCase()}\\`,
            folders: foldersOf(windows.slice(whole.length), /[\\/]/),
            windows: true,
        };
    }
    return undefined;
}

/** A Windows path without its `\\?\` or `\\.\` prefix: `\\?\C:\x` as `C:\x`, `\\?\UNC\server\share` as `\\server\share`. */
function withoutVerbatimPrefix(path: string): string {
    const prefix = VERBATIM.exec(path);
    if (prefix === null) {
        return path;
    }
    const rest = path.slice(prefix[0].length);
    return prefix[1] === undefined ? rest : `\\\\${rest}`;
}

/** Whether a path is the home folder or below it; a home that is a root holds no `~`. */
function isWithin(path: SplitPath, home: SplitPath): boolean {
    if (path.windows !== home.windows || home.folders.length === 0) {
        return false;
    }
    const same = path.windows
        ? (a: string | undefined, b: string) => a !== undefined && windowsName(a) === windowsName(b)
        : (a: string | undefined, b: string) => a === b;
    return same(path.root, home.root) && home.folders.every((folder, index) => same(path.folders[index], folder));
}

/**
 * A folder name close to how Windows compares it, one character at a time: each character in uppercase, unless that
 * takes more than one character (`ß` to `SS`) or turns a character outside ASCII into one inside it (`ı` to `I`,
 * `ſ` to `S`), as Windows folds neither.
 */
function windowsName(name: string): string {
    return Array.from(name, (character) => {
        const upper = character.toUpperCase();
        const intoAscii = character.charCodeAt(0) > ASCII_LAST && upper.charCodeAt(0) <= ASCII_LAST;
        return upper.length === character.length && !intoAscii ? upper : character;
    }).join('');
}

function foldersOf(path: string, separator: string | RegExp): readonly string[] {
    return path.split(separator).filter((folder) => folder !== '');
}
