import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { type GateRun, judge, requireAccessibility } from './accessibility-gate.ts';
import { ROOT } from './repository.ts';

function run(over: Partial<GateRun> = {}): GateRun {
    return {
        status: 'completed',
        conclusion: 'success',
        event: 'push',
        created_at: '2026-12-30T18:26:11Z',
        html_url: 'https://github.test/runs/1',
        ...over,
    };
}

describe('the release’s accessibility gate (D-85)', () => {
    it('passes a commit whose accessibility run passed, and waits for one that has not ended', () => {
        expect(judge([run()], 'abc')).toEqual({ kind: 'passed', url: 'https://github.test/runs/1' });
        for (const status of ['queued', 'in_progress', 'waiting']) {
            expect(judge([run({ status, conclusion: null })], 'abc').kind).toBe('waiting');
        }
    });

    it.each(['failure', 'cancelled', 'timed_out', 'skipped'])(
        'refuses a run that ended %s, and names it',
        (conclusion) => {
            const answer = judge([run({ conclusion })], 'abc');
            expect(answer).toMatchObject({ kind: 'refused' });
            expect('reason' in answer && answer.reason).toContain(
                `ended ${conclusion} on abc: https://github.test/runs/1`,
            );
        },
    );

    it('goes by the newest run on the commit itself, in whatever order they come', () => {
        const old = run({ conclusion: 'failure', created_at: '2026-12-30T10:00:00Z' });
        const later = run({ event: 'workflow_dispatch' });
        expect(judge([old, later], 'abc').kind).toBe('passed');
        expect(judge([later, old], 'abc').kind).toBe('passed');
        const newer = run({ conclusion: 'failure', created_at: '2026-12-31T10:00:00Z' });
        expect(judge([later, newer], 'abc').kind).toBe('refused');
    });

    it('refuses a commit the suites never ran on, whatever a pull request’s run says', () => {
        const never = /never ran on abc: run `gh workflow run accessibility\.yml --ref main`/;
        expect(judge([], 'abc')).toMatchObject({ reason: expect.stringMatching(never) });
        expect(judge([run({ event: 'pull_request' })], 'abc')).toMatchObject({ reason: expect.stringMatching(never) });
    });

    it('asks again until the run ends, then settles or fails', async () => {
        const wait = vi.fn(() => Promise.resolve());
        const say = vi.fn();
        const waiting = run({ status: 'in_progress', conclusion: null });
        const passes = [[waiting], [waiting], [run()]];
        await requireAccessibility('abc', { runs: () => passes.shift() ?? [], wait, say });
        expect(wait).toHaveBeenCalledTimes(2);
        expect(say).toHaveBeenLastCalledWith('passed: https://github.test/runs/1');
        const fails = [[waiting], [run({ conclusion: 'failure' })]];
        await expect(requireAccessibility('abc', { runs: () => fails.shift() ?? [], wait, say })).rejects.toThrow(
            /ended failure/,
        );
    });

    it('stands before the publish job of the release workflow', () => {
        const workflow = readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8');
        const needs = /\n {4}publish:\n {8}name: publish\n {8}needs: \[([^\]]+)\]/.exec(workflow)?.[1]?.split(', ');
        expect(needs).toContain('accessibility');
        expect(workflow).toMatch(/\n {4}accessibility:\n[\s\S]*?run: node tools\/release\/accessibility-gate\.ts\n/);
    });
});
