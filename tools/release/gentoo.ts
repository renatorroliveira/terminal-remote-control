/**
 * Brings the Gentoo overlay to a release (P-149): `packaging/gentoo` with its ebuild named for the version, beside the
 * version before it, and a `Manifest` of the debs both install, so Portage checks what it downloads. The release
 * workflow runs it in a checkout of github.com/renatorroliveira/terminal-remote-control-overlay, which users add to
 * Portage (website/content/guide/install.md). Run `node tools/release/gentoo.ts <version> <packages folder> <overlay folder>` to make one
 * from packages at hand.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './repository.ts';
import { compareVersions, isRelease } from './versions.ts';

const NAME = 'terminal-remote-control';
const PACKAGE = `gui-terms/${NAME}`;
/** The versions the overlay offers: the newest, and the one before it to go back to. */
const KEPT = 2;

/** The debs the ebuild downloads, one per architecture. */
export function gentooDistfiles(version: string): readonly string[] {
    return ['amd64', 'arm64'].map((arch) => `${NAME}-${version}-linux-${arch}.deb`);
}

/** A `Manifest` line for a file the ebuild downloads: its size, BLAKE2B and SHA512, as GLEP 74 defines them. */
export function manifestLine(name: string, bytes: Buffer): string {
    const digest = (algorithm: string): string => createHash(algorithm).update(bytes).digest('hex');
    return `DIST ${name} ${bytes.length} BLAKE2B ${digest('blake2b512')} SHA512 ${digest('sha512')}`;
}

/**
 * Adds `version` to the overlay in `overlay`, from its debs in the folder `packages`, and drops all but the newest two
 * versions. Running it again for the same release changes nothing.
 */
export function updateOverlay(version: string, packages: string, overlay: string): void {
    if (!isRelease(version)) {
        throw new Error(`not a release version: ${JSON.stringify(version)}`);
    }
    const added = gentooDistfiles(version).map((name) => manifestLine(name, readFileSync(join(packages, name))));
    cpSync(join(ROOT, 'packaging/gentoo'), overlay, { recursive: true });
    cpSync(join(ROOT, 'LICENSE'), join(overlay, 'LICENSE'));
    const folder = join(overlay, PACKAGE);
    renameSync(join(folder, `${NAME}.ebuild`), join(folder, ebuildName(version)));

    const versions = offeredVersions(folder);
    const kept = versions.slice(-KEPT);
    for (const dropped of versions.slice(0, -KEPT)) {
        rmSync(join(folder, ebuildName(dropped)));
    }
    const manifest = join(folder, 'Manifest');
    const known = existsSync(manifest) ? readFileSync(manifest, 'utf8').split('\n') : [];
    const lines = kept.flatMap((each) =>
        each === version ? added : known.filter((line) => gentooDistfiles(each).includes(line.split(' ')[1] ?? '')),
    );
    writeFileSync(manifest, `${lines.join('\n')}\n`);
}

function ebuildName(version: string): string {
    return `${NAME}-${version}.ebuild`;
}

/** The versions with an ebuild in `folder`, oldest first. */
function offeredVersions(folder: string): readonly string[] {
    return readdirSync(folder)
        .filter((file) => file.startsWith(`${NAME}-`) && file.endsWith('.ebuild'))
        .map((file) => file.slice(NAME.length + 1, -'.ebuild'.length))
        .sort(compareVersions);
}

if (import.meta.main) {
    const [version, packages, overlay] = process.argv.slice(2);
    if (version === undefined || packages === undefined || overlay === undefined) {
        throw new Error('usage: node tools/release/gentoo.ts <version> <packages folder> <overlay folder>');
    }
    updateOverlay(version, packages, overlay);
}
