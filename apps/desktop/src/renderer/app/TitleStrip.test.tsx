import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '../ui/base.css';
import { AppProviders } from './AppProviders';
import { TitleStrip } from './TitleStrip';

type Opened = readonly [at: { readonly x: number; readonly y: number }, byKeyboard: boolean];

async function strip(): Promise<{ readonly opened: Opened[]; readonly menu: ReturnType<typeof page.getByRole> }> {
    const opened: Opened[] = [];
    await render(
        <AppProviders locale="en">
            <TitleStrip frame={{ openMenu: (at, byKeyboard) => opened.push([at, byKeyboard]) }} />
            <input aria-label="Elsewhere" />
        </AppProviders>,
    );
    return { opened, menu: page.getByRole('button', { name: 'Menu' }) };
}

afterEach(() => document.body.replaceChildren());

describe('TitleStrip (US-7.1, A11Y-13.4, S10)', () => {
    it('opens the app’s menus below its button, by pointer or by keyboard', async () => {
        const { opened, menu } = await strip();
        await expect.element(menu).toHaveAttribute('aria-haspopup', 'menu');
        const box = menu.element().getBoundingClientRect();
        await menu.click();
        await userEvent.keyboard('{Enter}');
        expect(opened).toEqual([
            [{ x: box.left, y: box.bottom }, false],
            [{ x: box.left, y: box.bottom }, true],
        ]);
    });

    it('leaves focus where it was, so Paste and Copy act on that and not on the button (US-7.1.4)', async () => {
        const { opened, menu } = await strip();
        const field = page.getByRole('textbox', { name: 'Elsewhere' });
        await field.click();
        await menu.click();
        expect(opened).toHaveLength(1);
        await expect.element(field).toHaveFocus();
        await userEvent.tab({ shift: true });
        await expect.element(menu).toHaveFocus();
        await userEvent.keyboard('{Enter}');
        expect(opened).toHaveLength(2);
        await expect.element(field).toHaveFocus();
    });

    it('keeps the button’s focus when nothing else had it, or what had it is gone', async () => {
        const { opened, menu } = await strip();
        const gone = document.createElement('input');
        document.body.append(gone);
        gone.focus();
        gone.remove();
        (menu.element() as HTMLElement).focus();
        await userEvent.keyboard('{Enter}');
        expect(opened).toHaveLength(1);
        await expect.element(menu).toHaveFocus();
    });

    it('opens them on F10 wherever focus is, and leaves focus there', async () => {
        const { opened } = await strip();
        const field = page.getByRole('textbox', { name: 'Elsewhere' });
        await field.click();
        await userEvent.keyboard('{F10}');
        expect(opened.map(([, byKeyboard]) => byKeyboard)).toEqual([true]);
        await expect.element(field).toHaveFocus();
    });

    it('leaves F10 to a program in the terminal, and Shift+F10 to context menus', async () => {
        const { opened } = await strip();
        const field = page.getByRole('textbox', { name: 'Elsewhere' });
        await field.click();
        await userEvent.keyboard('{Shift>}{F10}{/Shift}');
        field.element().addEventListener('keydown', (event) => event.preventDefault());
        await userEvent.keyboard('{F10}');
        expect(opened).toEqual([]);
    });

    it('tells assistive technology its menu only, as the window has the name already', async () => {
        await strip();
        const banner = page.getByRole('banner').element();
        expect(banner.querySelector('[aria-hidden="true"]:not(svg)')?.textContent).toBe('Terminal Remote Control');
    });
});
