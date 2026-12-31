/**
 * Every command a shortcut, a menu item or the command palette can run (docs/design/keymap.md). `session.rename` is the
 * Sessions list's own: the list reads its shortcut, and elsewhere the key goes on to what has focus, as F2 does to a
 * program in the terminal (US-7.3.1).
 */
export const COMMAND_IDS = [
    'region.next',
    'region.previous',
    'palette.show',
    'sidebar.toggle',
    'terminal.toggleTabFocus',
    'terminal.sendNextKey',
    'announcements.toggleMute',
    'notifications.show',
    'help.accessibility',
    'help.userGuide',
    'session.new',
    'session.newWithOptions',
    'session.next',
    'session.previous',
    'session.close',
    'session.rename',
    'session.quickSwitch',
    'terminal.listLinks',
    'terminal.zoomIn',
    'terminal.zoomOut',
    'terminal.zoomReset',
    'review.toggle',
    'terminal.find',
    'terminal.clearScrollback',
    'command.previous',
    'command.next',
    'command.readOutput',
    'command.selectOutput',
    'command.copyOutput',
    'settings.show',
    'app.quitAndStopAll',
] as const;

/** A command's ID. */
export type CommandId = (typeof COMMAND_IDS)[number];

/** A key with its modifiers, Control, Option, Shift and Command. */
export interface Chord {
    readonly ctrl: boolean;
    readonly option: boolean;
    readonly shift: boolean;
    readonly cmd: boolean;
    /** The key: a letter, digit, punctuation mark, `F1`…`F24` or a named key such as `Left`. */
    readonly key: string;
}

/** The parts of a key press a chord needs, as a `KeyboardEvent` has them. */
export interface KeyInput {
    /** What the key types, or its name. */
    readonly key: string;
    /** Where the key is, as the US key in that place. */
    readonly code: string;
    readonly ctrlKey: boolean;
    readonly altKey: boolean;
    readonly shiftKey: boolean;
    readonly metaKey: boolean;
}

/** What each key types by itself on the user's layout, by its place; empty where the system does not tell. */
export type LayoutMap = ReadonlyMap<string, string>;

/** Whether the layout in use types Latin letters or those of another script, as far as typing has shown. */
export type TypedScript = 'latin' | 'other';

/**
 * Why a binding cannot be used (A11Y-05.5, A11Y-05.6). `control-alt` is Windows': Control with Alt types characters
 * (AltGr) on many layouts and is Magnifier's modifier.
 */
export type BindingProblem =
    'no-modifier' | 'control-code' | 'option-types' | 'screen-reader' | 'control-alt' | 'reserved';

/** Whose shortcut conventions the keymap follows: macOS's, Windows' (E6, D-67), or those of Linux desktops (P-126). */
export type KeymapPlatform = 'mac' | 'windows' | 'linux';

/** A binding the user asked for that the keymap refused, so the command kept its default. */
export interface RefusedBinding {
    readonly command: CommandId;
    readonly binding: string;
    readonly problem: BindingProblem | 'duplicate' | 'unreadable';
}

/** The shortcuts in force: which command a chord runs, and which chord runs a command. */
export interface Keymap {
    commandFor(chord: Chord): CommandId | undefined;
    chordFor(command: CommandId): Chord | undefined;
    readonly refused: readonly RefusedBinding[];
    /** Whose conventions the shortcuts follow, which also names their keys. */
    readonly platform: KeymapPlatform;
}

/** A keymap that binds nothing, for menus that must leave every key to the page for a while. */
export const UNBOUND_KEYMAP: Keymap = {
    commandFor: () => undefined,
    chordFor: () => undefined,
    refused: [],
    platform: 'mac',
};

/** The keymap platform of a Node or Electron `process.platform` value. */
export function keymapPlatformOf(platform: string): KeymapPlatform {
    if (platform === 'darwin') {
        return 'mac';
    }
    return platform === 'win32' ? 'windows' : 'linux';
}

