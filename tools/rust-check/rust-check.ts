/**
 * The Rust part of `pnpm check`: rustfmt, clippy with warnings denied, and nextest over the workspace. On Windows,
 * whose own build leaves out `trcd`'s Unix code, clippy also checks that code against the Linux musl target it ships
 * for, without linking, as its tests need Linux (D-62); and the tests run the Windows daemon on the pseudoconsole the
 * app ships, fetched and verified by `tools/fetch-conpty` and staged for them in `TRC_TEST_CONPTY` (P-99). Run
 * `pnpm rust:check`.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CONPTY_FILES, fetchConpty, type WindowsArch } from '../fetch-conpty/fetch-conpty.ts';

/** A program and its arguments. */
export type Command = readonly string[];

const DENY_WARNINGS = ['--', '-D', 'warnings'] as const;
const UIA_PROBE = 'tools/uia-probe/Cargo.toml';

/** The commands that check the Rust workspace on `platform`, and on Windows `tools/uia-probe`, its own workspace. */
export function rustCheckCommands(platform: NodeJS.Platform): readonly Command[] {
    const fmt = ['cargo', 'fmt', '--all', '--check'];
    const clippy = ['cargo', 'clippy', '--all-targets', '--quiet'];
    if (platform !== 'win32') {
        return [
            fmt,
            [...clippy, '--workspace', ...DENY_WARNINGS],
            ['cargo', 'nextest', 'run', '--workspace', '--cargo-quiet'],
        ];
    }
    return [
        fmt,
        [...clippy, '--workspace', ...DENY_WARNINGS],
        [...clippy, '-p', 'trcd', '--target', 'x86_64-unknown-linux-musl', ...DENY_WARNINGS],
        ['cargo', 'fmt', '--check', '--manifest-path', UIA_PROBE],
        [...clippy, '--manifest-path', UIA_PROBE, ...DENY_WARNINGS],
        ['cargo', 'nextest', 'run', '--workspace', '--cargo-quiet'],
    ];
}

/** Copies the pseudoconsole files of `arch` from the verified package at `extracted` into `folder`. */
export function stageConpty(extracted: string, arch: WindowsArch, folder: string): string {
    mkdirSync(folder, { recursive: true });
    for (const file of CONPTY_FILES[arch]) {
        copyFileSync(join(extracted, file.inPackage), join(folder, file.name));
    }
    return folder;
}

if (import.meta.main) {
    const root = resolve(import.meta.dirname, '../..');
    const env: NodeJS.ProcessEnv = { ...process.env };
    if (process.platform === 'win32') {
        const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
        env['TRC_TEST_CONPTY'] = stageConpty(await fetchConpty(), arch, join(root, 'target', 'conpty', arch));
    }
    for (const [program = '', ...args] of rustCheckCommands(process.platform)) {
        const { status, error } = spawnSync(program, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
        if (error !== undefined) {
            process.stderr.write(`cannot run ${program}: ${error.message}\n`);
        }
        if (status !== 0) {
            process.exitCode = status ?? 1;
            break;
        }
    }
}
