import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { missingPrograms, privateEnvironment } from './private-desktop.ts';

const folders = { config: '/s/config', data: '/s/data', state: '/s/state', runtime: '/s/run' };

describe('the environment of a private desktop (D-27)', () => {
    const desktop = {
        HOME: '/home/me',
        PATH: '/usr/bin',
        XDG_CACHE_HOME: '/home/me/.cache',
        DISPLAY: ':1',
        WAYLAND_DISPLAY: 'wayland-0',
        XAUTHORITY: '/run/user/1000/xauth',
        DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus',
        XDG_RUNTIME_DIR: '/run/user/1000',
        XDG_CONFIG_HOME: '/home/me/.config',
        XDG_CURRENT_DESKTOP: 'KDE',
        XDG_SESSION_TYPE: 'wayland',
        SESSION_MANAGER: 'local/x',
        AT_SPI_BUS_ADDRESS: 'unix:path=/run/user/1000/at-spi/bus_1',
    };
    const env = privateEnvironment(desktop, folders, ':7', 'marker-1');

    it('leads to nothing of the desktop it was started from', () => {
        const values = Object.values(env).join('\n');
        expect(values).not.toContain('/run/user/1000');
        expect(values).not.toContain('/home/me/.config');
        for (const name of [
            'WAYLAND_DISPLAY',
            'XAUTHORITY',
            'DBUS_SESSION_BUS_ADDRESS',
            'SESSION_MANAGER',
            'AT_SPI_BUS_ADDRESS',
        ]) {
            expect(env).not.toHaveProperty(name);
        }
    });

    it('uses its own display, folders and in-memory settings, and is marked as its own', () => {
        expect(env).toMatchObject({
            DISPLAY: ':7',
            XDG_CONFIG_HOME: '/s/config',
            XDG_DATA_HOME: '/s/data',
            XDG_STATE_HOME: '/s/state',
            XDG_RUNTIME_DIR: '/s/run',
            XDG_SESSION_TYPE: 'x11',
            GSETTINGS_BACKEND: 'memory',
            TRC_PRIVATE_DESKTOP: 'marker-1',
        });
    });

    it('keeps the home folder, the path and the download caches, which the tools need', () => {
        expect(env).toMatchObject({ HOME: '/home/me', PATH: '/usr/bin', XDG_CACHE_HOME: '/home/me/.cache' });
    });
});

describe('the programs a private desktop needs', () => {
    it('names each one that is missing', () => {
        expect(missingPrograms((name) => name === 'Xvfb')).toEqual(['dbus-run-session']);
        expect(missingPrograms(() => true)).toEqual([]);
    });
});

const usable = process.platform === 'linux' && missingPrograms().length === 0;

describe.skipIf(!usable)('a private desktop', () => {
    const script = join(import.meta.dirname, 'private-desktop.ts');
    const inside = (command: string) =>
        spawnSync(process.execPath, [script, 'sh', '-c', command], { encoding: 'utf8', timeout: 30_000 });

    it('passes on the output and the exit status, and leaves neither its folder nor a process behind', () => {
        const run = inside('echo "$XDG_RUNTIME_DIR|$TRC_PRIVATE_DESKTOP"; sleep 300 & exit 3');
        expect(run.status).toBe(3);
        const [runtime = '', marker = ''] = run.stdout.trim().split('|');
        expect(runtime).toMatch(/^\/tmp\//);
        expect(existsSync(runtime)).toBe(false);
        const left = execFileSync(
            'sh',
            ['-c', `grep -lsz "^TRC_PRIVATE_DESKTOP=${marker}$" /proc/[0-9]*/environ || true`],
            {
                encoding: 'utf8',
            },
        );
        expect(left).toBe('');
    });

    it('has a session bus of its own that starts services', () => {
        const run = inside(
            'dbus-send --session --print-reply --dest=org.freedesktop.DBus / org.freedesktop.DBus.GetId',
        );
        expect(run.stdout).toContain('method return');
        expect(run.stdout).not.toContain(process.env['DBUS_SESSION_BUS_ADDRESS'] ?? 'no session bus');
    });
});