/** The default shortcuts on macOS (docs/design/keymap.md). Commands without one run from menus and the palette. */
export const DEFAULT_KEYMAP: Readonly<Partial<Record<CommandId, string>>> = {
    'region.next': 'Cmd+F6',
    'region.previous': 'Shift+Cmd+F6',
    'palette.show': 'Shift+Cmd+P',
    'sidebar.toggle': 'Ctrl+Cmd+S',
    'terminal.toggleTabFocus': 'Shift+Cmd+M',
    'terminal.sendNextKey': 'Shift+Cmd+K',
    'announcements.toggleMute': 'Shift+Cmd+A',
    'notifications.show': 'Shift+Cmd+N',
    'help.accessibility': 'Option+F1',
    'session.new': 'Cmd+T',
    'session.newWithOptions': 'Shift+Cmd+T',
    'session.next': 'Shift+Cmd+]',
    'session.previous': 'Shift+Cmd+[',
    'session.close': 'Cmd+W',
    'session.rename': 'F2',
    'session.quickSwitch': 'Cmd+P',
    'terminal.listLinks': 'Shift+Cmd+O',
    'terminal.zoomIn': 'Cmd+=',
    'terminal.zoomOut': 'Cmd+-',
    'terminal.zoomReset': 'Cmd+0',
    'review.toggle': 'Option+F2',
    'terminal.find': 'Cmd+F',
    'terminal.clearScrollback': 'Cmd+K',
    'command.previous': 'Option+Cmd+Up',
    'command.next': 'Option+Cmd+Down',
    'command.readOutput': 'Option+Cmd+R',
    'command.selectOutput': 'Option+Cmd+A',
    'command.copyOutput': 'Option+Cmd+C',
    'settings.show': 'Cmd+,',
};

/**
 * The default shortcuts on Windows (docs/design/keymap.md, D-67): Control+Shift where macOS has Command, as Windows
 * Terminal binds its commands, Windows' own Control+Tab, Control+F6 and Control+, conventions, Alt+F1 and Alt+F2 as
 * the PRD proposed, and never Control with a letter alone, Control with Alt, or the Windows key.
 */
export const WINDOWS_KEYMAP: Readonly<Partial<Record<CommandId, string>>> = {
    'region.next': 'Ctrl+F6',
    'region.previous': 'Ctrl+Shift+F6',
    'palette.show': 'Ctrl+Shift+P',
    'sidebar.toggle': 'Ctrl+Shift+S',
    'terminal.toggleTabFocus': 'Ctrl+Shift+M',
    'terminal.sendNextKey': 'Ctrl+Shift+K',
    'announcements.toggleMute': 'Ctrl+Shift+A',
    'notifications.show': 'Ctrl+Shift+N',
    'help.accessibility': 'Alt+F1',
    'session.new': 'Ctrl+Shift+T',
    'session.newWithOptions': 'Ctrl+Shift+Space',
    'session.next': 'Ctrl+Tab',
    'session.previous': 'Ctrl+Shift+Tab',
    'session.close': 'Ctrl+Shift+W',
    'session.rename': 'F2',
    'session.quickSwitch': 'Ctrl+Shift+G',
    'terminal.listLinks': 'Ctrl+Shift+O',
    'terminal.zoomIn': 'Ctrl+=',
    'terminal.zoomOut': 'Ctrl+-',
    'terminal.zoomReset': 'Ctrl+Shift+0',
    'review.toggle': 'Alt+F2',
    'terminal.find': 'Ctrl+Shift+F',
    'terminal.clearScrollback': 'Ctrl+Shift+L',
    'command.previous': 'Ctrl+Up',
    'command.next': 'Ctrl+Down',
    'command.readOutput': 'Ctrl+Shift+R',
    'command.selectOutput': 'Ctrl+Shift+Up',
    'command.copyOutput': 'Ctrl+Shift+Y',
    'settings.show': 'Ctrl+,',
};

/**
 * The default shortcuts on Linux (docs/design/keymap.md, P-126): Windows' but for accessibility help and review mode,
 * as GNOME and KDE take Alt+F1 and Alt+F2, and KDE Control with F1 to F4.
 */
export const LINUX_KEYMAP: Readonly<Partial<Record<CommandId, string>>> = {
    ...WINDOWS_KEYMAP,
    'help.accessibility': 'Ctrl+Shift+F1',
    'review.toggle': 'Ctrl+Shift+F2',
};

/** The default shortcuts on `platform`. */
export function defaultKeymap(platform: KeymapPlatform): Readonly<Partial<Record<CommandId, string>>> {
    return { mac: DEFAULT_KEYMAP, windows: WINDOWS_KEYMAP, linux: LINUX_KEYMAP }[platform];
}

