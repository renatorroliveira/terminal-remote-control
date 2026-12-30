import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { shortcutKeys } from '../test-platform';
import {
    type AxApp,
    axHostMissing,
    boxOf,
    cellInPage,
    checkBlankRowSelection,
    hasFocus,
    knowsKeyboardLayout,
    launchSayingHi,
    middle,
    type Rect,
    rowLength,
    runProbe,
    selectionIn,
    skipReason,
    supportAccessibility,
} from './support/ax-app';

const run = promisify(execFile);
const PROBE = resolve(import.meta.dirname, '../../../../tools/ax-probe/.build/release/ax-probe');

interface FocusedReport {
    readonly AXRole?: string;
    readonly AXTitle?: string;
    readonly AXDescription?: string;
    readonly AXFocused?: boolean;
    readonly AXValuePrefix?: string;
    readonly AXSelectedTextRange?: { readonly location: number; readonly length: number };
    readonly AXSelectedText?: string;
    readonly AXBoundsForTextMarkerRange?: Rect;
    readonly error?: string;
}

/** The element under a point, what VoiceOver's mouse tracking and Hover Text read. */
interface PointReport {
    readonly AXRole?: string;
    readonly AXTitle?: string;
    readonly AXDescription?: string;
    readonly AXValue?: string;
    readonly line?: string;
    readonly ancestors?: readonly string[];
    readonly error?: string;
}

async function trusted(): Promise<boolean> {
    return run(PROBE, ['trusted']).then(
        () => true,
        () => false,
    );
}

function focused({ app }: AxApp): Promise<FocusedReport> {
    return runProbe(PROBE, ['focused', String(app.process().pid), '3000']);
}

/** A rectangle of the page on the screen, in the points the AX API uses. */
async function onScreen({ app }: AxApp, rect: Rect): Promise<Rect> {
    const content = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentBounds());
    if (content === undefined) {
        throw new Error('no window to place the rectangle in');
    }
    return { ...rect, x: content.x + rect.x, y: content.y + rect.y };
}

async function under(launched: AxApp, rect: Rect): Promise<PointReport> {
    const { x, y } = middle(await onScreen(launched, rect));
    return runProbe(PROBE, ['at', String(launched.app.process().pid), String(x), String(y)]);
}

/**
 * The line under the point, which each row is by itself: where the app answers no text marker for a position, as with
 * Electron 45, the text of the element there.
 */
function textUnderPointer({ line, AXRole, AXValue }: PointReport): string | undefined {
    return (line ?? (AXRole === 'AXStaticText' ? AXValue : undefined))?.trim();
}

const skip = skipReason(
    'darwin',
    axHostMissing() ?? ((await trusted()) ? undefined : 'grant the Accessibility permission'),
);

describe.skipIf(skip !== undefined)('the terminal in the macOS accessibility tree (A11Y-01, A11Y-04, A11Y-06)', () => {
    let launched: AxApp;

    beforeAll(async () => {
        launched = await launchSayingHi(supportAccessibility);
        await launched.app.evaluate(({ app, BrowserWindow }) => {
            app.focus({ steal: true });
            BrowserWindow.getAllWindows()[0]?.focus();
        });
    }, 180_000);

    afterAll(() => launched?.close());

    it('is the focused, named text area holding the terminal text', async () => {
        const report = await focused(launched);
        expect(report.error).toBeUndefined();
        expect(report.AXRole).toBe('AXTextArea');
        expect(report.AXFocused).toBe(true);
        const names = [report.AXTitle, report.AXDescription];
        expect(
            names.some((name) => name?.endsWith(`, ${launched.host}`) === true),
            JSON.stringify(names),
        ).toBe(true);
        expect(report.AXValuePrefix?.split('\n')[0]).toBe('hi');
    });

    it('knows what the keys type, for shortcuts on any keyboard layout (A11Y-05.2)', async () => {
        expect(await knowsKeyboardLayout(launched)).toBe(true);
    });

    it('reports a collapsed caret whose bounds cover the terminal cursor cell, for Zoom (A11Y-06.3)', async () => {
        const report = await focused(launched);
        const cell = await onScreen(launched, await cellInPage(launched, 1, await rowLength(launched, 1)));
        expect(report.AXSelectedTextRange?.length).toBe(0);
        const bounds = report.AXBoundsForTextMarkerRange;
        expect(bounds?.height).toBeGreaterThan(0);
        expect(Math.abs((bounds?.x ?? 0) - cell.x)).toBeLessThan(cell.width / 2);
        expect(Math.abs((bounds?.y ?? 0) - cell.y)).toBeLessThan(cell.height / 2);
    });

    it('reads the line under the pointer, as VoiceOver’s mouse tracking does (A11Y-06.5, A11Y-13.2)', async () => {
        const report = await under(launched, await cellInPage(launched, 0, 0));
        expect([report.AXRole, ...(report.ancestors ?? [])], JSON.stringify(report)).toContain('AXTextArea');
        expect(textUnderPointer(report), JSON.stringify(report)).toBe('hi');
    });

    it('finds the session under the pointer (A11Y-06.5)', async () => {
        const row = launched.window.locator('[role="treeitem"][data-session-key]').first();
        const report = await under(launched, await boxOf(row));
        expect([report.AXRole, ...(report.ancestors ?? [])], JSON.stringify(report)).toContain('AXRow');
    });

    it('exposes a word chosen with the mouse as the selected text (A11Y-04.1)', async () => {
        const { x, y } = middle(await cellInPage(launched, 0, 0));
        await launched.window.mouse.dblclick(x, y);
        await expect.poll(async () => (await focused(launched)).AXSelectedText).toBe('hi');
        await launched.terminal.focus();
    });

    it('exposes what is selected to and from a blank row, and nothing after a quick click (A11Y-04.1, A11Y-04.3)', () =>
        checkBlankRowSelection(launched, async () => {
            const report = await focused(launched);
            return selectionIn(report, report.AXSelectedText);
        }));

    it('gives review mode the same text, a caret, and the line under the pointer (A11Y-03, A11Y-13.2)', async () => {
        await launched.window.keyboard.press(shortcutKeys('review.toggle'));
        const review = launched.window.getByRole('textbox', { name: /^Review / });
        await expect.poll(() => hasFocus(review)).toBe(true);
        const report = await focused(launched);
        expect(report.AXValuePrefix?.split('\n')[0], JSON.stringify(report)).toBe('hi');
        expect(report.AXBoundsForTextMarkerRange?.height ?? 0, JSON.stringify(report)).toBeGreaterThan(0);
        const field = await boxOf(review);
        const first = await under(launched, { x: field.x + 2, y: field.y + 2, width: 6, height: 14 });
        expect(textUnderPointer(first), JSON.stringify(first)).toBe('hi');
        await launched.window.keyboard.press('Escape');
    });
});
