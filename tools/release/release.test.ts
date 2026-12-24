import { describe, expect, it } from 'vitest';
import { runProblem, startedRun } from './release.ts';

describe('the release trigger (P-21, D-42)', () => {
    it('follows the caller’s newest run created within the clock-skew window or later, and none before it', () => {
        const since = Date.parse('2026-11-13T10:00:00Z');
        const runs = [
            { databaseId: 3, createdAt: '2026-11-13T10:00:04Z' },
            { databaseId: 2, createdAt: '2026-11-13T10:00:02Z' },
            { databaseId: 1, createdAt: '2026-11-13T09:00:00Z' },
        ];
        expect(startedRun(runs, since)).toBe('3');
        expect(startedRun(runs.slice(2), since)).toBeUndefined();
        expect(startedRun([], since)).toBeUndefined();
    });

    const real = { bump: 'minor', dryRun: false } as const;
    const dry = { bump: 'minor', dryRun: true } as const;

    it('passes a run that released and updated the overlay and the website, and a dry run that did neither', () => {
        expect(
            runProblem(real, { run: 'success', publish: 'success', overlay: 'success', website: 'success' }),
        ).toBeUndefined();
        expect(
            runProblem(dry, { run: 'success', publish: 'skipped', overlay: 'skipped', website: 'skipped' }),
        ).toBeUndefined();
    });

    it('says that nothing was released when the publish job never ran', () => {
        const nothing = /nothing was released/;
        expect(
            runProblem(real, { run: 'failure', publish: 'skipped', overlay: 'skipped', website: 'skipped' }),
        ).toMatch(nothing);
        expect(runProblem(real, { run: 'cancelled', publish: '', overlay: '', website: '' })).toMatch(nothing);
        expect(
            runProblem(real, { run: 'success', publish: 'skipped', overlay: 'skipped', website: 'skipped' }),
        ).toMatch(nothing);
        expect(runProblem(dry, { run: 'failure', publish: 'skipped', overlay: 'skipped', website: 'skipped' })).toMatch(
            /ended failure/,
        );
    });

    it('asks for the failed job alone once a version may be out, as a new run would release another (P-149)', () => {
        expect(
            runProblem(real, { run: 'failure', publish: 'failure', overlay: 'skipped', website: 'skipped' }),
        ).toMatch(/publish job ended failure.*re-run that job/);
        expect(
            runProblem(real, { run: 'failure', publish: 'success', overlay: 'failure', website: 'success' }),
        ).toMatch(/released, but the Gentoo overlay job ended failure: re-run the failed jobs/);
        expect(
            runProblem(real, { run: 'failure', publish: 'success', overlay: 'success', website: 'failure' }),
        ).toMatch(/released, but the website job ended failure/);
        expect(runProblem(real, { run: 'cancelled', publish: 'success', overlay: '', website: '' })).toMatch(
            /Gentoo overlay job never ran/,
        );
    });
});