/** Reads a chord such as `Shift+Cmd+P`; modifiers come in any order, as `Ctrl`, `Control`, `Option`, `Alt`, `Cmd`. */
export function parseChord(text: string): Chord | undefined {
    const parts = text.split('+').map((part) => part.trim());
    const key = normalizedKey(parts.at(-1) ?? '');
    const modifiers = parts.slice(0, -1).map((part) => MODIFIER_NAMES[part.toLowerCase()]);
    if (key === undefined || modifiers.some((modifier) => modifier === undefined)) {
        return undefined;
    }
    return {
        ctrl: modifiers.includes('ctrl'),
        option: modifiers.includes('option'),
        shift: modifiers.includes('shift'),
        cmd: modifiers.includes('cmd'),
        key,
    };
}

/** A chord as text, modifiers in the macOS order: `Ctrl+Option+Shift+Cmd+Key`. Settings store chords this way. */
export function formatChord(chord: Chord): string {
    const modifiers = MODIFIER_ORDER.filter((modifier) => chord[modifier]).map((modifier) => MODIFIER_LABELS[modifier]);
    return [...modifiers, chord.key].join('+');
}

/** A chord as `platform` names its keys: as {@link formatChord} on macOS, and `Ctrl+Alt+Shift+Key` elsewhere. */
export function displayChord(chord: Chord, platform: KeymapPlatform): string {
    if (platform === 'mac') {
        return formatChord(chord);
    }
    const modifiers = MODIFIER_ORDER.filter((modifier) => chord[modifier]).map(
        (modifier) => WINDOWS_MODIFIER_LABELS[modifier],
    );
    return [...modifiers, chord.key].join('+');
}

/**
 * The chord a key press makes; a modifier key alone makes none. A letter is the one the key types on the user's layout
 * (docs/design/keymap.md, rule 8), as on AZERTY and Dvorak a key's place would name another command's. `layout` tells
 * it where the press itself does not, as with Option, which types other characters. It may be another layout than the
 * one in use, which `typing` helps to tell.
 */
export function chordFromKey(input: KeyInput, layout: LayoutMap = new Map(), typing?: TypedScript): Chord | undefined {
    const key = namedKey(input.code) ?? printableKey(input, layout, typing);
    if (key === undefined) {
        return undefined;
    }
    return { ctrl: input.ctrlKey, option: input.altKey, shift: input.shiftKey, cmd: input.metaKey, key };
}

/**
 * What a key press tells of the script the layout in use types; nothing for one with Control, Alt or Command, for marks
 * and digits, and for Latin capitals, which Hebrew types with Shift.
 */
export function typedScript(input: KeyInput): TypedScript | undefined {
    const typed = input.ctrlKey || input.altKey || input.metaKey ? undefined : character(input.key);
    if (typed === undefined || !/^\p{L}$/u.test(typed)) {
        return undefined;
    }
    if (/^\p{Script=Latin}$/u.test(typed)) {
        return /^\p{Ll}$/u.test(typed) ? 'latin' : undefined;
    }
    return /^\p{Script=Common}$/u.test(typed) ? undefined : 'other';
}

/**
 * The Electron accelerator a menu item shows for a chord, only for a chord the terminal never gets: on macOS one with
 * Command, and elsewhere one with Control and a printable key but no Alt, which the key encoder leaves alone, while
 * named and function keys stay with the renderer and "send next key" (docs/design/keymap.md, rule 7).
 */
export function menuAccelerator(chord: Chord, platform: KeymapPlatform = 'mac'): string | undefined {
    const shown =
        platform === 'mac' ? chord.cmd : chord.ctrl && !chord.option && !chord.cmd && PRINTABLE_KEY.test(chord.key);
    if (!shown) {
        return undefined;
    }
    const modifiers = MODIFIER_ORDER.filter((modifier) => chord[modifier]).map(
        (modifier) => ACCELERATOR_MODIFIERS[modifier],
    );
    return [...modifiers, chord.key].join('+');
}

/** Why a chord cannot be a shortcut on `platform`, or nothing when it can (docs/design/keymap.md, rules 2 to 4). */
export function bindingProblem(chord: Chord, platform: KeymapPlatform = 'mac'): BindingProblem | undefined {
    return platform === 'mac' ? macBindingProblem(chord) : pcBindingProblem(chord, RESERVED_BY[platform]);
}

