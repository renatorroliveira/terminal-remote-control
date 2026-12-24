import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type AppScreen, connectedHost, installTokens, renderApp } from '../app/app-test-harness';
import { bashSession, FakeKnownHostStore } from '../sessions/workspace-test-doubles';
import './base.css';
import { PRIMARY_BUTTON } from './buttons';
import { contrastBetween, drawnAt, NON_TEXT_CONTRAST, showContrastTheme } from './drawn-test-tools';

/** Inside every control's left edge, before its text. */
const LEFT_EDGE = 3;

beforeEach(async () => {
    await page.viewport(1400, 800);
    onTestFinished(installTokens());
    await showContrastTheme();
});

/** The app with two sessions on devbox-1, `build` and `logs`. */
async function sessionsApp() {
    const app = renderApp(400, [
        { ...bashSession('a'), customName: 'build' },
        { ...bashSession('c'), customName: 'logs', order: 1 },
    ]);
    const screen = await app.rendered;
    await connectedHost(screen, app.client);
    await expect.element(screen.getByRole('treeitem', { name: 'logs, Running' })).toBeVisible();
    return { ...app, screen };
}

/** Checks that `marked` is drawn apart from `plain`, which is like it but for the state. */
async function drawnApart(marked: Element, plain: Element): Promise<void> {
    const [left, right] = [await drawnAt(marked, LEFT_EDGE), await drawnAt(plain, LEFT_EDGE)];
    expect(contrastBetween(left, right), `drawn ${left} and ${right}`).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
}

/** Checks that the one of `items` the keyboard is on is drawn apart from the others. */
async function focusedApart(items: () => Element[]): Promise<void> {
    await expect.poll(() => items().filter((item) => item.hasAttribute('data-focused'))).toHaveLength(1);
    const focused = items().find((item) => item.hasAttribute('data-focused')) as Element;
    const plain = items().find((item) => !item.hasAttribute('data-focused')) as Element;
    await drawnApart(focused, plain);
}

function settings(screen: AppScreen) {
    return screen.getByRole('main').getByRole('region', { name: 'Settings' });
}

describe('In a Windows contrast theme, a button that can’t be chosen (A11Y-07.3)', () => {
    it('looks the same whether it is disabled or keeps its focus, and unlike one that can', async () => {
        const screen = await render(
            <>
                <button type="button" disabled className={PRIMARY_BUTTON}>
                    disabled
                </button>
                <button type="button" aria-disabled className={PRIMARY_BUTTON}>
                    waiting
                </button>
                <button type="button" className={PRIMARY_BUTTON}>
                    ready
                </button>
            </>,
        );
        const color = (name: string) => getComputedStyle(screen.getByRole('button', { name }).element()).color;
        expect(color('waiting')).toBe(color('disabled'));
        expect(color('waiting')).not.toBe(color('ready'));
    });
});

describe('In a Windows contrast theme, what the keyboard is on (A11Y-06.6, A11Y-07.3)', () => {
    it('the focused item of a context menu stands out', async () => {
        const { screen } = await sessionsApp();
        (screen.getByRole('treeitem', { name: 'build, Running' }).element() as HTMLElement).focus();
        await userEvent.keyboard('{Shift>}{F10}{/Shift}');
        await focusedApart(() => screen.getByRole('menuitem').elements());
    });

    it('the focused command of the palette stands out', async () => {
        const { shell, screen } = await sessionsApp();
        shell.openPalette();
        await expect.element(screen.getByRole('searchbox', { name: 'Command' })).toHaveFocus();
        await userEvent.keyboard('{ArrowDown}');
        await focusedApart(() => screen.getByRole('menuitem').elements());
    });

    it('the focused session of the quick switcher stands out', async () => {
        const { shell, screen } = await sessionsApp();
        shell.openSwitcher();
        await expect.element(screen.getByRole('searchbox')).toHaveFocus();
        await userEvent.keyboard('{ArrowDown}');
        await focusedApart(() => screen.getByRole('option').elements());
    });

    it('the focused option of a select stands out', async () => {
        const { shell, screen } = await sessionsApp();
        shell.setSessionDialog({ kind: 'new', hostId: 'host-0' });
        await screen.getByRole('button', { name: /Shell/ }).click();
        await focusedApart(() => screen.getByRole('option').elements());
    });

    it('the focused suggestion of Add host stands out', async () => {
        const suggest = FakeKnownHostStore.prototype.suggestions;
        FakeKnownHostStore.prototype.suggestions = () => Promise.resolve(['alpha', 'alps']);
        onTestFinished(() => {
            FakeKnownHostStore.prototype.suggestions = suggest;
        });
        const screen = await renderApp().rendered;
        await screen.getByRole('combobox', { name: 'New host' }).click();
        await userEvent.keyboard('al{ArrowDown}');
        await focusedApart(() => screen.getByRole('option').elements());
    });
});

describe('In a Windows contrast theme, what is on, open or current (A11Y-07.3, WCAG 1.4.11)', () => {
    it('the open session’s row stands out from the others, which have no edge', async () => {
        const { workspace, screen } = await sessionsApp();
        workspace.open('host-0/a');
        const open = screen.getByRole('treeitem', { name: 'build, Running' });
        const other = screen.getByRole('treeitem', { name: 'logs, Running' });
        await expect.element(open).toHaveAttribute('aria-selected', 'true');
        await drawnApart(open.element(), other.element());
        expect(await drawnAt(other.element(), 0)).toEqual(await drawnAt(other.element(), LEFT_EDGE));
    });

    it('a switch shows its knob, at one end off and at the other on', async () => {
        const screen = await renderApp().rendered;
        const label = screen.getByText('Tab moves focus').element();
        const track = label.querySelector('[aria-hidden="true"]') as Element;
        const ends = async () => [await drawnAt(track, 10), await drawnAt(track, 26)] as const;
        const [knob, bare] = await ends();
        expect(contrastBetween(knob, bare), `off: ${knob} and ${bare}`).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
        await screen.getByText('Tab moves focus').click();
        await expect.element(screen.getByRole('switch', { name: 'Tab moves focus' })).toBeChecked();
        const [filled, moved] = await ends();
        expect(contrastBetween(filled, moved), `on: ${filled} and ${moved}`).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
        expect(contrastBetween(filled, bare), `fill: ${filled}, ${bare}`).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
    });

    it('the current settings section, the Settings link and the chosen radio button stand out', async () => {
        const { shell, rendered } = renderApp();
        const screen = await rendered;
        const link = screen.getByRole('button', { name: 'Settings' });
        const plain = screen.getByRole('button', { name: 'Notifications 0' });
        await shell.openSettings();
        const view = settings(screen);
        await expect.element(link).toHaveAttribute('aria-current', 'page');
        await drawnApart(link.element(), plain.element());
        await drawnApart(
            view.getByRole('button', { name: 'Appearance' }).element(),
            view.getByRole('button', { name: 'Keyboard' }).element(),
        );
        await drawnApart(
            view.getByText('Midnight', { exact: true }).element(),
            view.getByText('Light', { exact: true }).element(),
        );
    });

    it('a find option that is on stands out', async () => {
        const { workspace, shell, screen } = await sessionsApp();
        workspace.open('host-0/a');
        shell.openFind();
        const matchCase = screen.getByRole('button', { name: 'Match case' });
        await matchCase.click();
        await expect.element(matchCase).toHaveAttribute('aria-pressed', 'true');
        await drawnApart(matchCase.element(), screen.getByRole('button', { name: 'Regular expression' }).element());
    });
});
