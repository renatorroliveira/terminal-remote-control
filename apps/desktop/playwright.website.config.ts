import { defineConfig } from '@playwright/test';

/** `pnpm site:images`: the pictures of the app that the website shows (US-8.1), made from the test build. */
export default defineConfig({
    testDir: 'test/website',
    workers: 1,
    timeout: 120_000,
    reporter: [['list']],
});
