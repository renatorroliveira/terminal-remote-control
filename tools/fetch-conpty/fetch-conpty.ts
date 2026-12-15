/**
 * Downloads Microsoft's redistributable pseudoconsole (P-99, TECH_STACK §5.4), the NuGet package
 * `Microsoft.Windows.Console.ConPTY` pinned below, verifies the package's SHA-256, extracts it and verifies each file the
 * Windows daemon ships beside `trcd.exe`: `conpty.dll` and the `OpenConsole.exe` it runs, per architecture. The files
 * land in the build cache, from which `pnpm build:daemon` copies them; nothing is ever run from the download. The
 * daemon's local bootstrap checks the same hashes, pinned in `crates/trcd/src/bootstrap.rs`, before it installs them.
 * Run `node tools/fetch-conpty/fetch-conpty.ts`; `pnpm build:daemon` runs it on Windows.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The pinned package: its version and the SHA-256 of the `.nupkg`. */
export const CONPTY_PACKAGE = {
    id: 'microsoft.windows.console.conpty',
    version: '1.25.261109001',
    sha256: '3d77f535df848e44225c2a8912ac844fecb23f3057732b639f3034b587496f09',
} as const;

/** The Windows architectures the app ships. */
export type WindowsArch = 'x64' | 'arm64';

/** One file the daemon ships beside `trcd.exe`. */
export interface ConptyFile {
    /** Its name beside `trcd.exe`. */
    readonly name: 'conpty.dll' | 'OpenConsole.exe';
    /** Where the package keeps it. */
    readonly inPackage: string;
    /** Its pinned SHA-256. */
    readonly sha256: string;
}

/** The files of each architecture, with their pinned hashes. */
export const CONPTY_FILES: Readonly<Record<WindowsArch, readonly ConptyFile[]>> = {
    x64: [
        {
            name: 'conpty.dll',
            inPackage: 'runtimes/win-x64/native/conpty.dll',
            sha256: 'e971856f89748dc3b458125e9afdd79b5e9574a7c937676116d3cbbd3b71f492',
        },
        {
            name: 'OpenConsole.exe',
            inPackage: 'build/native/runtimes/x64/OpenConsole.exe',
            sha256: 'b17e48b07ef153b420f0a6e178bacd31fb4c3390e21ae746586213fc0719a775',
        },
    ],
    arm64: [
        {
            name: 'conpty.dll',
            inPackage: 'runtimes/win-arm64/native/conpty.dll',
            sha256: '3608cef830a1c4fbbf3981594ad3f64ebe2df6db98fe43a48a4ca7d2875d8959',
        },
        {
            name: 'OpenConsole.exe',
            inPackage: 'build/native/runtimes/arm64/OpenConsole.exe',
            sha256: 'c04334f450b5731930b63a28ac4da8a058367242dbcf2fb9b323ea25e5a23252',
        },
    ],
};

/** Where the package is downloaded from: NuGet's flat container. */
export function packageUrl(): string {
    const { id, version } = CONPTY_PACKAGE;
    return `https://api.nuget.org/v3-flatcontainer/${id}/${version}/${id}.${version}.nupkg`;
}

/** The build cache's folder for the pinned version. */
export function cacheFolder(env: NodeJS.ProcessEnv = process.env): string {
    const cache = env['TRC_CACHE_DIR'] ?? join(env['XDG_CACHE_HOME'] ?? join(homedir(), '.cache'), 'trc');
    return join(cache, 'conpty', CONPTY_PACKAGE.version);
}

/** The SHA-256 of `bytes`, in hex. */
export function sha256(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
}

/** What is wrong with the files of `arch` under `extracted`; none means they may ship. */
export function fileProblems(extracted: string, arch: WindowsArch): readonly string[] {
    return CONPTY_FILES[arch].flatMap(({ inPackage, sha256: expected }) => {
        const path = join(extracted, inPackage);
        if (!existsSync(path)) {
            return [`${inPackage} is missing from the package`];
        }
        const actual = sha256(readFileSync(path));
        return actual === expected ? [] : [`${inPackage} has SHA-256 ${actual}, not ${expected}`];
    });
}

/**
 * Makes sure the pinned package is in the build cache, downloaded, verified and extracted, and returns the extracted
 * folder; a cache that already holds verified files is used as it is.
 */
export async function fetchConpty(env: NodeJS.ProcessEnv = process.env): Promise<string> {
    const folder = cacheFolder(env);
    const extracted = join(folder, 'package');
    const stamp = join(folder, 'verified');
    if (existsSync(stamp) && readFileSync(stamp, 'utf8') === CONPTY_PACKAGE.sha256) {
        const problems = [...fileProblems(extracted, 'x64'), ...fileProblems(extracted, 'arm64')];
        if (problems.length === 0) {
            return extracted;
        }
    }
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(extracted, { recursive: true });
    const response = await fetch(packageUrl());
    if (!response.ok) {
        throw new Error(`downloading ${packageUrl()} failed: ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const actual = sha256(bytes);
    if (actual !== CONPTY_PACKAGE.sha256) {
        throw new Error(`the ConPTY package has SHA-256 ${actual}, not ${CONPTY_PACKAGE.sha256}`);
    }
    const archive = join(folder, 'conpty.nupkg');
    writeFileSync(archive, bytes);
    execFileSync(tarProgram(), ['-xf', archive, '-C', extracted], { stdio: 'inherit', windowsHide: true });
    const problems = [...fileProblems(extracted, 'x64'), ...fileProblems(extracted, 'arm64')];
    if (problems.length > 0) {
        throw new Error(`the ConPTY package does not hold the pinned files:\n${problems.join('\n')}`);
    }
    writeFileSync(stamp, CONPTY_PACKAGE.sha256);
    return extracted;
}

/** Windows' own `tar.exe`, which reads the zip a `.nupkg` is, by absolute path; `tar` elsewhere. */
function tarProgram(): string {
    return process.platform === 'win32'
        ? join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe')
        : 'tar';
}

if (import.meta.main) {
    const extracted = await fetchConpty();
    process.stdout.write(`ConPTY ${CONPTY_PACKAGE.version} verified in ${extracted}\n`);
}
