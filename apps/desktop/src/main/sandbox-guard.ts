import { APP_IDENTITY } from '../shared/app-identity';
import type { CommandLineSwitches } from './debugging-guard';
import { MAIN_STRINGS } from './strings';

/** Where the app runs. */
export interface Launch {
    readonly platform: NodeJS.Platform;
    readonly packaged: boolean;
}

/**
 * Whether a packaged Linux app was started without Chromium's sandbox, which keeps what a terminal prints away from the
 * user's files (P-124). The AppImage's launcher passes `--no-sandbox` where the system blocks user namespaces, as
 * Ubuntu 24.04 does for programs without an AppArmor profile, and `ELECTRON_DISABLE_SANDBOX` adds the same switch.
 */
export function lacksSandbox(commandLine: Pick<CommandLineSwitches, 'hasSwitch'>, launch: Launch): boolean {
    return launch.platform === 'linux' && launch.packaged && commandLine.hasSwitch('no-sandbox');
}

/** Where the packages that ask for the sandbox's permission are. */
export const RELEASES_URL = `${APP_IDENTITY.repositoryUrl}/releases`;
/** Where the page's Quit button goes, which its window takes as the choice to quit: the page runs no scripts. */
export const QUIT_URL = 'https://quit.invalid/';

/** The page that says why the app does not run, as a URL that holds all of it; Quit has the focus, described by why. */
export function refusalPage(): string {
    const { sandboxTitle, sandboxText, sandboxPackages, sandboxQuit } = MAIN_STRINGS;
    const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${sandboxTitle}</title>
<style>
:root { color-scheme: light dark; font: 1rem/1.6 system-ui, sans-serif; }
main { max-width: 34rem; margin: 2rem auto; padding: 0 1.5rem; }
h1 { font-size: 1.4rem; line-height: 1.3; }
button { font: inherit; min-height: 2.5rem; padding: 0 1.5rem; }
</style>
<main>
<h1>${sandboxTitle}</h1>
<p id="why">${sandboxText}</p>
<p><a href="${RELEASES_URL}">${sandboxPackages}</a></p>
<form action="${QUIT_URL}"><button autofocus aria-describedby="why">${sandboxQuit}</button></form>
</main>
</html>`;
    return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
