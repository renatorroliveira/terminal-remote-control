import { createIntl } from 'react-intl';
import { describe, expect, it } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { type ActionFailure, EMPTY_WORKSPACE, type Workspace } from '../sessions/workspace-model';
import { reportActionFailures } from './failure-reporter';

const intl = createIntl({ locale: 'en', defaultLocale: 'en', messages: {} });

/** Reports `failure` and returns the text announced and listed for it. */
function reported(failure: Omit<ActionFailure, 'id'>): { announced: string[]; listed: string[] } {
    const store = createStore<Workspace>(() => EMPTY_WORKSPACE);
    const announced: string[] = [];
    const listed: string[] = [];
    reportActionFailures({
        store,
        intl,
        announcer: { announce: (text) => announced.push(text) },
        notifications: { add: ({ text }) => listed.push(text) },
        playCue: () => {},
    });
    store.setState({ actionFailure: { id: 1, ...failure } });
    return { announced, listed };
}

describe('reportActionFailures (WCAG 3.3.1)', () => {
    it('says what failed and why, announced and listed alike', () => {
        const { announced, listed } = reported({ action: 'restart', hostId: 'web', code: 'unknownSession' });
        expect(announced).toEqual(['Couldn’t restart the session on web. The session no longer exists.']);
        expect(listed).toEqual(announced);
    });

    it('says why a session from before 0.8.1 cannot restart, and what to do instead (SEC-06)', () => {
        const { announced } = reported({ action: 'restart', hostId: 'local', code: 'unsupported' });
        expect(announced[0]).toContain('started before TRC 0.8.1');
        expect(announced[0]).toContain('If it still runs, stop it first; otherwise duplicate it.');
        const stop = reported({ action: 'stop', hostId: 'local', code: 'unsupported' });
        expect(stop.announced).toEqual(['Couldn’t stop the session on local. The host’s daemon doesn’t support it.']);
    });
});
