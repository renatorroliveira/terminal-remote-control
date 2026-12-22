import { expect, test } from '@playwright/test';
import { axeViolations } from './support/axe';
import { launchApp } from './support/launch';

test('the window opens on the app scheme with an accessible main region', async () => {
    const app = await launchApp();
    const window = await app.firstWindow();

    await expect(window).toHaveTitle('Terminal Remote Control');
    expect(window.url()).toBe('app://trc/index.html');
    await expect(window.getByRole('main', { name: 'Terminal Remote Control' })).toBeVisible();
    expect(await axeViolations(window)).toEqual([]);

    await app.close();
});

test('hides the empty content view on Windows and Linux, where screen readers’ hit tests stopped (A11Y-06.5)', async () => {
    test.skip(process.platform === 'darwin', 'the view is hidden on Windows and Linux only');
    const app = await launchApp();
    await app.firstWindow();
    const visible = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]?.contentView.getVisible(),
    );
    expect(visible).toBe(false);
    await app.close();
});

test('the page itself never scrolls, so it shows no scrollbar beside the app’s own', async () => {
    const app = await launchApp();
    const window = await app.firstWindow();
    await window.getByRole('main', { name: 'Terminal Remote Control' }).waitFor();
    const beyond = await window.evaluate(() => {
        const page = document.documentElement;
        return [page.scrollHeight - page.clientHeight, page.scrollWidth - page.clientWidth];
    });
    expect(beyond).toEqual([0, 0]);
    await app.close();
});

test('starts the connection host as a utility process (US-1.5)', async () => {
    const app = await launchApp();
    await app.firstWindow();
    await expect.poll(() => app.evaluate(processNames)).toContain('Terminal Remote Control connection host');
    await app.close();
});

/** The share of the display's frames an unseen window must still draw, allowing for a few dropped under load. */
const MOST_FRAMES = 0.8;
/** Frames in 500 ms no drawing window falls below, whatever the display reports. */
const MIN_FRAMES = 10;

test('opens unseen and click-through in the background, and still draws, every frame but on Linux (D-27)', async () => {
    const app = await launchApp([], { TRC_TEST_BACKGROUND: '1' });
    const window = await app.firstWindow();
    await window.waitForLoadState();
    // The window shows once it first paints, which may come after the page loads (D-27).
    const shown = { opacity: 0, focused: false, visible: true };
    await expect.poll(() => app.evaluate(backgroundState)).toEqual(shown);
    expect(await window.evaluate(() => document.visibilityState)).toBe('visible');
    // On X11 Chromium soon draws a transparent window only once a second, so Linux test runs open theirs as a user's are.
    if (process.platform !== 'linux') {
        const refreshRate = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency);
        expect(refreshRate).toBeGreaterThan(0);
        const floor = Math.max(MIN_FRAMES, refreshRate * 0.5 * MOST_FRAMES);
        expect(await window.evaluate(framesIn500Ms)).toBeGreaterThanOrEqual(floor);
    }
    await app.close();
});

function backgroundState({ BrowserWindow }: typeof import('electron')): Record<string, unknown> {
    const window = BrowserWindow.getAllWindows()[0];
    return { opacity: window?.getOpacity(), focused: window?.isFocused(), visible: window?.isVisible() };
}

function framesIn500Ms(): Promise<number> {
    return new Promise((done) => {
        let frames = 0;
        const started = performance.now();
        const tick = (): void => {
            frames += 1;
            if (performance.now() - started < 500) {
                requestAnimationFrame(tick);
            } else {
                done(frames);
            }
        };
        requestAnimationFrame(tick);
    });
}

function processNames({ app }: typeof import('electron')): (string | undefined)[] {
    return app.getAppMetrics().map((metric) => metric.name);
}
