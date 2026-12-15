import { z } from 'zod';

/** The platforms the app bundles a daemon for: Linux per architecture, and one universal binary for Macs (E4). */
export const DAEMON_PLATFORMS = ['linux-x64', 'linux-arm64', 'darwin-universal'] as const;

/** One bundled daemon platform. */
export type DaemonPlatform = (typeof DAEMON_PLATFORMS)[number];

/**
 * The Windows builds of `trcd`, which run the app's SSH helpers on Windows (D-66) and are This computer's daemon
 * there (US-6.2), installed by the local bootstrap; they never go to a remote host.
 */
export const WINDOWS_PLATFORMS = ['windows-x64', 'windows-arm64'] as const;

/** One Windows build of `trcd`. */
export type WindowsPlatform = (typeof WINDOWS_PLATFORMS)[number];

/** Any bundled daemon build. */
export type BundledPlatform = DaemonPlatform | WindowsPlatform;

/** The binary's file name in a bundled platform's folder: `trcd.exe` for Windows, `trcd` elsewhere. */
export function binaryName(platform: BundledPlatform): string {
    return platform.startsWith('windows-') ? 'trcd.exe' : 'trcd';
}

/** One bundled daemon binary. */
export interface DaemonBinary {
    /** SHA-256 of the binary, in hex. */
    readonly sha256: string;
    /** Size in bytes. */
    readonly size: number;
}

/** `resources/daemon/manifest.json`, written by `pnpm build:daemon` (SEC-04.2). */
export interface DaemonManifest {
    /** The daemon version every bundled binary reports. */
    readonly version: string;
    /** The binaries, by platform. */
    readonly binaries: Readonly<Partial<Record<BundledPlatform, DaemonBinary>>>;
}

const binarySchema = z.strictObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    size: z.number().int().nonnegative(),
});

const manifestSchema = z.strictObject({
    version: z.string().min(1),
    binaries: z.strictObject({
        'linux-x64': binarySchema.exactOptional(),
        'linux-arm64': binarySchema.exactOptional(),
        'darwin-universal': binarySchema.exactOptional(),
        'windows-x64': binarySchema.exactOptional(),
        'windows-arm64': binarySchema.exactOptional(),
    }),
});

/** Parses and validates a daemon manifest. Throws when it is malformed. */
export function parseDaemonManifest(text: string): DaemonManifest {
    return manifestSchema.parse(JSON.parse(text));
}
