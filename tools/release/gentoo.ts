/**
 * Makes the Gentoo repository a release attaches (P-134): `packaging/gentoo` with its ebuild named for the version and
 * a `Manifest` of the two debs the ebuild installs, so Portage checks what it downloads. Users unpack it and name the
 * folder in `/etc/portage/repos.conf` (USER_GUIDE.md). Run `node tools/release/gentoo.ts <version> <packages folder>`
 * to make one from packages at hand.
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, run } from './repository.ts';

const PACKAGE = 'app-misc/trc-desktop-bin';
/** The folder the archive holds, and the name of the repository in it. */
const REPOSITORY = 'trc-gentoo';

/** The same files always make the same archive, so a publish that resumes finds the sums it published (GNU tar). */
const REPRODUCIBLE = ['--owner=0', '--group=0', '--numeric-owner', '--sort=name', '--mtime=@0', '--mode=u=rwX,go=rX'];

/** The debs the ebuild downloads, one per architecture. */
export function gentooDistfiles(version: string): readonly string[] {
    return ['amd64', 'arm64'].map((arch) => `TRC-${version}-linux-${arch}.deb`);
}

/** The archive's name among a release's packages. */
export function gentooArchive(version: string): string {
    return `TRC-${version}-gentoo.tar.gz`;
}

/** A `Manifest` line for a file the ebuild downloads: its size, BLAKE2B and SHA512, as GLEP 74 defines them. */
export function manifestLine(name: string, bytes: Buffer): string {
    const digest = (algorithm: string): string => createHash(algorithm).update(bytes).digest('hex');
    return `DIST ${name} ${bytes.length} BLAKE2B ${digest('blake2b512')} SHA512 ${digest('sha512')}`;
}

/** Writes the archive for `version` into `packages`, the folder that holds the release's debs, and returns its name. */
export function writeGentooRepository(version: string, packages: string): string {
    const scratch = mkdtempSync(join(tmpdir(), 'trc-gentoo-'));
    try {
        const repository = join(scratch, REPOSITORY);
        cpSync(join(ROOT, 'packaging/gentoo'), repository, { recursive: true });
        const folder = join(repository, PACKAGE);
        renameSync(join(folder, 'trc-desktop-bin.ebuild'), join(folder, `trc-desktop-bin-${version}.ebuild`));
        const lines = gentooDistfiles(version).map((name) => manifestLine(name, readFileSync(join(packages, name))));
        writeFileSync(join(folder, 'Manifest'), `${lines.join('\n')}\n`);
        const archive = gentooArchive(version);
        run('tar', ['-czf', join(packages, archive), ...REPRODUCIBLE, '-C', scratch, REPOSITORY]);
        return archive;
    } finally {
        rmSync(scratch, { recursive: true, force: true });
    }
}

if (import.meta.main) {
    const [version, packages] = process.argv.slice(2);
    if (version === undefined || packages === undefined) {
        throw new Error('usage: node tools/release/gentoo.ts <version> <packages folder>');
    }
    process.stdout.write(`${writeGentooRepository(version, packages)}\n`);
}
