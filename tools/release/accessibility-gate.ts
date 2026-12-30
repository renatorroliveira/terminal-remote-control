/**
 * The release workflow's accessibility gate (D-85): nothing is published unless the accessibility workflow passed on
 * the commit the release starts from, which the release commit differs from by its version alone. It waits for a run
 * that has not ended. Run `node tools/release/accessibility-gate.ts` in GitHub Actions with `GITHUB_SHA`,
 * `GITHUB_REPOSITORY` and `GH_TOKEN`.
 */
import { setTimeout as delay } from 'node:timers/promises';
import { capture } from './repository.ts';

/** A run of the accessibility workflow, as GitHub's API lists it. */
export interface GateRun {
    readonly status: string;
    /** How it ended; null until then. */
    readonly conclusion: string | null;
    readonly event: string;
    readonly created_at: string;
    readonly html_url: string;
}

/** What the runs on a commit say: publish, wait for one, or why not to publish. */
export type GateAnswer =
    | { readonly kind: 'passed' | 'waiting'; readonly url: string }
    | { readonly kind: 'refused'; readonly reason: string };

const WORKFLOW = 'accessibility.yml';
const POLL_MS = 30_000;

/**
 * Judges the newest run on the commit itself. A pull request's run counts for nothing: it tests the merge, not the
 * commit it is listed under.
 */
export function judge(runs: readonly GateRun[], commit: string): GateAnswer {
    const [newest] = runs
        .filter((run) => run.event !== 'pull_request')
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    if (newest === undefined) {
        return {
            kind: 'refused',
            reason: `the accessibility suites never ran on ${commit}: run \`gh workflow run ${WORKFLOW} --ref main\`, then re-run this job`,
        };
    }
    if (newest.status !== 'completed') {
        return { kind: 'waiting', url: newest.html_url };
    }
    return newest.conclusion === 'success'
        ? { kind: 'passed', url: newest.html_url }
        : {
              kind: 'refused',
              reason: `the accessibility suites ended ${newest.conclusion} on ${commit}: ${newest.html_url}. Once they pass, re-run this job`,
          };
}

/** Settles once the accessibility suites passed on `commit`; fails when they did not, or never ran. */
export async function requireAccessibility(
    commit: string,
    seams: {
        readonly runs: () => readonly GateRun[];
        readonly wait: () => Promise<void>;
        readonly say: (text: string) => void;
    },
): Promise<void> {
    for (;;) {
        const answer = judge(seams.runs(), commit);
        if (answer.kind === 'refused') {
            throw new Error(answer.reason);
        }
        seams.say(`${answer.kind}: ${answer.url}`);
        if (answer.kind === 'passed') {
            return;
        }
        await seams.wait();
    }
}

function listRuns(repository: string, commit: string): readonly GateRun[] {
    const path = `repos/${repository}/actions/workflows/${WORKFLOW}/runs?head_sha=${commit}&per_page=100`;
    return (JSON.parse(capture('gh', ['api', path])) as { readonly workflow_runs: readonly GateRun[] }).workflow_runs;
}

if (import.meta.main) {
    const commit = process.env['GITHUB_SHA'];
    const repository = process.env['GITHUB_REPOSITORY'];
    if (commit === undefined || repository === undefined) {
        throw new Error('GITHUB_SHA and GITHUB_REPOSITORY must be set');
    }
    await requireAccessibility(commit, {
        runs: () => listRuns(repository, commit),
        wait: () => delay(POLL_MS),
        say: (text) => process.stdout.write(`${text}\n`),
    });
}
