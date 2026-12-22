import type { TestSeam } from './test-seam';

/** What decides whether the app has This computer. */
export interface LocalHostSources {
    readonly platform: NodeJS.Platform;
    /** Whether this is a test build (P-14). */
    readonly testBuild: boolean;
    readonly seam: TestSeam;
    /** The TRC home, where the local daemon installs (P-56). */
    readonly home: string;
}

/** The OSes whose app has This computer: macOS from E4, Windows from 0.8.0 and Linux from 0.9.0 (PRD §7.4). */
const LOCAL_PLATFORMS: ReadonlySet<NodeJS.Platform> = new Set(['darwin', 'win32', 'linux']);

/**
 * Where This computer's daemon installs, in the TRC home (P-56), or `undefined` when the app has no local host. A test
 * build has it only when a test gives its daemon a scratch home, so no other test launch registers a LaunchAgent, a Run
 * value or a Linux service (P-58).
 */
export function localHostRoot(sources: LocalHostSources): string | undefined {
    if (!LOCAL_PLATFORMS.has(sources.platform)) {
        return undefined;
    }
    if (sources.testBuild && sources.seam.localHome === undefined) {
        return undefined;
    }
    return sources.home;
}
