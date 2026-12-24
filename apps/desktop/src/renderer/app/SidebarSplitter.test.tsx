import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { bashSession } from '../sessions/workspace-test-doubles';
import '../ui/base.css';
import { type AppScreen, connectedHost, installTokens, type RenderAppOptions, renderApp } from './app-test-harness';

const sidebar = (screen: AppScreen): number =>
    screen.getByRole('navigation', { name: 'Sessions and hosts' }).element().getBoundingClientRect().width;

const splitterOf = (screen: AppScreen): HTMLElement =>
    screen.getByRole('separator', { name: 'Sidebar width' }).element() as HTMLElement;

/** The app at 1400 px with a 400 px sidebar and enough sessions and hosts for both lists to scroll. */
async function fullApp(options: RenderAppOptions = {}) {
    await page.viewport(1400, 800);
    onTestFinished(installTokens());
    const sessions = Array.from({ length: 40 }, (_, order) => ({ ...bashSession(`s${order}`), order }));
    const app = renderApp(400, sessions, options);
    const screen = await app.rendered;
    await connectedHost(screen, app.client);
    for (let index = 0; index < 20; index += 1) {
        await app.workspace.addHost(`other-${index}`);
    }
    await expect.element(screen.getByText('other-19')).toBeInTheDocument();
    return { ...app, screen };
}

/** Drags the splitter with pointer events from one x to another, as the mouse does. */
function drag(splitter: HTMLElement, from: number, to: number | undefined): void {
    const send = (type: string, clientX: number): boolean =>
        splitter.dispatchEvent(
            new PointerEvent(type, { bubbles: true, button: 0, buttons: 1, clientX, clientY: 300, pointerId: 1 }),
        );
    send('pointerdown', from);
    if (to !== undefined) {
        send('pointermove', to);
    }
    send('pointerup', to ?? from);
}

/** The controls a pointer uses in the sidebar and the terminal's area, and the boxes whose edge has a scroll bar. */
function pointerTargets(): Element[] {
    const areas = [...document.querySelectorAll('nav[data-region], main')];
    const all = areas.flatMap((area) => [...area.querySelectorAll('*')]).filter((element) => element.checkVisibility());
    const scrolls = (element: Element): boolean => element.scrollHeight > element.clientHeight + 1;
    return all.filter(
        (element) =>
            element.matches('button, input, [role="treeitem"], [role="radio"]') ||
            (getComputedStyle(element).overflowY === 'auto' && scrolls(element)),
    );
}

describe('The splitter as a target (US-1.6.3, A11Y-11.3)', () => {
    it('takes the pointer over 24 px, and leaves the list, its scroll bars and what is in the terminal’s place alone', async () => {
        const { shell, workspace, client, screen } = await fullApp();
        const box = splitterOf(screen).getBoundingClientRect();
        expect(box.width).toBeGreaterThanOrEqual(24);
        for (const x of [box.left + 1, 400, box.right - 1]) {
            expect(document.elementFromPoint(x, 300)).toBe(splitterOf(screen));
        }
        const clear = (when: string): void => {
            const targets = pointerTargets();
            expect(targets.length, when).toBeGreaterThan(2);
            const covered = targets.filter((target) => {
                const { left, right } = target.getBoundingClientRect();
                return left < box.right && right > box.left;
            });
            expect(
                covered.map((target) => target.outerHTML.slice(0, 120)),
                when,
            ).toEqual([]);
        };
        clear('the lists');
        const ended = { ...bashSession('s0'), state: 'exited', exit: { code: 2 } } as const;
        client.message('host-0', { type: 'sessionEvent', change: { kind: 'updated', session: ended } });
        workspace.open('host-0/s0');
        shell.openFind();
        await expect.element(screen.getByRole('searchbox', { name: 'Find' })).toBeVisible();
        await expect.element(screen.getByRole('button', { name: 'Restart Session' })).toBeVisible();
        clear('the find bar and the banner of an ended session');
        await shell.openSettings();
        await expect.element(screen.getByRole('searchbox', { name: 'Search settings' })).toBeVisible();
        clear('the settings');
    });

    it('resizes by how far it is dragged, wherever it was taken, and not at a click', async () => {
        const { saved, screen } = await fullApp();
        const splitter = splitterOf(screen);
        const { left } = splitter.getBoundingClientRect();
        drag(splitter, left + 2, undefined);
        expect(sidebar(screen)).toBe(400);
        expect(saved).toEqual([]);
        drag(splitter, left + 2, left + 102);
        await expect.poll(() => sidebar(screen)).toBe(500);
        expect(saved).toEqual([500]);
    });

    it('lets the pointer through to the terminal while the sidebar is hidden', async () => {
        const { shell, screen } = await fullApp();
        shell.toggleSidebar();
        await expect.element(splitterOf(screen)).toHaveAttribute('aria-valuetext', 'Sidebar hidden');
        expect(document.elementFromPoint(3, 300)?.closest('main')).not.toBeNull();
    });
});