function macBindingProblem(chord: Chord): BindingProblem | undefined {
    const functionKey = FUNCTION_KEY.test(chord.key);
    if (!chord.ctrl && !chord.option && !chord.cmd && !functionKey) {
        return 'no-modifier';
    }
    if (chord.ctrl && chord.option) {
        return 'screen-reader';
    }
    if (chord.ctrl && !chord.cmd && CONTROL_CODE_KEYS.test(chord.key)) {
        return 'control-code';
    }
    if (chord.option && !chord.ctrl && !chord.cmd && !functionKey) {
        return 'option-types';
    }
    return RESERVED.has(formatChord(chord)) ? 'reserved' : undefined;
}

/**
 * Windows' and Linux's rules: a modifier or a function key; never the Windows (Super) key; never Control with Alt; Control with a letter,
 * digit, bracket, backslash, slash or Space alone, and Control+Shift with 2, 6 or minus (`@`, `^`, `_`), are the
 * shell's control codes; Alt with a printable key is the shell's Meta and the menus' access key; and the reserved keys.
 */
function pcBindingProblem(chord: Chord, reserved: ReadonlySet<string>): BindingProblem | undefined {
    if (chord.cmd) {
        return 'reserved';
    }
    if (!chord.ctrl && !chord.option && !FUNCTION_KEY.test(chord.key)) {
        return 'no-modifier';
    }
    if (chord.ctrl && chord.option) {
        return 'control-alt';
    }
    return shellKeyProblem(chord) ?? (reserved.has(formatChord(chord)) ? 'reserved' : undefined);
}

/** Whether Ctrl or Alt with this key is the shell's: a control code, or Meta with a printable key. */
function shellKeyProblem(chord: Chord): BindingProblem | undefined {
    if (chord.ctrl && (chord.shift ? SHIFTED_CONTROL_CODE_KEYS : CONTROL_CODE_KEYS).test(chord.key)) {
        return 'control-code';
    }
    const printable = !FUNCTION_KEY.test(chord.key) && !NAMED_KEYS.some((name) => name === chord.key);
    return chord.option && printable ? 'option-types' : undefined;
}

/** How the keymap is built beyond the user's bindings. */
export interface KeymapOptions {
    /** Whether plain F6 and Shift+F6 also move between regions, as on Windows (A11Y-05.2). */
    readonly plainF6?: boolean;
    /** Whose defaults and rules apply; macOS's unless set. */
    readonly platform?: KeymapPlatform;
}

/**
 * The shortcuts in force: the defaults, with each of the user's bindings applied unless it is unreadable, breaks a
 * rule or repeats another command's chord, in which case the command keeps its default and the refusal is listed.
 * With `plainF6`, F6 and Shift+F6 also move between regions unless a command already took them.
 */
export function resolveKeymap(
    overrides: Readonly<Partial<Record<CommandId, string>>>,
    options: KeymapOptions = {},
): Keymap {
    const platform = options.platform ?? 'mac';
    const choices = COMMAND_IDS.map((command) => choose(command, overrides[command], platform));
    const refused = choices.flatMap((choice) => choice.refused ?? []);
    const chosen = withoutDuplicates(
        choices,
        (command, chord) =>
            refused.push({ command, binding: overrides[command] ?? formatChord(chord), problem: 'duplicate' }),
        platform,
    );
    const order = (command: CommandId): number => COMMAND_IDS.indexOf(command);
    return keymapOf(
        chosen,
        refused.sort((a, b) => order(a.command) - order(b.command)),
        options.plainF6 === true ? PLAIN_F6 : [],
        platform,
    );
}

type Modifier = 'ctrl' | 'option' | 'shift' | 'cmd';

const PLAIN_F6: readonly (readonly [string, CommandId])[] = [
    ['F6', 'region.next'],
    ['Shift+F6', 'region.previous'],
];

