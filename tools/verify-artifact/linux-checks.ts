/** The architectures a Linux package ships for (P-118). */
export type LinuxArch = 'x64' | 'arm64';

const ELF_MACHINES: ReadonlyMap<number, LinuxArch> = new Map([
    [0x3e, 'x64'],
    [0xb7, 'arm64'],
]);

/** The machine a Linux executable is built for, from its ELF header, or undefined for other bytes. */
export function elfMachine(bytes: Buffer): LinuxArch | undefined {
    const elf = bytes.length >= 20 && bytes.toString('latin1', 0, 4) === '\x7fELF';
    return elf ? ELF_MACHINES.get(bytes.readUInt16LE(18)) : undefined;
}

/** The app's identity on a Linux desktop (P-133). */
export const DESKTOP_ID = 'dev.trc.desktop';
/** The app's program, which also names its command, icon and AppArmor profile (P-150). */
export const EXECUTABLE = 'terminal-remote-control-desktop';

/**
 * What is wrong with a package's desktop entry (P-133): Wayland and X11 match a window to its entry by
 * `StartupWMClass`, which must be the entry's own name, and the entry must start `exec`.
 */
export function desktopEntryProblems(entry: string | undefined, exec: string): readonly string[] {
    if (entry === undefined) {
        return [`the desktop entry ${DESKTOP_ID}.desktop is missing`];
    }
    const wanted = [`StartupWMClass=${DESKTOP_ID}`, `Exec=${exec} %U`, `Icon=${EXECUTABLE}`, 'Terminal=false'];
    const lines = entry.split('\n');
    return wanted.filter((line) => !lines.includes(line)).map((line) => `the desktop entry lacks ${line}`);
}

/**
 * The names of `environment`, in `/proc/<pid>/environ`'s form, that lead into an AppImage's mount, which goes away when
 * the app quits while the daemon and its sessions run on (P-125).
 */
export function appImageLeaks(environment: string): readonly string[] {
    return environment
        .split('\0')
        .filter((entry) => /^(APPDIR|APPIMAGE|ARGV0|OWD)=/.test(entry) || entry.includes('/.mount_'))
        .map((entry) => entry.slice(0, entry.indexOf('=')));
}
