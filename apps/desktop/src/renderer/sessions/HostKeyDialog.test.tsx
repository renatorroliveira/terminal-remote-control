import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { type AppScreen, renderApp } from '../app/app-test-harness';

/** The state of a host whose key ssh doesn't know. */
function asking(host: string, fingerprint: string, jump?: true) {
    const key = { host, type: 'ssh-ed25519', key: 'AAAA', fingerprint };
    return { status: 'host-key', key: jump === undefined ? key : { ...key, jump } } as const;
}

const CONNECTING = { status: 'connecting', step: 'connecting', touch: undefined } as const;

/**
 * The app with devbox-1, `host-0`, listed above devbox-2, `host-1`, and focus on a control of the page. A trusted host
 * connects at once, as over a fast network.
 */
async function twoHosts() {
    await page.viewport(1400, 800);
    const app = renderApp();
    const accept = app.client.acceptHostKey.bind(app.client);
    app.client.acceptHostKey = (hostId, fingerprint) => {
        accept(hostId, fingerprint);
        app.client.push(hostId, CONNECTING);
    };
    const screen = await app.rendered;
    await app.workspace.addHost('devbox-1');
    await app.workspace.addHost('devbox-2');
    const before = screen.getByRole('button', { name: 'Settings' });
    (before.element() as HTMLElement).focus();
    return { ...app, screen, before };
}

function question(screen: AppScreen, host: string) {
    const dialog = screen.getByRole('alertdialog', { name: `Trust the host key of ${host}?` });
    return {
        dialog,
        fingerprint: dialog.getByRole('textbox', { name: 'SHA-256 fingerprint' }),
        trust: dialog.getByRole('button', { name: 'Trust' }),
        reject: dialog.getByRole('button', { name: 'Reject' }),
    };
}

/** How Trust is as it appears, before anything else can happen: a slow computer would let the wait pass first. */
function trustAsItAppears() {
    return new Promise<{ button: HTMLButtonElement; state: Record<string, unknown> }>((resolve) => {
        const seen = new MutationObserver(() => {
            const button = [...document.querySelectorAll('button')].find(({ textContent }) => textContent === 'Trust');
            if (button === undefined) {
                return;
            }
            seen.disconnect();
            const description = document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent;
            button.focus();
            const focusable = document.activeElement === button;
            resolve({ button, state: { unavailable: button.ariaDisabled, focusable, description } });
        });
        seen.observe(document.body, { childList: true, subtree: true });
    });
}

/** The keys the user accepted and rejected, in order. */
function answers(calls: readonly string[]): readonly string[] {
    return calls.filter((call) => call.startsWith('accept ') || call.startsWith('reject '));
}

describe('The host-key dialog with several hosts asking (US-1.2.1)', () => {
    it('keeps the question on screen while a host listed above asks too', async () => {
        const { client, screen } = await twoHosts();
        client.push('host-1', asking('devbox-2', 'SHA256:two'));
        const second = question(screen, 'devbox-2');
        await expect.element(second.trust).toBeEnabled();
        (second.trust.element() as HTMLElement).focus();
        client.push('host-0', asking('devbox-1', 'SHA256:one'));
        await expect.element(second.fingerprint).toHaveValue('SHA256:two');
        await userEvent.keyboard('{Enter}');
        expect(answers(client.calls)).toEqual(['accept host-1 SHA256:two']);
    });

    it('asks the next question in a dialog of its own, which a second Return cannot answer', async () => {
        const { client, screen, before } = await twoHosts();
        client.push('host-0', asking('devbox-1', 'SHA256:one'));
        client.push('host-1', asking('devbox-2', 'SHA256:two'));
        const first = question(screen, 'devbox-1');
        await expect.element(first.trust).toBeEnabled();
        (first.trust.element() as HTMLElement).focus();
        await userEvent.keyboard('{Enter}');
        const second = question(screen, 'devbox-2');
        await expect.element(second.fingerprint).toHaveFocus();
        await userEvent.keyboard('{Enter}');
        expect(answers(client.calls)).toEqual(['accept host-0 SHA256:one']);
        await userEvent.keyboard('{Escape}');
        expect(answers(client.calls)).toEqual(['accept host-0 SHA256:one', 'reject host-1']);
        client.push('host-1', { status: 'closed' });
        await expect.element(second.dialog).not.toBeInTheDocument();
        await expect.element(before).toHaveFocus();
    });

    it('trusts one key with a double click on Trust, never the next one too', async () => {
        const { client, screen } = await twoHosts();
        client.push('host-0', asking('devbox-1', 'SHA256:one'));
        client.push('host-1', asking('devbox-2', 'SHA256:two'));
        await question(screen, 'devbox-1').trust.dblClick({ delay: 60 });
        await expect.element(question(screen, 'devbox-2').dialog).toBeVisible();
        expect(answers(client.calls)).toEqual(['accept host-0 SHA256:one']);
        await question(screen, 'devbox-2').trust.click();
        expect(answers(client.calls)).toEqual(['accept host-0 SHA256:one', 'accept host-1 SHA256:two']);
    });

    it('asks again when the same host presents another key, its own after its jump host’s', async () => {
        const { client, screen } = await twoHosts();
        client.push('host-0', asking('bastion', 'SHA256:jump', true));
        const jump = question(screen, 'bastion, the jump host on the way to devbox-1');
        await jump.trust.click();
        client.push('host-0', asking('devbox-1', 'SHA256:one'));
        const own = question(screen, 'devbox-1');
        await expect.element(own.fingerprint).toHaveFocus();
        await expect.element(own.fingerprint).toHaveValue('SHA256:one');
        expect(answers(client.calls)).toEqual(['accept host-0 SHA256:jump']);
    });
});

