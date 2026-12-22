import { existsSync } from 'node:fs';
import type { ConnectionFailure } from '../../shared/connection';
import { startSsh } from './ssh-process';
import type { Channel, ClosedChannel, Transport } from './transport';

/** The shell that runs the bootstrap on This computer, as `exec /bin/sh -s` runs it over SSH. */
const LOCAL_SHELL = '/bin/sh';
/**
 * The variables the local bootstrap, and so the daemon it starts, gets from the app: those the LaunchAgent's plist
 * keeps (P-60); sessions start with a cleared environment of their own.
 */
const PASSED_VARIABLES = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH'] as const;
/** What leads to the user's service manager on Linux, kept from a test build's daemon in its scratch home (P-58). */
const SESSION_VARIABLES = ['XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME', 'DBUS_SESSION_BUS_ADDRESS'] as const;
/** Tells the bootstrap that it runs on This computer. */
const LOCAL_MARK = ['TRC_LOCAL', '1'] as const;
/** How many of the shell's last error lines a failure keeps. */
const DETAIL_LINES = 20;

/**
 * The variables the local bootstrap gets on Windows, and so the daemon it starts: what Windows programs need to run and
 * find the user's folders. Sessions start with the user's own environment from their token (TECH_STACK §8).
 */
const WINDOWS_VARIABLES = [
    'SystemRoot',
    'SystemDrive',
    'windir',
    'ComSpec',
    'PATH',
    'PATHEXT',
    'USERPROFILE',
    'USERNAME',
    'USERDOMAIN',
    'APPDATA',
    'LOCALAPPDATA',
    'TEMP',
    'TMP',
] as const;

/** How This computer's channel starts: the app's environment, and the home folder its daemon sees. */
export interface LocalLaunch {
    readonly env: Readonly<Record<string, string | undefined>>;
    /** The home folder for the bootstrap and the daemon: the user's, or a scratch one in test builds (P-58). */
    readonly home?: string | undefined;
    /**
     * On Windows, the bundled `trcd.exe`, whose `bootstrap` installs and reaches the daemon there (US-6.2, P-101), as
     * `/bin/sh` runs the script elsewhere.
     */
    readonly trcd?: string | undefined;
}

/**
 * The environment the local bootstrap runs with: only {@link PASSED_VARIABLES}, with `HOME` set to `home`,
 * {@link SESSION_VARIABLES} in the user's own home, which start the daemon at login on Linux (P-119), and
 * {@link LOCAL_MARK}.
 */
export function localEnvironment(launch: LocalLaunch): Readonly<Record<string, string>> {
    const ownHome = launch.home === undefined || launch.home === launch.env['HOME'];
    const names = [...PASSED_VARIABLES, ...(ownHome ? SESSION_VARIABLES : [])];
    const entries = names.flatMap((name) => {
        const value = name === 'HOME' ? (launch.home ?? launch.env['HOME']) : launch.env[name];
        return value === undefined ? [] : [[name, value] as const];
    });
    return Object.fromEntries([...entries, LOCAL_MARK]);
}

/** The environment of `trcd.exe bootstrap` on Windows: only {@link WINDOWS_VARIABLES}. */
export function windowsEnvironment(
    env: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> {
    const entries = WINDOWS_VARIABLES.flatMap((name) => {
        const value = env[name];
        return value === undefined ? [] : [[name, value] as const];
    });
    return Object.fromEntries(entries);
}

/**
 * This computer's transport (P-59): the bootstrap runs in a local `/bin/sh`, or on Windows in the bundled
 * `trcd.exe bootstrap`, that the app starts directly, with no SSH, so the daemon is reached only through its standard
 * input and output and nothing listens (SEC-01; on Windows through a pipe only the user may open, SEC-02).
 */
export class LocalTransport implements Transport {
    readonly #launch: LocalLaunch;

    /** A transport that starts the local shell with `launch`. */
    constructor(launch: LocalLaunch) {
        this.#launch = launch;
    }

    /** Nothing to check on macOS, where `/bin/sh` is part of the system; on Windows, that the app has its daemon. */
    check(): Promise<ConnectionFailure | undefined> {
        const trcd = this.#launch.trcd;
        if (trcd !== undefined && !existsSync(trcd)) {
            return Promise.resolve({ kind: 'other', details: `the daemon bundled with the app is missing: ${trcd}` });
        }
        return Promise.resolve(undefined);
    }

    /**
     * Starts `/bin/sh -s` in the home folder, reading the bootstrap from its standard input; on Windows,
     * `trcd.exe bootstrap` in Windows' own folder, reading its parameters.
     */
    open(): Promise<Channel> {
        const trcd = this.#launch.trcd;
        if (trcd !== undefined) {
            const env = windowsEnvironment(this.#launch.env);
            return Promise.resolve(
                startSsh({
                    program: trcd,
                    args: ['bootstrap'],
                    env,
                    nonce: '',
                    onHelper: () => undefined,
                    cwd: env['SystemRoot'],
                }),
            );
        }
        const env = localEnvironment(this.#launch);
        return Promise.resolve(
            startSsh({
                program: LOCAL_SHELL,
                args: ['-s'],
                env,
                nonce: '',
                onHelper: () => undefined,
                cwd: env['HOME'],
            }),
        );
    }

    /** A local bootstrap that ended early names nothing SSH could explain, so its own last error lines are the details. */
    async closed(channel: Channel): Promise<ClosedChannel> {
        await channel.exited;
        const details = channel.stderr.filter((line) => line.trim() !== '').slice(-DETAIL_LINES);
        return { kind: 'other', details: details.join('\n') };
    }

    /** This computer has no host key, so it records none. */
    acceptHostKey(): Promise<string | undefined> {
        return Promise.resolve(undefined);
    }

    /** Nothing to release. */
    dispose(): Promise<void> {
        return Promise.resolve();
    }
}
