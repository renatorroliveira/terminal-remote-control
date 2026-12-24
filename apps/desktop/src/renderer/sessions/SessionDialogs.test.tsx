import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { type AppScreen, connectedHost, renderApp } from '../app/app-test-harness';
import { bashSession } from './workspace-test-doubles';

const DIALOGS = {
    rename: ['dialog', 'Rename build'],
    settings: ['dialog', 'Settings for build'],
    close: ['alertdialog', 'Close build?'],
} as const;
const KINDS = Object.keys(DIALOGS) as (keyof typeof DIALOGS)[];

/** A dialog about the background session `a`, opened from its row, while another session is in the list. */
async function dialogAbout(kind: keyof typeof DIALOGS) {
    await page.viewport(1400, 800);
    const sessions = [
        { ...bashSession('a'), customName: 'build' },
        { ...bashSession('c'), customName: 'logs', order: 1 },
    ];
    const app = renderApp(400, sessions);
    const screen = await app.rendered;
    await connectedHost(screen, app.client);
    const row = screen.getByRole('treeitem', { name: 'build, Running' });
    await expect.element(row).toBeVisible();
    (row.element() as HTMLElement).focus();
    app.shell.setSessionDialog({ kind, key: 'host-0/a' });
    const dialog = dialogIn(screen, kind);
    await expect.element(dialog).toBeVisible();
    return { ...app, screen, dialog };
}

function dialogIn(screen: AppScreen, kind: keyof typeof DIALOGS) {
    const [role, name] = DIALOGS[kind];
    return screen.getByRole(role, { name });
}

/** Whether the app takes the pointer and the keyboard: nothing covers it, and no part of it is inert. */
function appUsable(): boolean {
    const middle = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    const main = document.querySelector('main');
    return main?.contains(middle) === true && main.closest('[inert], [aria-hidden="true"]') === null;
}

function lastNotice(app: Awaited<ReturnType<typeof dialogAbout>>): string | undefined {
    return app.shell.notifications.store.getState().items[0]?.text;
}

describe('A dialog about a session that disappears (A11Y-05.8, A11Y-06.1)', () => {
    it.each(KINDS)('closes the %s dialog, gives the app back, and says why', async (kind) => {
        const app = await dialogAbout(kind);
        app.client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'a' } });
        await expect.poll(appUsable).toBe(true);
        await expect.element(app.screen.getByRole('treeitem', { name: 'devbox-1, Connected' })).toHaveFocus();
        await userEvent.keyboard('{ArrowDown}');
        await expect.element(app.screen.getByRole('treeitem', { name: 'logs, Running' })).toHaveFocus();
        const why = 'build on devbox-1 was closed, so its dialog closed too.';
        expect(app.spoken).toContain(why);
        expect(lastNotice(app)).toBe(why);
    });

    it('says that the session ended, when it exited and left the list', async () => {
        const app = await dialogAbout('rename');
        const session = { ...bashSession('a'), customName: 'build', state: 'exited', exit: { code: 0 } } as const;
        app.client.message('host-0', { type: 'sessionEvent', change: { kind: 'updated', session } });
        app.client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'a' } });
        await expect.poll(appUsable).toBe(true);
        expect(app.spoken).toContain('build on devbox-1 ended and left the list, so its dialog closed.');
    });

    it('says that the host disconnected, and does not come back with the session', async () => {
        const app = await dialogAbout('close');
        app.client.push('host-0', { status: 'closed' });
        await expect.poll(appUsable).toBe(true);
        await expect.element(app.screen.getByRole('combobox', { name: 'New host' })).toHaveFocus();
        expect(app.spoken).toContain('TRC disconnected from devbox-1, so the dialog about build closed.');
        await app.screen.getByRole('button', { name: 'Connect devbox-1' }).click();
        app.client.push('host-0', { status: 'connected', daemon: { version: '0.1.0', sha256: 'ab', proto: 1 } });
        await expect.element(app.screen.getByRole('treeitem', { name: 'build, Running' })).toBeVisible();
        await expect.element(app.dialog).not.toBeInTheDocument();
        expect(appUsable()).toBe(true);
    });

    it('gives focus to the terminal area when the sidebar is hidden', async () => {
        const app = await dialogAbout('rename');
        app.shell.toggleSidebar();
        app.client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'a' } });
        await expect.poll(appUsable).toBe(true);
        await expect.element(app.screen.getByRole('main')).toHaveFocus();
    });

    it('stays while another session disappears', async () => {
        const app = await dialogAbout('rename');
        app.client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'c' } });
        await expect.element(app.screen.getByRole('treeitem', { name: 'logs, Running' })).not.toBeInTheDocument();
        await expect.element(app.screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    });
});