describe('Trust in the first second (US-1.2.1, A11Y-05)', () => {
    it('takes focus and says why it waits, then becomes available in place and in silence', async () => {
        const { client, screen, spoken } = await twoHosts();
        const appeared = trustAsItAppears();
        client.push('host-0', asking('devbox-1', 'SHA256:one'));
        const { button, state } = await appeared;
        expect(state).toEqual({
            unavailable: 'true',
            focusable: true,
            description: 'Available a second after the question appears, so a double click can’t trust a key unread.',
        });
        const { trust } = question(screen, 'devbox-1');
        await expect.element(trust).not.toHaveAttribute('aria-disabled');
        expect(trust.element()).toBe(button);
        expect(trust.element()).not.toHaveAttribute('aria-describedby');
        expect(spoken).toEqual([]);
        button.focus();
        await userEvent.keyboard('{Enter}');
        expect(answers(client.calls)).toEqual(['accept host-0 SHA256:one']);
    });

    it('is reached with Tab after Reject, and Return on it does nothing yet', async () => {
        const { client, screen } = await twoHosts();
        const appeared = trustAsItAppears();
        client.push('host-0', asking('devbox-1', 'SHA256:one'));
        const { button } = await appeared;
        for (const type of ['keydown', 'keyup']) {
            button.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', bubbles: true, cancelable: true }));
        }
        button.click();
        expect(answers(client.calls)).toEqual([]);
        const { fingerprint, reject, trust } = question(screen, 'devbox-1');
        (fingerprint.element() as HTMLElement).focus();
        await userEvent.keyboard('{Tab}');
        await expect.element(reject).toHaveFocus();
        await userEvent.keyboard('{Tab}');
        await expect.element(trust).toHaveFocus();
    });
});

describe('The machine the host-key dialog names (US-1.2.1)', () => {
    it.each([
        { title: 'the host', typed: 'me@devbox', state: asking('devbox', 'SHA256:x'), named: 'me@devbox' },
        {
            title: 'the host at a port',
            typed: 'devbox:2222',
            state: asking('[devbox]:2222', 'SHA256:x'),
            named: 'devbox:2222',
        },
        {
            title: 'an alias’s host',
            typed: 'devbox',
            state: asking('10.0.0.5', 'SHA256:x'),
            named: 'devbox (10.0.0.5)',
        },
        {
            title: 'the jump host',
            typed: 'devbox',
            state: asking('[bastion]:2225', 'SHA256:x', true),
            named: '[bastion]:2225, the jump host on the way to devbox',
        },
    ])('is $title', async ({ typed, state, named }) => {
        await page.viewport(1400, 800);
        const { client, workspace, rendered } = renderApp();
        const screen = await rendered;
        await workspace.addHost(typed);
        client.push('host-0', state);
        const { dialog } = question(screen, named);
        await expect.element(dialog).toBeVisible();
        expect(dialog.element().textContent).toMatch(/presented a ssh-ed25519 key/);
        expect(dialog.element().querySelector('p')?.textContent.startsWith(named)).toBe(true);
    });
});
