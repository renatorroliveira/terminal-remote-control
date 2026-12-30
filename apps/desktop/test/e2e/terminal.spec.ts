import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { killMatching, linkClickModifier, shortcutKeys } from '../test-platform';
import {
    E2E_HOST,
    launchWithTestHosts,
    newSessionOn,
    openTerminal,
    recordSpeech,
    removeInstall,
    rowTexts,
    scratchInstallRoot,
    spokenTexts,
    testHostsMissing,
} from './support/test-host';

const missing = testHostsMissing();

async function screenText(terminal: Locator): Promise<string> {
    return (await rowTexts(terminal)).join('\n');
}

interface Point {
    readonly x: number;
    readonly y: number;
    readonly width: number;
}

async function wordCenter(window: Page, row: string, word: string): Promise<Point> {
    const point = await window.evaluate(
        ([text, target]) => {
            const node = [...document.querySelectorAll('[data-row]')].find(
                (element) => element.textContent === text,
            )?.firstChild;
            const start = node?.textContent?.indexOf(target) ?? -1;
            if (!(node instanceof Text) || start < 0) {
                return undefined;
            }
            const range = document.createRange();
            range.setStart(node, start);
            range.setEnd(node, start + target.length);
            const box = range.getBoundingClientRect();
            return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width };
        },
        [row, word] as const,
    );
    if (point === undefined) {
        throw new Error(`no "${word}" in "${row}"`);
    }
    return point;
}

function recordCanvasFonts(): void {
    const property = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font');
    const fonts: string[] = [];
    (window as unknown as { canvasFonts: string[] }).canvasFonts = fonts;
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', {
        configurable: true,
        get(this: CanvasRenderingContext2D) {
            return property?.get?.call(this);
        },
        set(this: CanvasRenderingContext2D, value: string) {
            const before = String(property?.get?.call(this));
            property?.set?.call(this, value);
            const after = String(property?.get?.call(this));
            fonts.push(after === before && value.trim() !== before ? `rejected:${value}` : after);
        },
    });
}

async function spokenWith(window: Page, part: string): Promise<readonly string[]> {
    return (await spokenTexts(window)).filter((text) => text.includes(part));
}

function domSelection(window: Page): Promise<string> {
    return window.evaluate(() => getSelection()?.toString() ?? '');
}

/** Skips the block without test hosts, and gives each of its tests a scratch install that it removes afterwards. */
function liveHost(): { root: string } {
    const install = { root: '' };
    test.skip(missing !== undefined, missing);
    test.beforeEach(() => {
        install.root = scratchInstallRoot();
    });
    test.afterEach(() => {
        removeInstall(E2E_HOST, install.root);
    });
    return install;
}

test.describe('a live terminal on a Linux host (M1)', () => {
    const install = liveHost();

    test('types a command and reads its output as real text (US-1.11, A11Y-04.1, D-22)', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await window.keyboard.type('echo hi');
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('hi');
        await expect(terminal).toBeFocused();
        await expect(window.locator('.xterm')).toHaveAttribute('aria-hidden', 'true');
        await app.close();
    });

    test('starts the session’s name with the last two folders its shell is in, the home folder as ~ (P-48)', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        const session = window.getByRole('tree', { name: 'Sessions' }).getByRole('treeitem', { level: 2 });
        await expect(session).toHaveAccessibleName(/^~ /, { timeout: 15_000 });
        await window.keyboard.type('mkdir -p /tmp/$(id -un)/trc-place/deep && cd /tmp/$(id -un)/trc-place/deep');
        await window.keyboard.press('Enter');
        await expect(session).toHaveAccessibleName(/^trc-place\/deep /, { timeout: 15_000 });
        await expect(session).toContainText('trc-place/deep');
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: spoken output (A11Y-02, A11Y-10.2)', () => {
    const install = liveHost();

    test('speaks a command’s output in screen-reader mode, but not the echo of what was typed (A11Y-01.4)', async () => {
        const { app, window } = await launchWithTestHosts(install.root, { args: ['--screen-reader-mode=on'] });
        await recordSpeech(window);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await window.waitForTimeout(500);
        await window.keyboard.type('echo trc""spoken');
        await window.keyboard.press('Enter');
        await expect.poll(() => spokenWith(window, 'trcspoken'), { timeout: 15_000 }).not.toEqual([]);
        expect(await spokenWith(window, 'echo')).toEqual([]);
        await app.close();
    });
});