const MODIFIER_ORDER: readonly Modifier[] = ['ctrl', 'option', 'shift', 'cmd'];
const MODIFIER_LABELS: Readonly<Record<Modifier, string>> = {
    ctrl: 'Ctrl',
    option: 'Option',
    shift: 'Shift',
    cmd: 'Cmd',
};
const WINDOWS_MODIFIER_LABELS: Readonly<Record<Modifier, string>> = {
    ctrl: 'Ctrl',
    option: 'Alt',
    shift: 'Shift',
    cmd: 'Win',
};
const ACCELERATOR_MODIFIERS: Readonly<Record<Modifier, string>> = {
    ctrl: 'Control',
    option: 'Alt',
    shift: 'Shift',
    cmd: 'Command',
};
const MODIFIER_NAMES: Readonly<Record<string, Modifier | undefined>> = {
    ctrl: 'ctrl',
    control: 'ctrl',
    option: 'option',
    alt: 'option',
    shift: 'shift',
    cmd: 'cmd',
    command: 'cmd',
    meta: 'cmd',
};
const NAMED_KEYS = [
    'Up',
    'Down',
    'Left',
    'Right',
    'Home',
    'End',
    'PageUp',
    'PageDown',
    'Enter',
    'Tab',
    'Space',
    'Escape',
    'Backspace',
    'Delete',
    'Menu',
] as const;
const CODE_KEYS: Readonly<Record<string, string>> = {
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Slash: '/',
    Comma: ',',
    Period: '.',
    Semicolon: ';',
    Quote: "'",
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    ContextMenu: 'Menu',
};
const LATIN_LETTER = /^[A-Z]$/i;
const DIGIT = /^[0-9]$/;
/** The marks of the default shortcuts, which every layout must have a key for. */
const SHORTCUT_MARK = /^[-=,[\]]$/;
const FUNCTION_KEY = /^F([1-9]|1[0-9]|2[0-4])$/;
const CONTROL_CODE_KEYS = /^([A-Z0-9[\]\\/]|Space)$/;
/** Control+Shift with these is `@`, `^` or `_` with Control: NUL, RS and US, readline's undo among them. */
const SHIFTED_CONTROL_CODE_KEYS = /^[26-]$/;
/** A key that types a character, which the key encoder never sends with Control and Shift alone. */
const PRINTABLE_KEY = /^([A-Z0-9[\]\\/,.;'`=-]|Space)$/;
/**
 * Windows' own: window and task switching, the window and system menus, Task Manager, Voice Access's microphone keys,
 * and the strict copy and paste keys (P-86).
 */
const WINDOWS_RESERVED: ReadonlySet<string> = new Set([
    'Option+F4',
    'Option+Space',
    'Option+Tab',
    'Option+Shift+Tab',
    'Option+Escape',
    'Ctrl+Escape',
    'Ctrl+Shift+Escape',
    'F10',
    'Shift+F10',
    'Option+Shift+B',
    'Option+Shift+C',
    'Ctrl+Shift+C',
    'Ctrl+Shift+V',
]);
/**
 * What GNOME 50 and KDE Plasma 6 bind by default and the rules above don't already refuse: window and task switching,
 * window moving and sizing, the launchers, KDE's virtual desktops and window overviews; then the menu keys, IBus'
 * Unicode entry, and the strict copy and paste keys (P-86).
 */
const LINUX_RESERVED: ReadonlySet<string> = new Set([
    ...['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F10', 'Tab', 'Escape', 'Space'].map((key) => `Option+${key}`),
    ...['F2', 'F6', 'Tab', 'Escape'].map((key) => `Option+Shift+${key}`),
    ...['F1', 'F2', 'F3', 'F4', 'F7', 'F9', 'F10', 'F12'].map((key) => `Ctrl+${key}`),
    'F10',
    'Shift+F10',
    'Ctrl+Shift+U',
    'Ctrl+Shift+C',
    'Ctrl+Shift+V',
]);
const RESERVED_BY = { windows: WINDOWS_RESERVED, linux: LINUX_RESERVED } as const;
const RESERVED: ReadonlySet<string> = new Set([
    'Cmd+Tab',
    'Shift+Cmd+Tab',
    'Cmd+Space',
    'Ctrl+Space',
    'Cmd+`',
    'Cmd+F5',
    'Option+Cmd+F5',
    ...['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'].map((key) => `Ctrl+${key}`),
    'Shift+Cmd+3',
    'Shift+Cmd+4',
    'Shift+Cmd+5',
    'Ctrl+Cmd+Q',
    'Option+Cmd+D',
    'Option+Cmd+8',
    'Option+Cmd+=',
    'Option+Cmd+-',
    ...['Z', 'X', 'C', 'V', 'A', 'H', 'M', 'Q'].map((key) => `Cmd+${key}`),
    ...['0', '=', '-'].map((key) => `Ctrl+Cmd+${key}`),
    'Shift+Cmd+Z',
    'Option+Cmd+H',
    'Ctrl+Cmd+F',
    'Ctrl+Cmd+D',
]);

function normalizedKey(text: string): string | undefined {
    if (/^[a-z0-9]$/i.test(text)) {
        return text.toUpperCase();
    }
    if (FUNCTION_KEY.test(text.toUpperCase())) {
        return text.toUpperCase();
    }
    const named = NAMED_KEYS.find((name) => name.toLowerCase() === text.toLowerCase());
    if (named !== undefined) {
        return named;
    }
    return Object.values(CODE_KEYS).includes(text) && text.length === 1 ? text : undefined;
}

/** A function key or one with a name, which sit in the same place on every layout. */
function namedKey(code: string): string | undefined {
    if (FUNCTION_KEY.test(code)) {
        return code;
    }
    const name = CODE_KEYS[code] ?? code;
    return NAMED_KEYS.find((named) => named === name);
}

/**
 * The key that types a character. The letter it types counts first, wherever the key is, then the digit or mark. The US
 * key in its place counts where the layout has no key of its own for that one, and for marks and digits also where the
 * key types nothing a shortcut is named for.
 */
function printableKey(input: KeyInput, layout: LayoutMap, typing: TypedScript | undefined): string | undefined {
    const typed = input.altKey ? undefined : character(input.key);
    const place = usKeyAt(input.code);
    const told = toldKey(input, typed, layout, typing);
    if (isLetter(typed) || (typed !== undefined && DIGIT.test(typed))) {
        return isCapitalOfPlace(typed, place, typing) && isLetter(told) ? told.toUpperCase() : typed.toUpperCase();
    }
    return place === undefined || isControlDigit(input, place)
        ? place
        : keyInPlace(input, { typed, told }, place, layout);
}

/**
 * What `layout` has for the key of a press that `typed` something. A key that typed a mark while Latin letters are in use
 * is not the letter `layout` has there: then that is another layout than the one in use, as Linux tells of the first. A
 * character of another script says itself that the user has switched to that.
 */
function toldKey(
    input: KeyInput,
    typed: string | undefined,
    layout: LayoutMap,
    typing: TypedScript | undefined,
): string | undefined {
    const told = character(layout.get(input.code) ?? '');
    const another = typing === 'latin' && typed !== undefined && !isOtherScript(typed);
    return another && isLetter(told) ? undefined : told;
}

/** Whether a layout of another script typed the US capital of a place with Shift, as Hebrew does. */
function isCapitalOfPlace(typed: string, place: string | undefined, typing: TypedScript | undefined): boolean {
    return typing === 'other' && typed === place;
}

/** The key at a `place` that `typed` no letter and no digit, or did not tell what, and that is `told` in the layout map. */
function keyInPlace(
    input: KeyInput,
    { typed, told }: { readonly typed: string | undefined; readonly told: string | undefined },
    place: string,
    layout: LayoutMap,
): string | undefined {
    const mark = input.shiftKey ? undefined : markOf(typed);
    if (isShortcutMark(mark) || isControlBackslash(input, mark)) {
        return mark;
    }
    if (isLetter(told)) {
        return told.toUpperCase();
    }
    if (isMissingElsewhere(place, typed, layout)) {
        return place;
    }
    const own = markOf(told);
    return (isShortcutMark(own) ? own : (mark ?? own)) ?? (isLetter(place) ? undefined : place);
}

/** Whether a press is Control with the backslash key, which quits a program, wherever the layout has that key. */
function isControlBackslash(input: KeyInput, mark: string | undefined): boolean {
    return mark === '\\' && isControlCode(input);
}

function isShortcutMark(text: string | undefined): text is string {
    return text !== undefined && SHORTCUT_MARK.test(text);
}

function isLetter(text: string | undefined): text is string {
    return text !== undefined && LATIN_LETTER.test(text);
}

/** Whether Control is held with the digit row, whose control codes are the shell's whatever marks the layout has there. */
function isControlDigit(input: KeyInput, place: string): boolean {
    return DIGIT.test(place) && isControlCode(input);
}

/** Whether Control is held without Command, which makes a control code of a key that has one. */
function isControlCode(input: KeyInput): boolean {
    return input.ctrlKey && !input.metaKey;
}

/**
 * Whether the letter or shortcut mark of the US key at a place has no other key: no key types it by itself, as on
 * layouts of another script, or as `=` on the Norwegian one. Without a layout map, what the key types tells the script.
 */
function isMissingElsewhere(place: string, typed: string | undefined, layout: LayoutMap): boolean {
    if (layout.size === 0) {
        return LATIN_LETTER.test(place) && (typed === undefined || isOtherScript(typed));
    }
    const named = LATIN_LETTER.test(place) || SHORTCUT_MARK.test(place);
    return named && ![...layout.values()].some((key) => key.toUpperCase() === place);
}

/** The character a key types, none for a key with a name and for control characters. */
function character(key: string): string | undefined {
    return [...key].length === 1 && !/\p{Cc}/u.test(key) ? key : undefined;
}

/** The digit or mark a key is named for by what it types; `+` by itself is the key of `=`, as in the menus. */
function markOf(typed: string | undefined): string | undefined {
    const mark = typed === '+' ? '=' : typed;
    return mark !== undefined && (DIGIT.test(mark) || Object.values(CODE_KEYS).includes(mark)) ? mark : undefined;
}

function isOtherScript(text: string): boolean {
    return /^[^\0-\x7F\p{Script=Latin}]$/u.test(text);
}

/** The character of the US key at a place. */
export function usKeyAt(code: string): string | undefined {
    return /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code)?.slice(1).find(Boolean) ?? CODE_KEYS[code];
}

function defaultChord(command: CommandId, platform: KeymapPlatform): Chord | undefined {
    const text = defaultKeymap(platform)[command];
    return text === undefined ? undefined : parseChord(text);
}

interface Choice {
    readonly command: CommandId;
    readonly chord: Chord | undefined;
    /** Whether the chord is the user's, not the default. */
    readonly rebound: boolean;
    readonly refused?: RefusedBinding;
}

function choose(command: CommandId, binding: string | undefined, platform: KeymapPlatform): Choice {
    const checked = binding === undefined ? undefined : checkBinding(command, binding, platform);
    if (checked === undefined) {
        return { command, chord: defaultChord(command, platform), rebound: false };
    }
    return 'problem' in checked
        ? { command, chord: defaultChord(command, platform), rebound: false, refused: checked }
        : { command, chord: checked, rebound: true };
}

function checkBinding(command: CommandId, binding: string, platform: KeymapPlatform): Chord | RefusedBinding {
    const chord = parseChord(binding);
    if (chord === undefined) {
        return { command, binding, problem: 'unreadable' };
    }
    const problem = bindingProblem(chord, platform);
    return problem === undefined ? chord : { command, binding, problem };
}

function withoutDuplicates(
    choices: readonly Choice[],
    onDuplicate: (command: CommandId, chord: Chord) => void,
    platform: KeymapPlatform,
): ReadonlyMap<CommandId, Chord> {
    const owners = new Set<string>();
    const chosen = new Map<CommandId, Chord>();
    const claim = (command: CommandId, chord: Chord | undefined): void => {
        if (chord !== undefined && !owners.has(formatChord(chord))) {
            owners.add(formatChord(chord));
            chosen.set(command, chord);
        }
    };
    const defaultsFirst = [...choices].sort((a, b) => Number(a.rebound) - Number(b.rebound));
    for (const { command, chord } of defaultsFirst) {
        if (chord === undefined || !owners.has(formatChord(chord))) {
            claim(command, chord);
            continue;
        }
        onDuplicate(command, chord);
        claim(command, defaultChord(command, platform));
    }
    return chosen;
}

function keymapOf(
    chosen: ReadonlyMap<CommandId, Chord>,
    refused: readonly RefusedBinding[],
    alternates: readonly (readonly [string, CommandId])[],
    platform: KeymapPlatform,
): Keymap {
    const byChord = new Map([...chosen].map(([command, chord]) => [formatChord(chord), command] as const));
    for (const [chord, command] of alternates) {
        if (!byChord.has(chord)) {
            byChord.set(chord, command);
        }
    }
    return {
        commandFor: (chord) => byChord.get(formatChord(chord)),
        chordFor: (command) => chosen.get(command),
        refused,
        platform,
    };
}
