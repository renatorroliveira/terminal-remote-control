/** A release file and its SHA-256 digest. */
export interface Digest {
    readonly name: string;
    readonly sha256: string;
}

const ARCHITECTURES = ['arm64', 'x64'] as const;
/** The macOS and the Windows package names after `TRC-<version>-`, per architecture (P-19, P-87). */
const MAC_PACKAGES: readonly ((arch: string) => string)[] = [(arch) => `mac-${arch}.dmg`, (arch) => `mac-${arch}.zip`];
const WINDOWS_PACKAGES: readonly ((arch: string) => string)[] = [
    (arch) => `win-${arch}-setup.exe`,
    (arch) => `win-${arch}.zip`,
];
/**
 * The Linux package names after `terminal-remote-control-<version>-`, the name package managers know the app by, each with
 * its own format's word for the architecture (P-118, P-150).
 */
const LINUX_PACKAGES: readonly ((arch: string) => string)[] = [
    (arch) => `linux-${arch === 'x64' ? 'x86_64' : 'arm64'}.AppImage`,
    (arch) => `linux-${arch === 'x64' ? 'amd64' : 'arm64'}.deb`,
    (arch) => `linux-${arch === 'x64' ? 'x86_64' : 'aarch64'}.rpm`,
];
/** The user guide to read apart from the app: the whole of it as a PDF, and as man pages (P-153, P-154). */
const GUIDES = ['user-guide.pdf', 'man-pages.zip'] as const;

/**
 * The files a release ships, in order: the macOS dmg and zip, the Windows installer and zip, then the Linux AppImage, deb
 * and rpm, each for arm64 and x64 (P-19, P-87, P-118), and the user guide as a PDF and as man pages. Fails when `files` lacks one, so a release never goes out incomplete.
 */
export function releaseAssets(files: readonly string[], version: string): readonly string[] {
    const named = (product: string, packages: readonly ((arch: string) => string)[]): readonly string[] =>
        ARCHITECTURES.flatMap((arch) => packages.map((name) => `${product}-${version}-${name(arch)}`));
    const expected = [
        ...named('TRC', MAC_PACKAGES),
        ...named('TRC', WINDOWS_PACKAGES),
        ...named('terminal-remote-control', LINUX_PACKAGES),
        ...GUIDES.map((guide) => `terminal-remote-control-${version}-${guide}`),
    ];
    const missing = expected.filter((name) => !files.includes(name));
    if (missing.length > 0) {
        throw new Error(`missing release packages: ${missing.join(', ')}`);
    }
    return expected;
}

/** The text of `SHA256SUMS.txt`, in the format `shasum -a 256 -c` checks. */
export function sha256Sums(digests: readonly Digest[]): string {
    return digests.map(({ name, sha256 }) => `${sha256}  ${name}\n`).join('');
}
