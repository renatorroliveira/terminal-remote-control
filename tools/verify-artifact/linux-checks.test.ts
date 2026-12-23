import { describe, expect, it } from 'vitest';
import { appImageLeaks, desktopEntryProblems, elfMachine } from './linux-checks.ts';

function elf(machine: number): Buffer {
    const bytes = Buffer.alloc(64);
    bytes.write('\x7fELF', 0, 'latin1');
    bytes.writeUInt16LE(machine, 18);
    return bytes;
}

describe('elfMachine', () => {
    it('reads the architecture of an ELF program, and nothing from other bytes', () => {
        expect(elfMachine(elf(0x3e))).toBe('x64');
        expect(elfMachine(elf(0xb7))).toBe('arm64');
        expect(elfMachine(elf(0x28))).toBeUndefined();
        expect(elfMachine(Buffer.from('#!/bin/sh\necho a script of more than twenty bytes\n'))).toBeUndefined();
        expect(elfMachine(Buffer.alloc(3))).toBeUndefined();
    });
});

describe('desktopEntryProblems (P-133)', () => {
    const entry =
        '[Desktop Entry]\nExec=AppRun %U\nTerminal=false\nIcon=terminal-remote-control-desktop\nStartupWMClass=dev.trc.desktop\n';

    it('passes an entry that starts the app and names its windows', () => {
        expect(desktopEntryProblems(entry, 'AppRun')).toEqual([]);
    });

    it('names what an entry lacks, and an entry that is missing', () => {
        expect(
            desktopEntryProblems(
                entry.replace('dev.trc.desktop', 'Terminal'),
                '/usr/bin/terminal-remote-control-desktop',
            ),
        ).toEqual([
            'the desktop entry lacks StartupWMClass=dev.trc.desktop',
            'the desktop entry lacks Exec=/usr/bin/terminal-remote-control-desktop %U',
        ]);
        expect(desktopEntryProblems(undefined, 'AppRun')).toEqual([
            'the desktop entry dev.trc.desktop.desktop is missing',
        ]);
    });
});

describe('appImageLeaks (P-125)', () => {
    it('names each variable that leads into the AppImage’s mount', () => {
        const environment = 'HOME=/home/a\0PATH=/tmp/.mount_TRCab/usr/sbin:/usr/bin\0APPDIR=/tmp/.mount_TRCab\0';
        expect(appImageLeaks(environment)).toEqual(['PATH', 'APPDIR']);
        expect(appImageLeaks('HOME=/home/a\0PATH=/usr/bin\0')).toEqual([]);
    });
});
