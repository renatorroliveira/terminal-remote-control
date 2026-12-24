import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { CONNECTED, connectedHost, renderApp } from '../app/app-test-harness';
import { bashSession } from './workspace-test-doubles';

/** devbox-1, connected with one running session, `build`. */
async function connected() {
    await page.viewport(1400, 800);
    const app = renderApp(400, [{ ...bashSession('a'), customName: 'build' }]);
    const screen = await app.rendered;
    await connectedHost(screen, app.client);
    await expect.element(screen.getByRole('treeitem', { name: 'build, Running' })).toBeVisible();
    return { ...app, screen };
}

describe('Remove daemon on a host that is not connected (US-3.3.3)', () => {
    it('says that it cannot tell what runs there and that all of it stops, after the user disconnected', async () => {
        const { client, shell, screen } = await connected();
        client.push('host-0', { status: 'closed' });
        shell.setHostDialog({ kind: 'remove-daemon', hostId: 'host-0' });
        const confirm = screen.getByRole('alertdialog', { name: 'Remove the daemon from devbox-1?' });
        await expect
            .element(confirm)
            .toHaveAccessibleDescription(
                /^TRC isn’t connected to devbox-1, so it can’t tell which sessions run there\. Removing the daemon stops all of them\./,
            );
        expect(confirm.element().textContent).not.toContain('No session runs there');
    });

    it('lists what ran when it was last connected, as that, while the host reconnects', async () => {
        const { client, shell, screen } = await connected();
        client.push('host-0', { status: 'reconnecting', attempt: 1, nextAttemptAt: 0, failure: undefined });
        shell.setHostDialog({ kind: 'remove-daemon', hostId: 'host-0' });
        const confirm = screen.getByRole('alertdialog', { name: 'Remove the daemon from devbox-1?' });
        await expect.element(confirm).toHaveAccessibleDescription(/Removing the daemon stops all of them\./);
        await expect.element(confirm.getByText('This one ran when TRC was last connected:')).toBeVisible();
        await expect.element(confirm.getByRole('listitem')).toHaveTextContent('build');
        expect(confirm.element().textContent).not.toContain('This session stops:');
    });

    it('says that it has no list yet when a connected host has not sent one', async () => {
        const { client, workspace, shell, screen } = await connected();
        await workspace.addHost('devbox-2');
        client.refused.set('listSessions', 'disconnected');
        client.push('host-1', CONNECTED);
        shell.setHostDialog({ kind: 'remove-daemon', hostId: 'host-1' });
        const confirm = screen.getByRole('alertdialog', { name: 'Remove the daemon from devbox-2?' });
        await expect
            .element(confirm)
            .toHaveAccessibleDescription(
                /^TRC doesn’t have the list of sessions on devbox-2 yet. Removing the daemon stops all/,
            );
    });

    it('still says that no session runs there when the host is connected and lists none', async () => {
        const { client, shell, screen } = await connected();
        client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'a' } });
        shell.setHostDialog({ kind: 'remove-daemon', hostId: 'host-0' });
        const confirm = screen.getByRole('alertdialog', { name: 'Remove the daemon from devbox-1?' });
        await expect.element(confirm).toHaveAccessibleDescription(/^No session runs there\. It deletes/);
    });
});

describe('Forget on a host that is not connected (US-3.3.4)', () => {
    it('claims neither a connection to close nor sessions it cannot see', async () => {
        const { client, shell, screen } = await connected();
        client.push('host-0', { status: 'closed' });
        shell.setHostDialog({ kind: 'forget', hostId: 'host-0' });
        const confirm = screen.getByRole('alertdialog', { name: 'Forget devbox-1?' });
        await expect
            .element(confirm)
            .toHaveAccessibleDescription(
                /isn’t connected to devbox-1, so it can’t tell which sessions run there\. If you leave them, any sessions keep running/,
            );
        expect(confirm.element().textContent).not.toContain('closes its connection');
    });
});

describe('Quit and Stop All Sessions with a host that is not connected (US-2.1.4)', () => {
    it('names the host whose sessions it cannot stop, instead of quitting as if none were left', async () => {
        const { client, shell, screen, quits } = await connected();
        client.push('host-0', { status: 'closed' });
        shell.run('app.quitAndStopAll');
        const confirm = screen.getByRole('alertdialog', { name: 'Stop all sessions and quit?' });
        await expect
            .element(confirm)
            .toHaveAccessibleDescription(
                /TRC isn’t connected to devbox-1, so it can’t stop sessions there: any that run keep running\./,
            );
        expect(quits).toEqual([]);
    });

    it('quits at once when every host is connected and none has a running session', async () => {
        const { client, shell, quits } = await connected();
        client.message('host-0', { type: 'sessionEvent', change: { kind: 'closed', sessionId: 'a' } });
        shell.run('app.quitAndStopAll');
        expect(quits).toEqual(['quit']);
    });

    it('leaves out a host whose daemon was removed, where nothing can run', async () => {
        const { shell, quits, client } = await connected();
        await shell.removeDaemon('host-0');
        expect(client.calls).toContain('remove-daemon host-0');
        shell.run('app.quitAndStopAll');
        expect(quits).toEqual(['quit']);
    });

    it('shows no first-quit notice about sessions it does not know of (US-2.1.5)', async () => {
        const { client, shell, quits } = await connected();
        client.push('host-0', { status: 'closed' });
        shell.quit.quitRequested();
        expect(quits).toEqual(['quit']);
    });
});
