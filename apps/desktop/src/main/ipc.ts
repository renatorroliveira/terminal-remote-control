import { z } from 'zod';
import { SCREEN_READER_MODES } from '../shared/accessibility';
import { MAX_CLIPBOARD_COPY, MAX_CLIPBOARD_WRITE } from '../shared/clipboard';
import { type InvokeChannel, type InvokeContract, MAX_NOTICE_BODY, MAX_NOTICE_TITLE } from '../shared/contract';
import { GUIDE_SECTION_NAMES } from '../shared/guide';
import { ADDED_HOST_ID_PATTERN, HOST_ID_PATTERN } from '../shared/hosts';
import { SIDEBAR_WIDTH } from '../shared/layout';
import { MAX_LINK_LENGTH } from '../shared/links';
import { CONTROL_COLOR } from '../shared/window-controls';
import { DEFAULT_SHELL_SCHEMA } from './known-hosts';
import { SESSION_CACHE_SCHEMA } from './session-cache';
import { SETTINGS_CHANGE_SCHEMA } from './settings-schema';

/** The part of `ipcMain` the registry uses. */
export interface IpcMainLike {
    handle(channel: string, handler: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** One handler per invoke channel. */
export type InvokeHandlers = {
    readonly [C in InvokeChannel]: (...args: InvokeContract[C]['args']) => Promise<InvokeContract[C]['result']>;
};

/** Any known host, This computer included. */
const HOST_ID = z.string().regex(HOST_ID_PATTERN);
/** A host the user added, which they can forget or move, unlike This computer (US-4.2.1). */
const ADDED_HOST_ID = z.string().regex(ADDED_HOST_ID_PATTERN);
/** The farthest point of a page a menu may open at. */
const MAX_POINT = 100_000;
const CONTROL_COLOR_TEXT = z.string().regex(CONTROL_COLOR);
const LINK = z.string().min(1).max(MAX_LINK_LENGTH);

const ARGUMENTS: { readonly [C in InvokeChannel]: z.ZodType<InvokeContract[C]['args']> } = {
    'display:get': z.tuple([]),
    'accessibility:get': z.tuple([]),
    'accessibility:set-mode': z.tuple([z.enum(SCREEN_READER_MODES)]),
    'hosts:list': z.tuple([]),
    'hosts:add': z.tuple([z.string().min(1).max(1024)]),
    'hosts:suggestions': z.tuple([]),
    'hosts:remove': z.tuple([ADDED_HOST_ID]),
    'hosts:set-install-root': z.tuple([ADDED_HOST_ID, z.string().min(1).max(4096)]),
    'links:check': z.tuple([LINK]),
    'links:open': z.tuple([LINK, z.boolean()]),
    'menus:terminal': z.tuple([z.boolean()]),
    'menus:application': z.tuple([z.number().min(0).max(MAX_POINT), z.number().min(0).max(MAX_POINT), z.boolean()]),
    'window:color-controls': z.tuple([z.strictObject({ color: CONTROL_COLOR_TEXT, symbolColor: CONTROL_COLOR_TEXT })]),
    'menus:ignore-shortcuts': z.tuple([z.boolean()]),
    'clipboard:write': z.tuple([HOST_ID, z.string().max(MAX_CLIPBOARD_WRITE)]),
    'clipboard:copy': z.tuple([z.string().max(MAX_CLIPBOARD_COPY)]),
    'clipboard:select': z.tuple([z.string().min(1).max(MAX_CLIPBOARD_COPY)]),
    'notifications:post': z.tuple([
        z
            .object({
                title: z.string().min(1).max(MAX_NOTICE_TITLE),
                body: z.string().max(MAX_NOTICE_BODY),
                key: z.string().min(1).max(512),
            })
            .strict(),
    ]),
    'sidebar:get-width': z.tuple([]),
    'sidebar:set-width': z.tuple([z.number().int().min(SIDEBAR_WIDTH.min).max(SIDEBAR_WIDTH.max)]),
    'sidebar:get-collapsed': z.tuple([]),
    'sidebar:set-collapsed': z.tuple([z.boolean()]),
    'settings:get': z.tuple([]),
    'settings:set': z.tuple([SETTINGS_CHANGE_SCHEMA]),
    'hosts:set-clipboard-writes': z.tuple([HOST_ID, z.boolean()]),
    'hosts:set-shell-integration': z.tuple([HOST_ID, z.boolean()]),
    'hosts:set-daemon-removed': z.tuple([HOST_ID, z.boolean()]),
    'hosts:set-default-shell': z.tuple([HOST_ID, DEFAULT_SHELL_SCHEMA.or(z.undefined())]),
    'help:open-guide': z.tuple([z.enum(GUIDE_SECTION_NAMES).or(z.undefined())]),
    'app:quit': z.tuple([]),
    'app:quit-notice-opened': z.tuple([]),
    'sessions:load': z.tuple([]),
    'sessions:save': z.tuple([SESSION_CACHE_SCHEMA]),
};

/**
 * Registers the invoke handlers. Every request must come from the app's own page and carry arguments the
 * contract allows, validated with zod; anything else is rejected (TECH_STACK §4.2).
 */
export function registerHandlers(
    ipc: IpcMainLike,
    handlers: InvokeHandlers,
    isTrusted: (event: unknown) => boolean,
): void {
    for (const channel of Object.keys(handlers) as InvokeChannel[]) {
        register(ipc, channel, handlers[channel] as Handler<typeof channel>, isTrusted);
    }
}

type Handler<C extends InvokeChannel> = (...args: InvokeContract[C]['args']) => Promise<InvokeContract[C]['result']>;

function register<C extends InvokeChannel>(
    ipc: IpcMainLike,
    channel: C,
    handler: Handler<C>,
    isTrusted: (event: unknown) => boolean,
): void {
    const schema = ARGUMENTS[channel] as z.ZodType<InvokeContract[C]['args']>;
    ipc.handle(channel, async (event, ...args) => {
        if (!isTrusted(event)) {
            throw new Error(`${channel}: untrusted sender`);
        }
        const parsed = schema.safeParse(args);
        if (!parsed.success) {
            throw new Error(`${channel}: invalid arguments`);
        }
        return handler(...parsed.data);
    });
}
