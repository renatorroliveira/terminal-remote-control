import axe from 'axe-core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { contrastBetween, drawnAt, NON_TEXT_CONTRAST } from '../../ui/drawn-test-tools';
import { THEMES } from '../../ui/themes';
import { type AppScreen, connectedHost, installTokens, renderApp } from '../app-test-harness';
import { SETTING_ENTRIES } from './settings-catalog';

const SECTIONS = [
    'Appearance',
    'Speech and announcements',
    'Sound',
    'Keyboard',
    'Sessions',
    'Commands',
    'Background sessions',
    'Hosts',
];

function settingsView(screen: AppScreen) {
    return screen.getByRole('main').getByRole('region', { name: 'Settings' });
}

async function openSection(screen: AppScreen, name: string) {
    await settingsView(screen)
        .getByRole('navigation', { name: 'Settings sections' })
        .getByRole('button', { name })
        .click();
    await expect.element(settingsView(screen).getByRole('heading', { level: 3, name })).toBeVisible();
}

/** The settings the macOS test app leaves out: screen-reader mode, set elsewhere, and the Windows-only Ctrl+C copy. */
const MAC_HIDDEN: readonly string[] = ['screenReaderMode', 'ctrlCCopies'];

describe('SettingsView: the settings in the content area (A11Y-10.3, US-1.6.7, P-72)', () => {
    it('opens from the sidebar link in place of the terminal, in sections, and passes axe', async () => {
        await page.viewport(1600, 900);
        onTestFinished(installTokens());
        const { rendered } = renderApp();
        const screen = await rendered;
        const link = screen
            .getByRole('navigation', { name: 'Sessions and hosts' })
            .getByRole('button', { name: 'Settings' });
        await link.click();
        const view = settingsView(screen);
        await expect.element(view.getByRole('searchbox', { name: 'Search settings' })).toHaveFocus();
        await expect.element(link).toHaveAttribute('aria-current', 'page');
        const sections = view
            .getByRole('navigation', { name: 'Settings sections' })
            .getByRole('list')
            .getByRole('button');
        expect(sections.elements().map((section) => section.textContent)).toEqual(SECTIONS);
        await expect.element(view.getByRole('heading', { level: 3, name: 'Appearance' })).toBeVisible();
        await expect.element(view.getByRole('radio', { name: 'High contrast dark' })).toBeVisible();
        await expect.element(view.getByRole('button', { name: 'Appearance' })).toHaveAttribute('aria-current', 'true');
        const results = await axe.run(document.body, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
        expect(results.violations.map((violation) => violation.id)).toEqual([]);
    });

    it('is at most 1280 px wide and centered, with a 400 px list of sections', async () => {
        await page.viewport(2000, 900);
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        await expect.element(settingsView(screen)).toBeVisible();
        const main = screen.getByRole('main').element().getBoundingClientRect();
        const frame = settingsView(screen).element().firstElementChild?.getBoundingClientRect();
        const nav = settingsView(screen).element().querySelector('[data-settings-side]') as HTMLElement;
        expect(frame?.width).toBeCloseTo(1280, 0);
        expect(Math.abs((frame?.left ?? 0) - main.left - (main.right - (frame?.right ?? 0)))).toBeLessThan(2);
        expect(nav.getBoundingClientRect().width).toBeCloseTo(400, 0);
    });

    it('stacks the sections above the settings at 320 CSS px, with no sideways scrolling (A11Y-07.5)', async () => {
        await page.viewport(320, 640);
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        await expect.element(settingsView(screen)).toBeVisible();
        const view = settingsView(screen).element();
        const nav = settingsView(screen).element().querySelector('[data-settings-side]') as HTMLElement;
        const heading = settingsView(screen).getByRole('heading', { level: 3, name: 'Appearance' }).element();
        expect(heading.getBoundingClientRect().top).toBeGreaterThan(nav.getBoundingClientRect().bottom);
        expect(view.scrollWidth).toBeLessThanOrEqual(view.clientWidth);
    });

    it.each([
        [801, 400],
        [853, 400],
        [1024, 400],
        [1100, 400],
        [1200, 400],
        [1280, 800],
    ])('is readable in a %i px window beside a %i px sidebar (A11Y-07.4, WCAG 1.4.10)', async (window, sidebar) => {
        await page.viewport(window, 800);
        const { client, shell, rendered } = renderApp(sidebar);
        const screen = await rendered;
        await connectedHost(screen, client);
        await shell.openSettings();
        const view = settingsView(screen);
        for (const name of SECTIONS) {
            await openSection(screen, name);
            const heading = view.getByRole('heading', { level: 3, name }).element();
            expect(heading.getBoundingClientRect().width, `${name}: the settings' column`).toBeGreaterThanOrEqual(300);
            const { scrollWidth, clientWidth } = view.element();
            expect(scrollWidth, `${name}: sideways scrolling`).toBeLessThanOrEqual(clientWidth);
        }
    });

    it('opens the same way from Command+, and the palette, and Escape returns focus where it was', async () => {
        await page.viewport(1400, 900);
        const { rendered } = renderApp();
        const screen = await rendered;
        const field = screen.getByRole('combobox', { name: 'New host' });
        (field.element() as HTMLElement).focus();
        await userEvent.keyboard('{Meta>},{/Meta}');
        await expect.element(settingsView(screen).getByRole('searchbox', { name: 'Search settings' })).toHaveFocus();
        await userEvent.keyboard('{Escape}');
        await expect.element(settingsView(screen)).not.toBeInTheDocument();
        await expect.element(field).toHaveFocus();
        await userEvent.keyboard('{Shift>}{Meta>}p{/Meta}{/Shift}');
        await screen.getByRole('searchbox', { name: 'Command' }).fill('Settings');
        await userEvent.keyboard('{Enter}');
        await expect.element(settingsView(screen)).toBeVisible();
    });

    it('clears a search with Escape first, and goes back with the next Escape', async () => {
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        const search = screen.getByRole('searchbox', { name: 'Search settings' });
        await search.fill('theme');
        await userEvent.keyboard('{Escape}');
        await expect.element(search).toHaveValue('');
        await expect.element(settingsView(screen)).toBeVisible();
        await userEvent.keyboard('{Escape}');
        await expect.element(settingsView(screen)).not.toBeInTheDocument();
    });

    it('goes back to the terminal when a session opens, and keeps the terminal’s size meanwhile', async () => {
        await page.viewport(1400, 900);
        const { client, terminals, shell, rendered } = renderApp();
        const screen = await rendered;
        await connectedHost(screen, client);
        shell.run('settings.show');
        await expect.element(settingsView(screen)).toBeVisible();
        const area = screen.getByRole('main').element().querySelector('[data-terminal-area]');
        expect(area?.getBoundingClientRect().width).toBeGreaterThan(0);
        expect(area?.hasAttribute('inert')).toBe(true);
        await screen.getByRole('treeitem', { name: 'bash, Running' }).click();
        await expect.element(settingsView(screen)).not.toBeInTheDocument();
        expect(terminals.shown.at(-1)).toBe('host-0/a');
        expect(area?.hasAttribute('inert')).toBe(false);
    });

    it('filters every section as the user types, and says how many are shown', async () => {
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        const total = SETTING_ENTRIES.filter((entry) => !MAC_HIDDEN.includes(entry.id)).length;
        const appearance = SETTING_ENTRIES.filter((entry) => entry.group === 'appearance').length;
        await expect.element(screen.getByText(`Appearance: ${appearance} settings.`)).toBeVisible();
        await screen.getByRole('searchbox', { name: 'Search settings' }).fill('scrollback');
        await expect.element(screen.getByText(`1 of ${total} settings shown.`)).toBeVisible();
        await expect.element(screen.getByRole('textbox', { name: 'Scrollback lines' })).toBeVisible();
        await expect.element(screen.getByRole('switch', { name: 'Blinking cursor' })).not.toBeInTheDocument();
        await screen.getByRole('searchbox', { name: 'Search settings' }).fill('zzz');
        await expect.element(screen.getByText('No setting matches.')).toBeVisible();
    });

    it('shows a section when its button is chosen, and marks it current', async () => {
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        await openSection(screen, 'Sessions');
        await expect.element(screen.getByRole('textbox', { name: 'Scrollback lines' })).toBeVisible();
        await expect.element(screen.getByRole('radio', { name: 'High contrast dark' })).not.toBeInTheDocument();
        await expect
            .element(settingsView(screen).getByRole('button', { name: 'Sessions' }))
            .toHaveAttribute('aria-current', 'true');
    });
});

describe('SettingsView: radio buttons (A11Y-07.1, WCAG 1.4.11)', () => {
    it.each(Object.keys(THEMES))('draws the chosen one at 3:1 against the page in %s', async (theme) => {
        await page.viewport(1400, 800);
        onTestFinished(installTokens());
        document.documentElement.dataset['theme'] = theme;
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        await shell.openSettings();
        const chosen = settingsView(screen).getByText('Midnight', { exact: true });
        await expect.element(chosen).toBeVisible();
        const [ring, page_] = [await drawnAt(chosen.element(), 4), await drawnAt(chosen.element(), 21)];
        expect(contrastBetween(ring, page_), `drawn ${ring} on ${page_}`).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
    });
});

describe('SettingsView: changes (A11Y-10.3)', () => {
    it('keeps each change: numbers, switches and choices', async () => {
        const { shell, settingsSource, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        await openSection(screen, 'Speech and announcements');
        const view = settingsView(screen);
        const flood = view.getByRole('textbox', { name: 'Lines a second before output is summarized' });
        await flood.fill('40');
        await userEvent.keyboard('{Tab}');
        await view.getByText('Brief', { exact: true }).click();
        await openSection(screen, 'Sessions');
        await view.getByText('Ask before pasting more than one line').click();
        await openSection(screen, 'Appearance');
        await view.getByText('Bar', { exact: true }).click();
        await expect
            .poll(() => settingsSource.changes)
            .toEqual([
                { floodThreshold: 40 },
                { verbosity: 'brief' },
                { pasteConfirmation: false },
                { terminalAppearance: { ...settingsSource.stored.terminalAppearance, cursorStyle: 'bar' } },
            ]);
        expect(shell.settings?.current.terminalAppearance.cursorStyle).toBe('bar');
    });
});

describe('SettingsView: shortcuts (A11Y-05.7)', () => {
    it('records a new shortcut, refuses one that breaks a rule, and resets it (A11Y-05.7)', async () => {
        const { shell, settingsSource, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        await openSection(screen, 'Keyboard');
        const view = settingsView(screen);
        await view.getByRole('button', { name: 'Change Find…' }).click();
        await expect.element(view.getByRole('button', { name: /^Press the new shortcut for Find…/ })).toHaveFocus();
        await userEvent.keyboard('{Control>}c{/Control}');
        await expect.element(view.getByText('The terminal uses Control with that key.')).toBeVisible();
        await userEvent.keyboard('{F7}');
        await expect.element(view.getByText('Find…: F7.')).toBeVisible();
        await expect.element(view.getByRole('row', { name: /^Find… F7/ })).toBeVisible();
        expect(settingsSource.changes.at(-1)).toEqual({ shortcuts: { 'terminal.find': 'F7' } });
        expect(shell.keymap.commandFor({ ctrl: false, option: false, shift: false, cmd: false, key: 'F7' })).toBe(
            'terminal.find',
        );
        await view.getByRole('button', { name: 'Reset Find…' }).click();
        expect(settingsSource.changes.at(-1)).toEqual({ shortcuts: {} });
        await expect.element(view.getByText('Find…: back to Cmd+F.')).toBeVisible();
    });

    it('cancels recording with Escape without closing the page', async () => {
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        shell.run('settings.show');
        await openSection(screen, 'Keyboard');
        const view = settingsView(screen);
        await view.getByRole('button', { name: 'Change Find…' }).click();
        await userEvent.keyboard('{Escape}');
        await expect.element(view).toBeVisible();
        await expect.element(view.getByRole('button', { name: 'Change Find…' })).toHaveFocus();
    });

    it('starts each host’s shells with shell integration until its switch is off (US-5.1.3)', async () => {
        const { client, workspace, shell, rendered } = renderApp();
        const screen = await rendered;
        await connectedHost(screen, client);
        shell.run('settings.show');
        await openSection(screen, 'Hosts');
        const view = settingsView(screen);
        const group = view.getByRole('group', { name: 'Shell integration' });
        const integration = group.getByRole('switch', { name: 'devbox-1' });
        await expect.element(integration).toBeChecked();
        await group.getByText('devbox-1', { exact: true }).click();
        await expect.poll(() => workspace.store.getState().hosts[0]?.shellIntegrationOff).toBe(true);
        await expect.element(integration).not.toBeChecked();
    });

    it('chooses each host’s default shell among those it offers, or gives its own back (US-7.3.3)', async () => {
        const { client, workspace, shell, rendered } = renderApp();
        const screen = await rendered;
        await connectedHost(screen, client);
        shell.run('settings.show');
        await openSection(screen, 'Hosts');
        const group = settingsView(screen).getByRole('group', { name: 'Default shell' });
        const chosen = (): unknown => workspace.store.getState().hosts[0]?.defaultShell;
        const pick = async (name: string): Promise<void> => {
            await group.getByRole('button', { name: /devbox-1$/ }).click();
            await screen.getByRole('option', { name, exact: true }).click();
        };
        await pick('zsh');
        await expect.poll(chosen).toEqual({ id: 'zsh', name: 'zsh' });
        client.push('host-0', { status: 'closed' });
        await expect.element(group.getByRole('button', { name: /zsh/ })).toBeVisible();
        await pick('bash');
        await expect.poll(chosen).toBeUndefined();
    });

    it('lets each host’s programs write the clipboard (SEC-06.1)', async () => {
        const { client, workspace, shell, rendered } = renderApp();
        const screen = await rendered;
        await connectedHost(screen, client);
        shell.run('settings.show');
        await openSection(screen, 'Hosts');
        const view = settingsView(screen);
        const clipboard = view.getByRole('group', { name: 'Programs may write the clipboard (OSC 52)' });
        const allow = clipboard.getByRole('switch', { name: 'devbox-1' });
        await expect.element(allow).not.toBeChecked();
        await clipboard.getByText('devbox-1', { exact: true }).click();
        await expect.poll(() => workspace.store.getState().hosts[0]?.allowClipboardWrites).toBe(true);
        await expect.element(allow).toBeChecked();
    });
});
