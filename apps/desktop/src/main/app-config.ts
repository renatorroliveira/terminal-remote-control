import { join } from 'node:path';
import { z } from 'zod';
import type { AppLogger } from '../connection-host/logging/app-log';
import { SCREEN_READER_MODES, type ScreenReaderMode } from '../shared/accessibility';
import type { ThemePreference } from '../shared/display';
import { SIDEBAR_WIDTH } from '../shared/layout';
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings';
import { DEFAULT_TERMINAL_APPEARANCE } from '../shared/terminal-appearance';
import { JsonStore } from './json-store';
import { APPEARANCE_FIELDS, SETTINGS_FIELDS, THEME_SCHEMA } from './settings-schema';

/** What the user configured, kept in the TRC home's `config.json` (P-18): the settings page's settings and the layout. */
export interface AppConfig extends Settings {
    /** The sidebar's width in CSS pixels. */
    readonly sidebarWidth: number;
    /** Whether the user hid the sidebar (US-1.6.3). */
    readonly sidebarCollapsed: boolean;
    /** Whether screen-reader mode follows Chromium's detection or is forced on or off (A11Y-10.2). */
    readonly screenReaderMode: ScreenReaderMode;
    /** Whether the first-quit notice was shown, which it never is again (US-2.1.5). */
    readonly quitNoticeShown: boolean;
}

/** The configuration of a new install. */
export const DEFAULT_APP_CONFIG: AppConfig = {
    ...DEFAULT_SETTINGS,
    sidebarWidth: SIDEBAR_WIDTH.initial,
    sidebarCollapsed: false,
    screenReaderMode: 'auto',
    quitNoticeShown: false,
};

/** The layout and the other fields the settings page does not set. */
const LAYOUT_FIELDS = {
    sidebarWidth: z.number().int().min(SIDEBAR_WIDTH.min).max(SIDEBAR_WIDTH.max),
    sidebarCollapsed: z.boolean(),
    screenReaderMode: z.enum(SCREEN_READER_MODES),
    quitNoticeShown: z.boolean(),
} as const;

/** The configuration as the app writes it; a field an earlier version lacked has its default. */
const CONFIG_SCHEMA: z.ZodType<AppConfig> = z.object({
    ...defaulting({ ...SETTINGS_FIELDS, ...LAYOUT_FIELDS }, DEFAULT_APP_CONFIG),
    terminalAppearance: z
        .object(defaulting(APPEARANCE_FIELDS, DEFAULT_TERMINAL_APPEARANCE))
        .default(DEFAULT_TERMINAL_APPEARANCE),
});

/** What can be used of a configuration: every field that is valid, and every shortcut of a command the app has. */
const CONFIG_SALVAGE: z.ZodType<AppConfig> = z.object({
    ...fallingBack({ ...SETTINGS_FIELDS, ...LAYOUT_FIELDS }, DEFAULT_APP_CONFIG),
    terminalAppearance: z
        .object(fallingBack(APPEARANCE_FIELDS, DEFAULT_TERMINAL_APPEARANCE))
        .catch(DEFAULT_TERMINAL_APPEARANCE),
    shortcuts: z.record(z.string(), z.unknown()).transform(usableShortcuts).catch(DEFAULT_SETTINGS.shortcuts),
});

/** The settings page's settings in a configuration, without the layout. */
export function settingsOf(config: AppConfig): Settings {
    const settings = Object.keys(DEFAULT_SETTINGS).map((key) => [key, config[key as keyof Settings]]);
    return Object.fromEntries(settings) as unknown as Settings;
}

/** The theme preference in `value`, when it names one. */
export function parseThemePreference(value: unknown): ThemePreference | undefined {
    const parsed = THEME_SCHEMA.safeParse(value);
    return parsed.success ? parsed.data : undefined;
}

/**
 * `config.json` in the TRC home. A field it cannot use falls back to its default and the others are kept; updates
 * apply one after the other.
 */
export class AppConfigFile {
    readonly #store: JsonStore<AppConfig>;
    #last: Promise<unknown> = Promise.resolve();

    /** The configuration in `home`; a file it cannot use in full is logged in `log`. */
    constructor(home: string, log?: AppLogger) {
        const options = { salvage: CONFIG_SALVAGE, log };
        this.#store = new JsonStore(join(home, 'config.json'), CONFIG_SCHEMA, DEFAULT_APP_CONFIG, options);
    }

    /** The current configuration. */
    read(): Promise<AppConfig> {
        return this.#store.read();
    }

    /** Changes some fields and keeps the rest. */
    update(change: Partial<AppConfig>): Promise<void> {
        const next = this.#last.then(() =>
            this.#store.update((config) => ({ value: { ...config, ...change }, result: undefined })),
        );
        this.#last = next.catch(() => undefined);
        return next;
    }
}

type Fields<T> = { readonly [K in keyof T]: z.ZodType<T[K]> };

/** The fields, each with its default where it is missing. */
function defaulting<T extends object>(fields: Fields<T>, defaults: T): Fields<T> {
    return withEach(fields, (schema, key) => schema.default(defaults[key]));
}

/** The fields, each with its default where it is missing or cannot be used. */
function fallingBack<T extends object>(fields: Fields<T>, defaults: T): Fields<T> {
    return withEach(fields, (schema, key) => schema.catch(defaults[key]));
}

function withEach<T extends object>(
    fields: Fields<T>,
    change: (schema: z.ZodType, key: keyof T) => z.ZodType,
): Fields<T> {
    const entries = Object.entries(fields).map(([key, schema]) => [key, change(schema as z.ZodType, key as keyof T)]);
    return Object.fromEntries(entries) as Fields<T>;
}

/** The shortcuts whose command and keys can be used. */
function usableShortcuts(shortcuts: Readonly<Record<string, unknown>>): AppConfig['shortcuts'] {
    const usable = Object.entries(shortcuts).flatMap(([command, keys]) => {
        const parsed = SETTINGS_FIELDS.shortcuts.safeParse({ [command]: keys });
        return parsed.success ? Object.entries(parsed.data) : [];
    });
    return Object.fromEntries(usable);
}
