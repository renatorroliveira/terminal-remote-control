import type { ElectronApplication, Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchApp } from '../e2e/support/launch';
import { ON_GNOME, setGnome } from './support/gnome';

const INTERFACE = 'org.gnome.desktop.interface';
const ACCESSIBILITY = 'org.gnome.desktop.a11y.interface';

/** A setting of GNOME's, and the attribute of the page that follows it. */
interface Followed {
    readonly title: string;
    readonly shows: string;
    readonly key: readonly [schema: string, name: string];
    /** The setting's value, and what the page then shows. */
    readonly on: readonly [string, string];
    readonly off: readonly [string, string];
}

const FOLLOWED: readonly Followed[] = [
    {
        title: 'the dark style',
        shows: 'colorScheme',
        key: [INTERFACE, 'color-scheme'],
        on: ['prefer-dark', 'dark'],
        off: ['default', 'light'],
    },
    {
        title: 'High Contrast',
        shows: 'highContrast',
        key: [ACCESSIBILITY, 'high-contrast'],
        on: ['true', 'true'],
        off: ['false', 'false'],
    },
    {
        title: 'animations turned off',
        shows: 'reducedMotion',
        key: [INTERFACE, 'enable-animations'],
        on: ['false', 'true'],
        off: ['true', 'false'],
    },
    {
        title: 'Reduced Motion',
        shows: 'reducedMotion',
        key: [ACCESSIBILITY, 'reduced-motion'],
        on: ['reduce', 'true'],
        off: ['no-preference', 'false'],
    },
];

describe.skipIf(!ON_GNOME)('GNOME’s display settings (A11Y-07.3, A11Y-08.3, P-131)', () => {
    let app: ElectronApplication;
    let window: Page;

    const shownAs = (name: string): Promise<string | undefined> =>
        window.evaluate((key) => document.documentElement.dataset[key], name);

    beforeAll(async () => {
        app = await launchApp([], { TRC_TEST_BACKGROUND: '0' });
        window = await app.firstWindow();
    }, 60_000);

    afterAll(() => app?.close());

    it.each(FOLLOWED)('follows $title while the app runs', async ({ shows, key, on, off }) => {
        for (const [value, shown] of [off, on, off]) {
            await setGnome(...key, value);
            await expect.poll(() => shownAs(shows), { timeout: 5_000 }).toBe(shown);
        }
    });

    it('scales the app with Large Text while it runs (A11Y-07.4)', async () => {
        const scale = (): Promise<number> => window.evaluate(() => devicePixelRatio);
        await setGnome(INTERFACE, 'text-scaling-factor', '1.5');
        await expect.poll(scale, { timeout: 5_000 }).toBe(1.5);
        await setGnome(INTERFACE, 'text-scaling-factor', '1.0');
        await expect.poll(scale, { timeout: 5_000 }).toBe(1);
    });
});
