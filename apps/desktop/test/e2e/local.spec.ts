import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { forceKill, shortcutKeys } from '../test-platform';
import {
    alive,
    launchLocal,
    localCommand,
    localMissing,
    localShell,
    removeLocalDaemon,
    type ScratchLocal,
    scratchLocal,
    startLocal,
} from './support/local-host';
import { newSessionOn, recordSpeech, rowTexts, spokenTexts } from './support/test-host';

test.describe('This computer (US-4.1, US-4.2, US-6.2)', () => {
    const missingLocal = localMissing();
    test.skip(missingLocal !== undefined, missingLocal);
    const scratch = { trcHome: '' };
    test.afterEach(async () => {
        await removeLocalDaemon(scratch.trcHome);
    });

    test('installs its daemon at launch, lists it first, and runs a local shell without SSH', async () => {
        const local = scratchLocal();
        scratch.trcHome = local.trcHome;
        const app = await startLocal(local);
        const window = await app.firstWindow();
        const hosts = window.getByRole('list', { name: 'Known hosts' });
        await expect(hosts.getByRole('listitem').first()).toContainText('This computer', { timeout: 20_000 });
        await window.getByRole('button', { name: 'Disconnect This computer' }).waitFor({ timeout: 60_000 });
        await newSessionOn(window, 'This computer');
        const terminal = window.getByRole('textbox', { name: /, This computer$/ });
        await terminal.waitFor({ timeout: 30_000 });
        await terminal.focus();
        await window.keyboard.type(localCommand({ sh: 'echo "local-$((6*7))"', powershell: '"local-$(6*7)"' }));
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('local-42');
        await app.close();
    });

    test('says that a new session’s folder is not there, once, and starts in the home folder (US-1.7.2)', async () => {
        const local = scratchLocal();
        scratch.trcHome = local.trcHome;
        const { app, window } = await launchLocal(local);
        await recordSpeech(window);
        const folder = join(local.trcHome, 'no-such-folder');
        await window.keyboard.press(shortcutKeys('session.newWithOptions'));
        const dialog = window.getByRole('dialog', { name: 'New session' });
        await dialog.getByRole('textbox', { name: 'Working folder (optional)' }).fill(folder);
        await dialog.getByRole('button', { name: 'Create' }).click();
        await window.getByRole('textbox', { name: /, This computer$/ }).waitFor({ timeout: 30_000 });
        const said = async (): Promise<readonly string[]> =>
            (await spokenTexts(window)).filter((text) => text.includes(folder));
        await expect.poll(said, { timeout: 15_000 }).toHaveLength(1);
        expect((await said())[0]).toContain('so it started in your home folder');
        await app.close();
    });

    test('runs PowerShell with PSReadLine: history, completion and its redraws (US-6.2.6)', async () => {
        test.skip(process.platform !== 'win32', 'PowerShell is This computer’s default shell on Windows');
        const local = scratchLocal();
        scratch.trcHome = local.trcHome;
        const { app, window } = await launchLocal(local);
        await newSessionOn(window, 'This computer');
        const terminal = window.getByRole('textbox', { name: /, This computer$/ });
        await terminal.waitFor({ timeout: 30_000 });
        await terminal.focus();
        const screen = async (): Promise<readonly string[]> => rowTexts(terminal);
        await expect.poll(async () => (await screen()).join('\n'), { timeout: 30_000 }).toMatch(/^PS .*> *$/m);
        await window.keyboard.type('Write-Output ("psrl-" + "one")');
        await window.keyboard.press('Enter');
        const outputs = async (): Promise<number> => (await screen()).filter((row) => row === 'psrl-one').length;
        await expect.poll(outputs, { timeout: 15_000 }).toBe(1);
        await window.keyboard.press('ArrowUp');
        await window.keyboard.press('Enter');
        await expect.poll(outputs, { timeout: 15_000 }).toBe(2);
        await window.keyboard.type('Get-ChildIt');
        await window.keyboard.press('Tab');
        const completed = async (): Promise<boolean> => completedRow(await screen());
        await expect.poll(completed, { timeout: 15_000 }).toBe(true);
        await app.close();
    });

    test('a quit, a crash, a force-kill and a killed daemon end no local session (US-4.3.1, US-4.3.2, US-6.2.3)', async () => {
        test.setTimeout(240_000);
        const local = scratchLocal();
        scratch.trcHome = local.trcHome;
        await quitCrashAndKill(local);
    });
});

/** Whether PSReadLine completed `Get-ChildIt` on the prompt's row. */
function completedRow(rows: readonly string[]): boolean {
    return rows.some((row) => row.endsWith('> Get-ChildItem'));
}

/** How many of This computer's sessions the app cached in `sessions.json` for the next launch (US-2.3.2). */
function cachedLocalSessions(trcHome: string): number {
    const file = join(trcHome, 'sessions.json');
    if (!existsSync(file)) {
        return 0;
    }
    const cache = JSON.parse(readFileSync(file, 'utf8')) as { readonly hosts?: Record<string, readonly unknown[]> };
    return cache.hosts?.['local']?.length ?? 0;
}

/**
 * Quits, crashes and force-kills the app with a local session open (on Windows ending its whole process tree, as
 * Task Manager's End process tree does), then kills the local core, checking after each
 * that the session's shell runs, and that the last launch shows it (US-4.3.1, US-4.3.2).
 */
async function quitCrashAndKill(local: ScratchLocal): Promise<void> {
    const first = await launchLocal(local);
    const pid = await localShell(first.window);
    await expect.poll(() => cachedLocalSessions(local.trcHome), { timeout: 15_000 }).toBe(1);
    await first.app.close();
    expect(alive(pid)).toBe(true);
    const crashing = await launchLocal(local);
    const crashed = crashing.app.waitForEvent('close');
    await crashing.app.evaluate(() => process.crash()).catch(() => undefined);
    await crashed;
    expect(alive(pid)).toBe(true);
    const killed = await launchLocal(local);
    const gone = killed.app.waitForEvent('close');
    forceKill(killed.app.process().pid ?? 0);
    await gone;
    expect(alive(pid)).toBe(true);
    const last = await launchLocal(local);
    const core = Number(readFileSync(join(local.trcHome, 'run/core.lock'), 'utf8').split('\n')[0]);
    process.kill(core, 'SIGKILL');
    await last.window.getByRole('button', { name: 'Disconnect This computer' }).waitFor({ timeout: 90_000 });
    await expect
        .poll(() => Number(readFileSync(join(local.trcHome, 'run/core.lock'), 'utf8').split('\n')[0]), {
            timeout: 30_000,
        })
        .not.toBe(core);
    expect(alive(pid)).toBe(true);
    await last.window
        .getByRole('treeitem', { name: /, Running$/ })
        .first()
        .click();
    const terminal = last.window.getByRole('textbox', { name: /, This computer$/ });
    await expect.poll(async () => (await rowTexts(terminal)).join('\n'), { timeout: 30_000 }).toContain(`pid=${pid}`);
    await last.app.close();
}
