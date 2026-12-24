import type { SessionInfo } from '@trc/protocol';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { bashSession } from '../sessions/workspace-test-doubles';
import { connectedHost, renderApp } from './app-test-harness';

const APP = 'Terminal Remote Control';

/** The app on Linux, which draws the title strip, with two sessions; `updated` is a daemon's change to `a`. */
async function twoSessions() {
    await page.viewport(1400, 800);
    const app = renderApp(400, [bashSession('a'), { ...bashSession('c'), customName: 'logs', order: 1 }], {
        frame: { openMenu: () => undefined },
    });
    const screen = await app.rendered;
    await connectedHost(screen, app.client);
    await expect.element(screen.getByRole('treeitem', { name: 'logs, Running' })).toBeVisible();
    const updated = (change: Partial<SessionInfo>): void =>
        app.client.message('host-0', {
            type: 'sessionEvent',
            change: { kind: 'updated', session: { ...bashSession('a'), ...change } },
        });
    const strip = () => screen.getByRole('banner').element().querySelector('[aria-hidden="true"]:not(svg)');
    return { ...app, updated, titles: () => [document.title, strip()?.textContent] };
}

function both(title: string): readonly string[] {
    return [title, title];
}

describe('The window title (A11Y-01.5, WCAG 2.4.2)', () => {
    it('names the open session, its host and the app, in the window and in the Linux title strip', async () => {
        const { workspace, titles } = await twoSessions();
        await expect.poll(titles).toEqual(both(APP));
        workspace.open('host-0/a');
        await expect.poll(titles).toEqual(both(`bash — devbox-1 — ${APP}`));
        workspace.open('host-0/c');
        await expect.poll(titles).toEqual(both(`logs — devbox-1 — ${APP}`));
    });

    it('follows the open session’s program title and its rename, but not another session’s', async () => {
        const { workspace, updated, titles } = await twoSessions();
        workspace.open('host-0/a');
        updated({ title: 'vim notes.md' });
        await expect.poll(titles).toEqual(both(`vim notes.md — devbox-1 — ${APP}`));
        updated({ title: 'vim notes.md', customName: 'notes' });
        await expect.poll(titles).toEqual(both(`notes — devbox-1 — ${APP}`));
        workspace.open('host-0/c');
        updated({ customName: 'other' });
        await expect.poll(titles).toEqual(both(`logs — devbox-1 — ${APP}`));
    });

    it('is the app’s name again once the open session closes or its host disconnects', async () => {
        const { client, workspace, titles } = await twoSessions();
        workspace.open('host-0/a');
        await expect.poll(titles).toEqual(both(`bash — devbox-1 — ${APP}`));
        client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'a' } });
        await expect.poll(titles).toEqual(both(APP));
        workspace.open('host-0/c');
        await expect.poll(titles).toEqual(both(`logs — devbox-1 — ${APP}`));
        client.push('host-0', { status: 'closed' });
        await expect.poll(titles).toEqual(both(APP));
    });
});
