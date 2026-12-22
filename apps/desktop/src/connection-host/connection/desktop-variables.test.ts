import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESKTOP_VARIABLES, desktopVariables } from './desktop-variables';

const REPOSITORY = join(import.meta.dirname, '../../../../..');

describe('desktopVariables (US-7.2.2, P-129)', () => {
    it('sends only the variables that reach the desktop, never the rest of the environment', () => {
        const env = { WAYLAND_DISPLAY: 'wayland-0', LC_ALL: 'de_DE.UTF-8', SECRET_TOKEN: 'x', PATH: '/bin' };
        expect(desktopVariables(env, 'linux')).toEqual({ WAYLAND_DISPLAY: 'wayland-0', LC_ALL: 'de_DE.UTF-8' });
    });

    it('sends nothing on macOS and Windows, whose sessions have what they need', () => {
        expect(desktopVariables({ LANG: 'C' }, 'darwin')).toBeUndefined();
        expect(desktopVariables({ LANG: 'C' }, 'win32')).toBeUndefined();
    });

    it('names what the daemon takes', () => {
        const source = readFileSync(join(REPOSITORY, 'crates/trcd/src/core/desktop.rs'), 'utf8');
        const list = /const NAMES[^=]*= \[([^\]]*)\]/.exec(source)?.[1] ?? '';
        expect([...list.matchAll(/"([A-Z_]+)"/g)].map((match) => match[1])).toEqual([...DESKTOP_VARIABLES]);
    });
});
