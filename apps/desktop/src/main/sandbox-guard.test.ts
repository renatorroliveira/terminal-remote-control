import { describe, expect, it } from 'vitest';
import { lacksSandbox, QUIT_URL, RELEASES_URL, refusalPage } from './sandbox-guard';

const withSwitches = (...names: readonly string[]) => ({ hasSwitch: (name: string) => names.includes(name) });

describe('lacksSandbox (P-124)', () => {
    it('refuses a packaged Linux app its launcher started without the sandbox', () => {
        const packaged = { platform: 'linux', packaged: true } as const;
        expect(lacksSandbox(withSwitches('no-sandbox'), packaged)).toBe(true);
        expect(lacksSandbox(withSwitches(), packaged)).toBe(false);
    });

    it('leaves development builds, which Playwright starts without it, and other systems alone', () => {
        const unsandboxed = withSwitches('no-sandbox');
        expect(lacksSandbox(unsandboxed, { platform: 'linux', packaged: false })).toBe(false);
        expect(lacksSandbox(unsandboxed, { platform: 'win32', packaged: true })).toBe(false);
    });
});

describe('refusalPage (P-124)', () => {
    const html = decodeURIComponent(refusalPage().replace('data:text/html;charset=utf-8,', ''));

    it('says why in the page itself, and describes the button that has the focus with it', () => {
        expect(html).toContain('<html lang="en">');
        expect(html).toMatch(/<h1>Terminal Remote Control cannot run safely here<\/h1>/);
        expect(html).toMatch(/<p id="why">This system does not let/);
        expect(html).toContain('<button autofocus aria-describedby="why">Quit</button>');
    });

    it('loads nothing, runs no script and leads only to the packages and out', () => {
        expect(html).toContain("default-src 'none'");
        expect(html).not.toMatch(/<script|<img|<iframe|src=/);
        const targets = [...html.matchAll(/(?:href|action)="([^"]+)"/g)].map(([, url]) => url);
        expect(targets).toEqual([RELEASES_URL, QUIT_URL]);
    });
});