describe('The sidebar width setting (US-1.6.3, A11Y-11.3, WCAG 2.5.7)', () => {
    async function widthSetting(options: RenderAppOptions = {}) {
        const app = await fullApp(options);
        await app.shell.openSettings();
        const field = app.screen.getByRole('textbox', { name: 'Sidebar width, pixels' });
        await expect.element(field).toHaveValue('400');
        const button = (change: 'Increase' | 'Decrease') =>
            app.screen.getByRole('button', { name: `${change} Sidebar width, pixels` });
        return { ...app, field, button };
    }

    it('changes the width with its buttons, a click at a time, and keeps it', async () => {
        const { button, field, saved, screen } = await widthSetting();
        await button('Increase').click();
        await expect.poll(() => sidebar(screen)).toBe(410);
        await button('Decrease').click();
        await button('Decrease').click();
        await expect.poll(() => sidebar(screen)).toBe(390);
        await expect.element(field).toHaveValue('390');
        expect(saved).toEqual([410, 400, 390]);
        await expect.element(splitterOf(screen)).toHaveAttribute('aria-valuenow', '390');
    });

    it('takes a typed width, within the range', async () => {
        const { field, saved, screen } = await widthSetting();
        await field.fill('523');
        await userEvent.keyboard('{Enter}');
        await expect.poll(() => sidebar(screen)).toBe(523);
        await field.fill('5000');
        await userEvent.keyboard('{Enter}');
        await expect.poll(() => sidebar(screen)).toBe(800);
        await expect.element(field).toHaveValue('800');
        expect(saved).toEqual([523, 800]);
    });

    it('rounds a typed fraction, as the width is kept in whole pixels', async () => {
        const { field, saved } = await widthSetting();
        await field.fill('410.6');
        await userEvent.keyboard('{Enter}');
        await expect.element(field).toHaveValue('411');
        expect(saved).toEqual([411]);
    });

    it('takes back a width that could not be kept, and says so (WCAG 3.3.1)', async () => {
        let readOnly = false;
        const keepWidth = () => (readOnly ? Promise.reject(new Error('read-only')) : Promise.resolve());
        const { button, spoken, saved, screen } = await widthSetting({ keepWidth });
        await button('Increase').click();
        await expect.poll(() => saved).toEqual([410]);
        readOnly = true;
        await button('Increase').click();
        await expect.poll(() => spoken).toContain('Couldn’t save the settings, so they are back as they were.');
        await expect.poll(() => sidebar(screen)).toBe(410);
    });

    it('shows the width a drag ended at, exactly, and leaves it so as focus passes', async () => {
        const { field, saved, screen } = await widthSetting();
        const { left } = splitterOf(screen).getBoundingClientRect();
        drag(splitterOf(screen), left, left + 37);
        await expect.element(field).toHaveValue('437');
        await field.click();
        await userEvent.tab();
        await expect.element(field).toHaveValue('437');
        expect(sidebar(screen)).toBe(437);
        expect(saved).toEqual([437]);
    });
});
