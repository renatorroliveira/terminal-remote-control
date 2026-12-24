/** One file of a release, as the Downloads page lists it. */
export interface ReleaseAsset {
    readonly name: string;
    readonly size: number;
    readonly url: string;
    /** From `SHA256SUMS.txt`, which has no line for itself. */
    readonly sha256?: string;
}

/** The latest release, as the site's templates read it from `website/data/release.json`. */
export interface ReleaseData {
    readonly version: string;
    /** The day it was published, as `2026-12-24`. */
    readonly date: string;
    readonly url: string;
    readonly assets: readonly ReleaseAsset[];
}

/** The parts of GitHub's answer about a release that the site needs. */
export interface GitHubRelease {
    readonly tag_name: string;
    readonly published_at: string;
    readonly html_url: string;
    readonly draft: boolean;
    readonly assets: readonly {
        readonly name: string;
        readonly size: number;
        readonly browser_download_url: string;
        readonly digest?: string | null;
    }[];
}

/** The file with the checksums of a release's files. */
export const SUMS_FILE = 'SHA256SUMS.txt';

/**
 * The site's data for `release`, with the checksums its own file names. Throws when a file has none there, or when
 * GitHub's digest of the file differs, so the site never shows a checksum that the download doesn't match.
 */
export function releaseData(release: GitHubRelease, sums: string): ReleaseData {
    const hashes = new Map(
        sums
            .split('\n')
            .filter((line) => line !== '')
            .map((line) => [line.slice(66), line.slice(0, 64)] as const),
    );
    const assets = release.assets.map(({ name, size, browser_download_url: url, digest }) => {
        if (name === SUMS_FILE) {
            return { name, size, url };
        }
        const sha256 = hashes.get(name);
        if (sha256 === undefined) {
            throw new Error(`${SUMS_FILE} of ${release.tag_name} has no checksum for ${name}`);
        }
        if (typeof digest === 'string' && digest !== `sha256:${sha256}`) {
            throw new Error(`${name} of ${release.tag_name} has the digest ${digest}, not sha256:${sha256}`);
        }
        return { name, size, url, sha256 };
    });
    return {
        version: release.tag_name.replace(/^v/, ''),
        date: release.published_at.slice(0, 10),
        url: release.html_url,
        assets,
    };
}

/** The latest published release of `repository`, such as `owner/name`, from GitHub. */
export async function fetchRelease(repository: string, token: string | undefined): Promise<ReleaseData> {
    const headers = { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const answer = await fetched(`https://api.github.com/repos/${repository}/releases/latest`, headers);
    const release = (await answer.json()) as GitHubRelease;
    const sums = release.assets.find((asset) => asset.name === SUMS_FILE);
    if (sums === undefined) {
        throw new Error(`${release.tag_name} has no ${SUMS_FILE}`);
    }
    return releaseData(release, await (await fetched(sums.browser_download_url, {})).text());
}

async function fetched(url: string, headers: Record<string, string>): Promise<Response> {
    const response = await fetch(url, { headers });
    if (!response.ok) {
        throw new Error(`${url} answered ${response.status}`);
    }
    return response;
}
