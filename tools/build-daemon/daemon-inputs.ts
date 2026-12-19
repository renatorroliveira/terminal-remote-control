/**
 * The files the daemon is built from, so the local e2e tests can refuse a bundled daemon built before a change to
 * them (US-6.2, US-6.3): each crate's sources, build script and shell-integration scripts, and the workspace's
 * manifests, lock file, toolchain, cargo configuration and libghostty-vt pin. Tests and fixtures are not inputs, as no
 * build of the daemon reads them.
 */

import { type Dirent, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** What each crate's build reads, below the crate's folder. */
const CRATE_INPUTS = ['src', 'build', 'build.rs', 'shell-integration', 'Cargo.toml'];
/** What every crate's build reads, below the repository. */
const WORKSPACE_INPUTS = [
    'Cargo.toml',
    'Cargo.lock',
    'rust-toolchain.toml',
    '.cargo/config.toml',
    'tools/libghostty.manifest',
];

/** Every file below `repository` the daemon is built from. */
export function daemonInputs(repository: string): readonly string[] {
    const crates = readdirSync(join(repository, 'crates'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => CRATE_INPUTS.map((input) => join(repository, 'crates', entry.name, input)));
    return [...crates, ...WORKSPACE_INPUTS.map((input) => join(repository, input))].flatMap(filesIn);
}

/** The first of `files` changed after `builtAt`, in milliseconds since the epoch; a file gone by then is unchanged. */
export function changedSince(files: readonly string[], builtAt: number): string | undefined {
    return files.find((file) => (statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0) > builtAt);
}

/** A path's files: itself when it is a file, every file below it when it is a folder, none when it is missing. */
function filesIn(path: string): readonly string[] {
    const stats = statSync(path, { throwIfNoEntry: false });
    if (stats === undefined) {
        return [];
    }
    if (!stats.isDirectory()) {
        return [path];
    }
    const entries: Dirent[] = readdirSync(path, { recursive: true, withFileTypes: true });
    return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}
