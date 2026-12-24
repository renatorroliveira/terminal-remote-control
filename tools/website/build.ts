/**
 * Builds the website into `website/public` (US-8.1, P-151): writes the latest release's data for the templates, runs the pinned
 * Hugo, and checks every page it made, the guide's against its other forms. `pnpm site` builds it, and `pnpm site:serve` serves it on this computer while you
 * edit. `TRC_SITE_URL` overrides the address in `website/hugo.toml`, and `GITHUB_TOKEN` raises GitHub's rate limit.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { APP_IDENTITY } from '../../apps/desktop/src/shared/app-identity.ts';
import { readGuide } from '../user-docs/pages.ts';
import { guideProblems } from './check-guide.ts';
import { readSite, siteProblems } from './check-site.ts';
import { fetchHugo } from './hugo.ts';
import { fetchRelease } from './release-data.ts';

const WEBSITE = resolve(import.meta.dirname, '../../website');
const RELEASE = resolve(WEBSITE, 'data/release.json');
const OUTPUT = resolve(WEBSITE, 'public');

async function writeRelease(): Promise<void> {
    const repository = new URL(APP_IDENTITY.repositoryUrl).pathname.slice(1);
    const release = await fetchRelease(repository, process.env['GITHUB_TOKEN']);
    mkdirSync(dirname(RELEASE), { recursive: true });
    writeFileSync(RELEASE, `${JSON.stringify(release, undefined, 4)}\n`);
}

const serve = process.argv.includes('--serve');
if (!(serve && existsSync(RELEASE))) {
    await writeRelease();
}
const program = await fetchHugo();
const address = process.env['TRC_SITE_URL'];
if (!serve) {
    rmSync(OUTPUT, { recursive: true, force: true });
}
// The served pages stay in memory, as they have Hugo's reloading script, which must not reach the built site.
const options = serve
    ? ['server', '--bind', '127.0.0.1', '--renderToMemory']
    : ['build', '--minify', ...(address === undefined ? [] : ['--baseURL', address])];
const { status } = spawnSync(program, [...options, '--source', WEBSITE], { stdio: 'inherit', windowsHide: true });
if (status !== 0) {
    process.exit(status ?? 1);
}
if (!serve) {
    const problems = [...siteProblems(OUTPUT), ...guideProblems(readGuide(), readSite(OUTPUT))];
    for (const problem of problems) {
        console.error(problem);
    }
    process.exitCode = problems.length === 0 ? 0 : 1;
}