async function commandClick(terminal: Locator, point: Point): Promise<void> {
    const box = await terminal.boundingBox();
    if (box === null) {
        throw new Error('the terminal is not on the screen');
    }
    await terminal.click({ position: { x: point.x - box.x, y: point.y - box.y }, modifiers: [linkClickModifier()] });
}

function readOrEmpty(file: string): string {
    return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

test.describe('a live terminal on a Linux host: links (US-1.12.3, US-1.12.4)', () => {
    const install = liveHost();

    test('confirms a link opened with the link click, trusts its origin when asked, then opens that origin’s links at once', async () => {
        const { app, window, home, openedLinks } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await window.keyboard.type(
            String.raw`printf '\e]8;;https://example.com/real\e\\the docs\e]8;;\e\\ or https://example.com/plain\n'`,
        );
        await window.keyboard.press('Enter');
        const row = 'the docs or https://example.com/plain';
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain(row);
        await commandClick(terminal, await wordCenter(window, row, 'docs'));
        const dialog = window.getByRole('alertdialog', { name: 'Open this link?' });
        await expect(dialog.getByRole('textbox', { name: 'Address' })).toHaveValue('https://example.com/real');
        await dialog.getByRole('button', { name: 'Always open links that start with https://example.com' }).click();
        await expect.poll(() => readOrEmpty(openedLinks)).toBe('https://example.com/real\n');
        expect(JSON.parse(readFileSync(join(home, 'accept_urls.json'), 'utf8'))).toEqual(['https://example.com']);
        await commandClick(terminal, await wordCenter(window, row, 'plain'));
        await expect.poll(() => readOrEmpty(openedLinks)).toBe('https://example.com/real\nhttps://example.com/plain\n');
        await expect(dialog).toHaveCount(0);
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: context menu (A11Y-11.11)', () => {
    const install = liveHost();

    test('opens one menu per Shift+F10, Menu key and secondary click, Windows’ Menu key echo included', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await app.evaluate(({ Menu }) => {
            const counted = globalThis as unknown as { popups: number };
            counted.popups = 0;
            Menu.prototype.popup = function popup() {
                counted.popups += 1;
            };
        });
        const popups = (): Promise<number> => app.evaluate(() => (globalThis as unknown as { popups: number }).popups);
        await window.keyboard.press('Shift+F10');
        await expect.poll(popups).toBe(1);
        await window.keyboard.press('ContextMenu');
        await expect.poll(popups).toBe(2);
        await terminal.click({ button: 'right' });
        await expect.poll(popups).toBe(3);
        await window.waitForTimeout(1_000);
        expect(await popups()).toBe(3);
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: contrast themes (A11Y-07.3)', () => {
    const install = liveHost();

    test('keeps the text surface invisible over the canvas when a contrast theme forces colors', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await window.emulateMedia({ forcedColors: 'active' });
        expect(await window.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
        const rowColor = await terminal
            .locator('.ats-row')
            .first()
            .evaluate((row) => getComputedStyle(row).color);
        expect(rowColor).toBe('rgba(0, 0, 0, 0)');
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: paste (US-1.12.2)', () => {
    const install = liveHost();

    test('asks before pasting two lines, and the shell runs them on Return after a bracketed paste', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await terminal.evaluate((surface) => {
            const data = new DataTransfer();
            data.setData('text/plain', 'echo pasted-one\necho pasted-two\n');
            surface.dispatchEvent(
                new InputEvent('beforeinput', {
                    bubbles: true,
                    cancelable: true,
                    inputType: 'insertFromPaste',
                    dataTransfer: data,
                }),
            );
        });
        const dialog = window.getByRole('alertdialog', { name: 'Paste 2 lines?' });
        await dialog.getByRole('button', { name: 'Paste' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(terminal).toBeFocused();
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('echo pasted-two');
        expect(await rowTexts(terminal)).not.toContain('pasted-one');
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('pasted-two');
        expect(await rowTexts(terminal)).toContain('pasted-one');
        await app.close();
    });
});

/** Moves and selects with the arrow keys, which read-only fields ignore in Electron 45's Chromium, and types in vain. */
async function readWithArrowKeys(window: Page, review: Locator): Promise<void> {
    const value = await review.inputValue();
    const firstLine = value.indexOf('\n') + 1;
    const range = (): Promise<readonly number[]> =>
        review.evaluate((field: HTMLTextAreaElement) => [field.selectionStart, field.selectionEnd]);
    await review.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(0, 0));
    await window.keyboard.press('ArrowDown');
    await window.keyboard.press('Shift+ArrowRight');
    expect(await range()).toEqual([firstLine, firstLine + 1]);
    await window.keyboard.type('x');
    await window.keyboard.press('Backspace');
    const devTools = await window.context().newCDPSession(window);
    await devTools.send('Input.imeSetComposition', { text: 'かな', selectionStart: 2, selectionEnd: 2 });
    await devTools.send('Input.insertText', { text: 'かな' });
    await expect(review).toHaveValue(value);
    expect(await range()).toEqual([firstLine, firstLine + 1]);
}

test.describe('a live terminal on a Linux host: review mode and find (A11Y-03, US-1.13)', () => {
    const install = liveHost();

    test('reads the buffer in review mode, finds matches, and returns to the terminal each time', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        const printed = ['needle-one', 'hay', 'needle-two'];
        const needles = printed.filter((line) => line.startsWith('needle-'));
        await window.keyboard.type(String.raw`printf 'ne%sle-one\nhay\nne%sle-two\n' ed ed`);
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('needle-two');
        await window.keyboard.press(shortcutKeys('review.toggle'));
        const review = window.getByRole('textbox', { name: /^Review / });
        await expect(review).toBeFocused();
        await expect(review).toHaveValue(new RegExp(printed.join('\n')));
        await readWithArrowKeys(window, review);
        await window.keyboard.press('Escape');
        await expect(terminal).toBeFocused();
        await window.keyboard.press(shortcutKeys('terminal.find'));
        const search = window.getByRole('searchbox', { name: 'Find' });
        await expect(search).toBeFocused();
        await search.fill('needle-');
        await expect(window.getByText(`${needles.length} of ${needles.length}`)).toBeVisible();
        await window.keyboard.press('Enter');
        await expect(window.getByText(`${needles.length - 1} of ${needles.length}`)).toBeVisible();
        await window.keyboard.press('Escape');
        await expect(terminal).toBeFocused();
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: input methods (A11Y-09.4, A11Y-09.6)', () => {
    const install = liveHost();

    test('sends a composition once, and one that replaces a word as the matching edit', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        const devTools = await window.context().newCDPSession(window);
        const compose = async (stages: readonly string[], replaced?: readonly [number, number]): Promise<void> => {
            for (const [index, text] of stages.entries()) {
                const range =
                    index === 0 && replaced !== undefined
                        ? { replacementStart: replaced[0], replacementEnd: replaced[1] }
                        : {};
                const caret = { selectionStart: text.length, selectionEnd: text.length };
                await devTools.send('Input.imeSetComposition', { text, ...caret, ...range });
            }
            await devTools.send('Input.insertText', { text: stages.at(-1) ?? '' });
        };
        await window.keyboard.type('clear; echo ');
        await compose(['に', 'にほ', '日本']);
        await expect.poll(() => screenText(terminal)).toMatch(/echo 日本$/m);
        const end = await terminal.evaluate(() => {
            const caret = getSelection();
            const before = document.createRange();
            before.setStart(document.querySelector('[role="textbox"][aria-multiline="true"]') as Element, 0);
            before.setEnd(caret?.focusNode as Node, caret?.focusOffset ?? 0);
            return before.toString().length;
        });
        await compose(['と', '東京'], [end - 2, end]);
        await expect.poll(() => screenText(terminal)).toMatch(/echo 東京$/m);
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('東京');
        await app.close();
    });
});

/** The shells the test picks: one from the + menu, then a default whose prompt and version it reads; Macs have no fish. */
const SHELLS = E2E_HOST.startsWith('trc-mac-')
    ? { picked: 'bash', standard: 'bash', prompt: /\$ *$/m, version: '$BASH_VERSION' }
    : { picked: 'zsh', standard: 'fish', prompt: /> *$/m, version: '$FISH_VERSION' };

test.describe('a live terminal on a Linux host: choosing a shell (US-7.3)', () => {
    const install = liveHost();

    test('starts a session in the shell the + menu offers, and later ones in the default the user sets', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        await openTerminal(window, E2E_HOST);
        await newSessionOn(window, E2E_HOST, SHELLS.picked);
        const picked = window.getByRole('treeitem', { name: new RegExp(`${SHELLS.picked}.*, Running$`) });
        await expect(picked).toHaveCount(1, { timeout: 30_000 });
        await window.getByRole('button', { name: 'Settings', exact: true }).click();
        await window.getByLabel('Search settings').first().fill('default shell');
        const setting = window.getByRole('group', { name: 'Default shell' });
        const choice = setting.getByRole('button', { name: new RegExp(E2E_HOST) });
        await choice.click();
        await window.getByRole('option', { name: SHELLS.standard, exact: true }).click();
        // It shows, and counts for new sessions, once it is saved.
        await expect(choice).toContainText(SHELLS.standard);
        await newSessionOn(window, E2E_HOST);
        await expect(window.getByRole('treeitem', { name: /, Running$/ })).toHaveCount(3, { timeout: 30_000 });
        const terminal = window.getByRole('textbox', { name: new RegExp(`, ${E2E_HOST}$`) });
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(SHELLS.prompt);
        await window.keyboard.type(`echo version-${SHELLS.version}\n`);
        await expect.poll(() => screenText(terminal), { timeout: 15_000 }).toMatch(/^version-\d/m);
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: connection loss (US-1.14, US-2.2)', () => {
    const install = liveHost();

    test('reconnects by itself after the connection drops, keeps the buffer, adds what it missed, and says so', async () => {
        const { app, window, home } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await recordSpeech(window);
        await window.keyboard.type('echo before-loss; sleep 3; echo missed-while-away');
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('before-loss');
        expect(killMatching([basename(dirname(home)), 'known_hosts'])).toBeGreaterThan(0);
        await expect.poll(() => spokenWith(window, `Reconnected to ${E2E_HOST}`), { timeout: 60_000 }).toHaveLength(1);
        const restored = window.getByRole('textbox', { name: new RegExp(`, ${E2E_HOST}$`) });
        await expect.poll(() => rowTexts(restored), { timeout: 30_000 }).toContain('missed-while-away');
        expect(await rowTexts(restored)).toContain('before-loss');
        await restored.focus();
        await window.keyboard.type('echo back-again');
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(restored), { timeout: 15_000 }).toContain('back-again');
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: leaving the terminal (A11Y-05)', () => {
    const install = liveHost();

    test('lets Tab leave the terminal in Tab focus mode, and passes an app shortcut on after send-next-key', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await window.keyboard.press(shortcutKeys('terminal.sendNextKey'));
        await window.keyboard.press(shortcutKeys('region.next'));
        await expect(terminal).toBeFocused();
        await window.keyboard.press(shortcutKeys('terminal.toggleTabFocus'));
        await expect(window.getByRole('switch', { name: 'Tab moves focus' })).toBeChecked();
        await window.keyboard.press('Tab');
        await expect(terminal).not.toBeFocused();
        await app.close();
    });
});

test.describe('a live session on a Linux host: rename and close (US-1.10)', () => {
    const install = liveHost();

    test('renames a session on the daemon, then closes it after the confirmation', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        await openTerminal(window, E2E_HOST);
        const session = window.getByRole('treeitem', { name: /^~ (bash|zsh)/ }).first();
        await session.focus();
        await window.keyboard.press('Shift+F10');
        await window.getByRole('menuitem', { name: 'Rename…' }).click();
        await window.getByRole('textbox', { name: 'Name' }).fill('renamed-e2e');
        await window.keyboard.press('Enter');
        const renamed = window.getByRole('treeitem', { name: /^~ renamed-e2e, / });
        await expect(renamed).toBeVisible({ timeout: 15_000 });
        const named = new RegExp(`^renamed-e2e\\b.*, ${E2E_HOST}$`);
        await expect(window.getByRole('textbox', { name: named })).toBeVisible();
        const title = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getTitle());
        await expect.poll(title).toBe(`renamed-e2e — ${E2E_HOST} — Terminal Remote Control`);
        await renamed.focus();
        await window.keyboard.press('Shift+F10');
        await window.getByRole('menuitem', { name: 'Close…' }).click();
        await window.getByRole('button', { name: 'Close session' }).click();
        await expect(renamed).toHaveCount(0, { timeout: 15_000 });
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: size and keys (M1)', () => {
    const install = liveHost();

    test('keeps the PTY the size of the grid as the window resizes (US-1.11.3)', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const resize = (width: number, height: number) =>
            app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size[0], size[1]), [
                width,
                height,
            ] as const);
        await resize(1000, 700);
        const terminal = await openTerminal(window, E2E_HOST);
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        const before = await terminal.getAttribute('data-columns');
        await resize(1500, 900);
        await expect.poll(() => terminal.getAttribute('data-columns')).not.toBe(before);
        await window.waitForTimeout(500);
        const grid = `${await terminal.getAttribute('data-rows')} ${await terminal.getAttribute('data-columns')}`;
        await terminal.pressSequentially('echo size=$(stty size)\n');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain(`size=${grid}`);
        await app.close();
    });

    test('delivers Shift+Enter as CSI 13;2u to a program that turned on kitty keys (US-1.11, D-30)', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        const terminal = await openTerminal(window, E2E_HOST);
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await terminal.pressSequentially(
            "printf '\\033[>1u'; IFS= read -rs -d u key; printf '\\033[<u'; printf 'key=%s\\n' \"${key/$'\\033'/ESC}\"\n",
        );
        await window.waitForTimeout(500);
        await window.keyboard.press('Shift+Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('key=ESC[13;2');
        await app.close();
    });
});

test.describe('a live terminal on a Linux host: selection and glyphs (M1)', () => {
    const install = liveHost();

    test('selects words and drags across text with the pointer while VoiceOver is on (A11Y-04.1, A11Y-04.3)', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        await app.evaluate(({ app: electronApp }) => electronApp.setAccessibilitySupportEnabled(true));
        const terminal = await openTerminal(window, E2E_HOST);
        await terminal.focus();
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        await window.keyboard.type('echo the quick brown fox');
        await window.keyboard.press('Enter');
        await expect.poll(() => rowTexts(terminal), { timeout: 15_000 }).toContain('the quick brown fox');
        const quick = await wordCenter(window, 'the quick brown fox', 'quick');
        await window.mouse.dblclick(quick.x, quick.y);
        await window.waitForTimeout(600);
        expect(await domSelection(window)).toBe('quick');
        const the = await wordCenter(window, 'the quick brown fox', 'the');
        const brown = await wordCenter(window, 'the quick brown fox', 'brown');
        await window.mouse.move(the.x - the.width / 2 + 1, the.y);
        await window.mouse.down();
        await window.mouse.move(brown.x, brown.y, { steps: 8 });
        await window.mouse.up();
        await window.waitForTimeout(600);
        expect(await domSelection(window)).toMatch(/^the quick br/);
        // A drag that starts in the selection starts another, and never drops its text on the program.
        const fox = await wordCenter(window, 'the quick brown fox', 'fox');
        // Not on the middle of a letter, where Chromium selects nothing for a press between two pixels.
        await window.mouse.move(quick.x - 3, quick.y);
        await window.mouse.down();
        await window.mouse.move(fox.x, fox.y, { steps: 8 });
        await window.mouse.up();
        await window.waitForTimeout(600);
        expect(await domSelection(window)).toMatch(/^[quic]*k brown f/);
        expect((await rowTexts(terminal)).filter((row) => row.includes('the quick'))).toHaveLength(2);
        await app.close();
    });

    test('draws terminal glyphs in Intel One Mono, the font the canvas accepted (A11Y-07, US-1.11)', async () => {
        const { app, window } = await launchWithTestHosts(install.root);
        await app.context().addInitScript(recordCanvasFonts);
        await window.reload();
        const terminal = await openTerminal(window, E2E_HOST);
        await expect.poll(() => screenText(terminal), { timeout: 30_000 }).toMatch(/[$#%] *$/m);
        const fonts = await window.evaluate(() => (window as unknown as { canvasFonts?: string[] }).canvasFonts ?? []);
        expect(fonts.filter((font) => font.startsWith('rejected:'))).toEqual([]);
        expect(fonts.some((font) => font.includes('Intel One Mono'))).toBe(true);
        await app.close();
    });
});
