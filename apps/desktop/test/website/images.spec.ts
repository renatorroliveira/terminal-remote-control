import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { launchApp, skipFirstQuitNotice } from '../e2e/support/launch';
import {
    addHost,
    newSessionOn,
    removeInstall,
    rowTexts,
    scratchInstallRoot,
    testHostsMissing,
} from '../e2e/support/test-host';

const REPOSITORY = resolve(import.meta.dirname, '../../../..');
const HOSTS = join(REPOSITORY, 'tools/test-hosts/.run');
const IMAGES = join(REPOSITORY, 'website/assets/images');
/** The names the pictures show for two of the test hosts. */
const NAMES = { devbox: 'trc-ubuntu', 'build-1': 'trc-rocky' } as const;
const WINDOW = { width: 1280, height: 760 };
/** The prompt the pictures show, which names no user and no real folder. */
const PROMPT = String.raw`PS1='\[\e[32m\]\w\[\e[0m\] $ '; mkdir -p ~/shop && cd ~/shop && touch README.md Makefile; printf '\033c'`;

test('the app with sessions on two hosts, for the website’s home page', async () => {
    const missing = testHostsMissing();
    test.skip(missing !== undefined, missing);
    const root = scratchInstallRoot();
    const { app, window } = await launchDemo(root);
    try {
        await resize(app);
        for (const host of Object.keys(NAMES)) {
            await addHost(window, host);
            await window.getByRole('button', { name: `Connect ${host}` }).click();
            await window.getByRole('button', { name: `Disconnect ${host}` }).waitFor({ timeout: 25_000 });
        }
        await startSession(window, 'build-1', 'Nightly build', 'sleep 600');
        await startSession(window, 'devbox', 'Server log', 'sleep 600');
        const terminal = await startSession(window, 'devbox', 'Shop', 'ls -l');
        await window.keyboard.type('df -h / && uptime -p');
        await window.keyboard.press('Enter');
        await expect.poll(async () => (await rowTexts(terminal)).join('\n')).toContain('up ');
        await window.waitForTimeout(6_000);
        mkdirSync(IMAGES, { recursive: true });
        await window.screenshot({ path: join(IMAGES, 'screenshot.png') });
    } finally {
        await window.screenshot({ path: join(tmpdir(), 'trc-website-last.png') }).catch(() => undefined);
        await app.close();
        for (const alias of Object.values(NAMES)) {
            removeInstall(alias, root);
        }
    }
});

test('the picture that links to the website show, with the app’s name and window', async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(sharePage(), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(IMAGES, 'share.png') });
    await browser.close();
    const icon = await chromium.launch();
    const square = await icon.newPage({ viewport: { width: 180, height: 180 } });
    await square.setContent(
        `<style>body{margin:0;background:#000}</style><img src="${ICON()}" width="180" height="180">`,
    );
    await square.screenshot({ path: join(REPOSITORY, 'website/static/apple-touch-icon.png') });
    await icon.close();
});

/** The app's icon as an address a page can show. */
const ICON = (): string => dataAddress('apps/desktop/resources/icons/icon.svg', 'image/svg+xml');

function dataAddress(file: string, type: string): string {
    return `data:${type};base64,${readFileSync(join(REPOSITORY, file)).toString('base64')}`;
}

/** The preview: the icon, the name and what the app is, over its window. Previews are small, so the words are few and large. */
function sharePage(): string {
    const font = dataAddress('apps/desktop/src/renderer/ui/fonts/atkinson-hyperlegible-next.ttf', 'font/ttf');
    return `<!doctype html><style>
        @font-face { font-family: Atkinson; src: url(${font}); font-weight: 200 800 }
        body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #000; color: #d2d2d2; font-family: Atkinson }
        header { display: flex; gap: 28px; align-items: center; padding: 44px 56px 0 }
        h1 { margin: 0; font-size: 68px; line-height: 1.1 }
        p { margin: 10px 0 0; color: #00f33e; font-size: 36px; line-height: 1.2 }
        .window { margin: 36px 56px 0; width: 1088px; border: 2px solid #00ad2c; border-radius: 10px }
        </style><header><img src="${ICON()}" width="132" height="132"><div><h1>Terminal Remote Control</h1>
        <p>Accessible terminal sessions that keep running</p></div></header>
        <img class="window" src="${dataAddress('website/assets/images/screenshot.png', 'image/png')}">`;
}

/** Launches the app with an ssh config that gives the test hosts the pictures' names. */
async function launchDemo(root: string): Promise<{ readonly app: ElectronApplication; readonly window: Page }> {
    const scratch = mkdtempSync(join(tmpdir(), 'trc-website-'));
    const home = join(scratch, 'home');
    let config = readFileSync(join(HOSTS, 'ssh_config'), 'utf8');
    for (const [name, alias] of Object.entries(NAMES)) {
        config = config.replaceAll(new RegExp(String.raw`\b${alias}\b(?!-)`, 'g'), name);
    }
    // What every test host shares is under a pattern that the new names don't match.
    config = config.replace(/^Host trc-\*$/m, `Host trc-* ${Object.keys(NAMES).join(' ')}`);
    writeFileSync(join(scratch, 'ssh_config'), config, { mode: 0o600 });
    copyFileSync(join(HOSTS, 'known_hosts.smoke'), join(scratch, 'known_hosts'));
    skipFirstQuitNotice(home);
    const app = await launchApp([`--user-data-dir=${join(scratch, 'user-data')}`], {
        TRC_TEST_SSH_CONFIG: join(scratch, 'ssh_config'),
        TRC_TEST_KNOWN_HOSTS: join(scratch, 'known_hosts'),
        TRC_TEST_INSTALL_ROOT: root,
        TRC_HOME: home,
    });
    return { app, window: await app.firstWindow() };
}

function resize(app: ElectronApplication): Promise<void> {
    return app.evaluate(({ BrowserWindow }, size) => {
        BrowserWindow.getAllWindows()[0]?.setContentSize(size.width, size.height);
    }, WINDOW);
}

/** Starts a session on `host`, runs `command` in it and names it; returns its terminal. */
async function startSession(
    window: Page,
    host: string,
    name: string,
    command: string,
): Promise<ReturnType<Page['getByRole']>> {
    await newSessionOn(window, host);
    const terminal = window.getByRole('textbox', { name: new RegExp(`, ${host}$`) });
    await expect(terminal).toBeFocused({ timeout: 15_000 });
    await window.keyboard.type(PROMPT);
    await window.keyboard.press('Enter');
    await expect
        .poll(async () => (await rowTexts(terminal)).join('').trim(), { timeout: 15_000 })
        .toMatch(/^~\/shop \$$/);
    await window.keyboard.type(command);
    await window.keyboard.press('Enter');
    const row = window.getByRole('treeitem', { selected: true });
    await row.focus({ timeout: 5_000 });
    await row.press('F2');
    const field = window.getByRole('dialog').getByRole('textbox');
    await field.fill(name);
    await field.press('Enter');
    await expect(window.getByRole('dialog')).toHaveCount(0);
    await terminal.focus();
    return terminal;
}
