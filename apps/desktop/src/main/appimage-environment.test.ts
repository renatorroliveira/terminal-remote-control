import { describe, expect, it } from 'vitest';
import { leaveAppImage } from './appimage-environment';

const MOUNT = '/tmp/.mount_trc-deAbCdEf';
const EXECUTABLE = `${MOUNT}/terminal-remote-control-desktop`;
const RUNTIME = { APPDIR: MOUNT, APPIMAGE: '/home/t/trc.AppImage', ARGV0: './trc.AppImage', OWD: '/home/t' };
const ADDED = ':/usr/share/gnome:/usr/local/share/:/usr/share/';

describe('leaveAppImage (P-125)', () => {
    it('gives back the environment the user started the AppImage with', () => {
        const env: Record<string, string | undefined> = {
            ...RUNTIME,
            HOME: '/home/t',
            PATH: `${MOUNT}:${MOUNT}/usr/sbin:/usr/local/bin:/usr/bin`,
            LD_LIBRARY_PATH: `${MOUNT}/usr/lib:/opt/lib`,
            XDG_DATA_DIRS: `${MOUNT}/usr/share/:/home/t/.local/share/flatpak:/usr/share${ADDED}`,
            GSETTINGS_SCHEMA_DIR: `${MOUNT}/usr/share/glib-2.0/schemas`,
        };
        leaveAppImage(env, EXECUTABLE);
        expect(env).toEqual({
            HOME: '/home/t',
            PATH: '/usr/local/bin:/usr/bin',
            LD_LIBRARY_PATH: '/opt/lib',
            XDG_DATA_DIRS: '/home/t/.local/share/flatpak:/usr/share',
        });
    });

    it('leaves a variable the user had not set unset', () => {
        const env: Record<string, string | undefined> = {
            ...RUNTIME,
            LD_LIBRARY_PATH: `${MOUNT}/usr/lib`,
            XDG_DATA_DIRS: `${MOUNT}/usr/share/${ADDED}`,
        };
        leaveAppImage(env, EXECUTABLE);
        expect(env).toEqual({});
    });

    it('changes nothing when the app itself is not in an AppImage', () => {
        const env = { ...RUNTIME, PATH: `${MOUNT}:/usr/bin` };
        leaveAppImage(env, '/opt/Terminal Remote Control/terminal-remote-control-desktop');
        expect(env).toEqual({ ...RUNTIME, PATH: `${MOUNT}:/usr/bin` });
        const plain = { PATH: '/usr/bin' };
        leaveAppImage(plain, '/usr/bin/terminal-remote-control-desktop');
        expect(plain).toEqual({ PATH: '/usr/bin' });
    });
});
