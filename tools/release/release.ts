/**
 * Starts the release workflow on GitHub and watches it (P-21, D-42): `pnpm release <major|minor|patch> [--dry-run]`.
 * The workflow does the rest; a dry run builds and checks everything without pushing or publishing. The same run
 * starts from the Actions tab's Run workflow button.
 */
import { setTimeout as delay } from 'node:timers/promises';
import { parseArguments, type ReleaseOptions } from './arguments.ts';
import { capture, run } from './repository.ts';

/** A workflow run as `gh run list --json databaseId,createdAt` lists it. */
export interface ListedRun {
    readonly databaseId: number;
    readonly createdAt: string;
}

/** How a release run ended, and its publish, overlay and website jobs: GitHub's word for it, or '' for a job that never ran. */
export interface RunConclusions {
    readonly run: string;
    readonly publish: string;
    readonly overlay: string;
    readonly website: string;
}

const WORKFLOW = 'release.yml';
const CLOCK_SKEW_MS = 10_000;
/** The called workflow's job that publishes the website, as the run names it. */
const WEBSITE_JOB = 'website / publish to GitHub Pages';

/**
 * Dispatches the workflow from `main`, follows the caller's newest run created no more than 10 s before the dispatch
 * (to allow for clock skew), and fails when it did not release or did not update the Gentoo overlay or the website.
 */
export async function release(options: ReleaseOptions): Promise<void> {
    run('gh', ['auth', 'status']);
    const user = capture('gh', ['api', 'user', '--jq', '.login']);
    const since = Date.now() - CLOCK_SKEW_MS;
    run('gh', [
        'workflow',
        'run',
        WORKFLOW,
        '--ref',
        'main',
        '-f',
        `bump=${options.bump}`,
        '-f',
        `dry-run=${options.dryRun}`,
    ]);
    const started = await ownRun(user, since);
    run('gh', ['run', 'watch', started]);
    const problem = runProblem(options, runConclusions(started));
    if (problem !== undefined) {
        throw new Error(problem);
    }
}

/** The newest run created at or after `since`, from runs listed newest first; undefined when none is. */
export function startedRun(runs: readonly ListedRun[], since: number): string | undefined {
    const found = runs.find((listed) => Date.parse(listed.createdAt) >= since);
    return found === undefined ? undefined : String(found.databaseId);
}

/**
 * What went wrong with a finished run, and what to do about it; undefined when it released and updated the overlay and the
 * website, or was a dry run that passed. Once the publish job has started, a version may be out, and another run would release the
 * next one, so only the failed job may run again.
 */
export function runProblem(options: ReleaseOptions, ended: RunConclusions): string | undefined {
    if (ended.publish === 'success') {
        return afterReleaseProblem(ended);
    }
    if (options.dryRun) {
        return ended.run === 'success' ? undefined : `the dry run ${outcome(ended.run)}`;
    }
    if (ended.publish === '' || ended.publish === 'skipped') {
        return `the release run ${outcome(ended.run)} without publishing, so nothing was released`;
    }
    return `the publish job ${outcome(ended.publish)}, maybe part way: re-run that job from the run's page`;
}

/** What failed once the version was out: the jobs that offer it to Gentoo and on the website. */
function afterReleaseProblem({ overlay, website }: RunConclusions): string | undefined {
    const failed = Object.entries({ 'the Gentoo overlay job': overlay, 'the website job': website })
        .filter(([, conclusion]) => conclusion !== 'success')
        .map(([job, conclusion]) => `${job} ${outcome(conclusion)}`);
    return failed.length === 0
        ? undefined
        : `the version is released, but ${failed.join(' and ')}: re-run the failed jobs from the run's page`;
}

function outcome(conclusion: string): string {
    return conclusion === '' ? 'never ran' : `ended ${conclusion}`;
}

async function ownRun(user: string, since: number): Promise<string> {
    for (let attempt = 0; attempt < 30; attempt += 1) {
        const listed = capture('gh', [
            'run',
            'list',
            '--workflow',
            WORKFLOW,
            '--event',
            'workflow_dispatch',
            '--user',
            user,
            '--limit',
            '5',
            '--json',
            'databaseId,createdAt',
        ]);
        const found = startedRun(JSON.parse(listed) as readonly ListedRun[], since);
        if (found !== undefined) {
            return found;
        }
        await delay(2_000);
    }
    throw new Error(`the ${WORKFLOW} run did not start within a minute`);
}

function runConclusions(runId: string): RunConclusions {
    const job = (name: string): string => `([.jobs[] | select(.name == "${name}") | .conclusion][0] // "")`;
    const wanted = `{run: .conclusion, publish: ${job('publish')}, overlay: ${job('Gentoo overlay')}, website: ${job(WEBSITE_JOB)}}`;
    return JSON.parse(
        capture('gh', ['run', 'view', runId, '--json', 'conclusion,jobs', '--jq', wanted]),
    ) as RunConclusions;
}

if (import.meta.main) {
    await release(parseArguments(process.argv.slice(2)));
}
