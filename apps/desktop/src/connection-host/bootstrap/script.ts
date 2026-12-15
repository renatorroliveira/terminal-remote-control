import { isInstallRoot, isWindowsInstallRoot } from '../../shared/hosts';

/** What the app prepends to the bootstrap script. */
export interface BootstrapParameters {
    /** Marks the script's lines, so startup-file noise is never mistaken for them. Hexadecimal. */
    readonly nonce: string;
    /** The per-host install location: absolute, or starting with `~/` (US-1.4.3). */
    readonly root: string;
    /** Whether the bootstrap is This computer's on Windows, `trcd.exe bootstrap`, whose location is a Windows path. */
    readonly windows?: boolean;
}

const NONCE_PATTERN = /^[0-9a-f]+$/;

/**
 * Builds the text piped to `/bin/sh -s` on the host: the parameters as single-quoted assignments, then the
 * script itself.
 */
export function buildBootstrapScript(template: string, parameters: BootstrapParameters): string {
    if (!NONCE_PATTERN.test(parameters.nonce)) {
        throw new Error('The bootstrap nonce must be hexadecimal.');
    }
    assertInstallRoot(parameters.root, parameters.windows === true);
    return `TRC_NONCE=${quote(parameters.nonce)}\nTRC_ROOT=${quote(parameters.root)}\n${template}`;
}

/** Throws unless `root` is an install location the bootstrap accepts; on This computer on Windows, a Windows path. */
export function assertInstallRoot(root: string, windows = false): void {
    if (!(windows ? isWindowsInstallRoot(root) : isInstallRoot(root))) {
        throw new Error(`The install location must be absolute or start with ~/: ${JSON.stringify(root)}`);
    }
}

function quote(value: string): string {
    return `'${value.replaceAll("'", "'\\''")}'`;
}
