import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    type Chord,
    type CommandId,
    defaultKeymap,
    displayChord,
    type KeymapPlatform,
    parseChord,
} from '../../apps/desktop/src/shared/keymap.ts';

const MESSAGES = resolve(import.meta.dirname, '../../apps/desktop/lang/en.json');
const START = '<!-- shortcuts:start -->';
const END = '<!-- shortcuts:end -->';

/** The commands of the shortcut tables, by what they are for. A test keeps every command in one of them. */
export const SHORTCUT_GROUPS: Readonly<Record<string, readonly CommandId[]>> = {
    'Moving around': [
        'region.next',
        'region.previous',
        'palette.show',
        'session.quickSwitch',
        'sidebar.toggle',
        'notifications.show',
        'settings.show',
    ],
    Sessions: [
        'session.new',
        'session.newWithOptions',
        'session.next',
        'session.previous',
        'session.rename',
        'session.close',
        'app.quitAndStopAll',
    ],
    'In the terminal': [
        'review.toggle',
        'terminal.find',
        'terminal.listLinks',
        'terminal.clearScrollback',
        'terminal.toggleTabFocus',
        'terminal.sendNextKey',
        'announcements.toggleMute',
    ],
    'Commands you ran': [
        'command.previous',
        'command.next',
        'command.readOutput',
        'command.selectOutput',
        'command.copyOutput',
    ],
    'Text size': ['terminal.zoomIn', 'terminal.zoomOut', 'terminal.zoomReset'],
    Help: ['help.accessibility', 'help.userGuide'],
};

/** Keys whose sign a screen reader may leave out, so the tables say their names too. */
const SPOKEN_KEYS: Readonly<Record<string, string>> = {
    '=': 'equals sign',
    '-': 'minus sign',
    ',': 'comma',
    '[': 'left bracket',
    ']': 'right bracket',
};
const ARROWS: ReadonlySet<string> = new Set(['Up', 'Down', 'Left', 'Right']);
const MAC_MODIFIERS = [
    ['ctrl', 'Control'],
    ['option', 'Option'],
    ['shift', 'Shift'],
    ['cmd', 'Command'],
] as const;

/** The guide's keyboard page with its shortcut tables made from the app's own keymap and command names. */
export function withShortcutTables(page: string): string {
    const start = page.indexOf(START);
    const end = page.indexOf(END);
    if (start < 0 || end < start) {
        throw new Error(`the keyboard page lacks ${START} or ${END}`);
    }
    return `${page.slice(0, start + START.length)}\n\n${shortcutTables()}\n\n${page.slice(end)}`;
}

/** One heading and table per group: the action and its keys on each system. */
export function shortcutTables(): string {
    const names = commandNames();
    return Object.entries(SHORTCUT_GROUPS)
        .map(([title, commands]) => {
            const rows = commands.map((command) => [
                (names.get(command) ?? command).replace(/…$/, ''),
                ...(['mac', 'windows', 'linux'] as const).map((platform) => keysOf(command, platform)),
            ]);
            return `### ${title}\n\n${table([['Action', 'macOS', 'Windows', 'Linux'], ...rows])}`;
        })
        .join('\n\n');
}

/** Each command's name, as the command palette shows it. */
function commandNames(): ReadonlyMap<CommandId, string> {
    const messages = JSON.parse(readFileSync(MESSAGES, 'utf8')) as Record<string, { defaultMessage: string }>;
    return new Map(
        Object.values(SHORTCUT_GROUPS)
            .flat()
            .map((command) => {
                const id =
                    command === 'app.quitAndStopAll'
                        ? 'command.quitAndStopAll'
                        : `command.${command.replace(/\.([a-z])/g, (_dot, letter: string) => letter.toUpperCase())}`;
                const message = messages[id]?.defaultMessage;
                if (message === undefined) {
                    throw new Error(`${command} has no name in ${MESSAGES}`);
                }
                return [command, message];
            }),
    );
}

function keysOf(command: CommandId, platform: KeymapPlatform): string {
    const chord = parseChord(defaultKeymap(platform)[command] ?? '');
    if (chord === undefined) {
        return 'None';
    }
    const shown = platform === 'mac' ? macKeys(chord) : displayChord(chord, platform);
    const spoken = SPOKEN_KEYS[chord.key];
    if (spoken !== undefined) {
        return `${shown} (${spoken})`;
    }
    return ARROWS.has(chord.key) ? `${shown} Arrow` : shown;
}

/** A chord as Apple writes it, such as Shift-Command-P. */
function macKeys(chord: Chord): string {
    return [...MAC_MODIFIERS.filter(([modifier]) => chord[modifier]).map(([, name]) => name), chord.key].join('-');
}

/** A Markdown table with its columns aligned, as Prettier writes it. */
function table(rows: readonly (readonly string[])[]): string {
    const widths = (rows[0] ?? []).map((_cell, column) => Math.max(...rows.map((row) => (row[column] ?? '').length)));
    const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
    const padded = rows.map((row) => line(row.map((cell, column) => cell.padEnd(widths[column] ?? 0))));
    return [padded[0], line(widths.map((width) => '-'.repeat(width))), ...padded.slice(1)].join('\n');
}
