import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { electronMainPid, shortcutKeys } from '../test-platform';
import {
    type AxApp,
    axHostMissing,
    cellInPage,
    checkAnnouncements,
    checkBlankRowSelection,
    hasFocus,
    knowsKeyboardLayout,
    launchSayingHi,
    PROMPT_END,
    type Rect,
    rowLength,
    runProbe,
    selectionIn,
    skipReason,
    supportAccessibility,
} from './support/ax-app';

const PROBE = resolve(import.meta.dirname, '../../../../tools/uia-probe/target/release/uia-probe.exe');

/** A text range as the probe reports it: its text and its bounds on screen. */
interface RangeReport {
    readonly text: string;
    readonly rects: readonly Rect[];
}

interface FocusedReport {
    readonly controlType?: number;
    readonly localizedControlType?: string;
    readonly name?: string;
    readonly hasKeyboardFocus?: boolean;
    readonly textPattern?: boolean;
    readonly textPrefix?: string;
    readonly selection?: readonly RangeReport[];
    readonly caretRects?: readonly Rect[];
    readonly error?: string;
}

/** What `uia-probe announcements` heard the app ask a screen reader to say. */
interface AnnouncementReport {
    readonly announcements?: readonly { readonly text: string; readonly processing: number }[];
    readonly error?: string;
}

/**
 * The caret as a collapsed selection range, 1 pixel wide at the cursor: how UI Automation clients find it when the
 * element has no `TextPattern2`, as Chromium's text boxes have none (S9).
 */
function collapsedSelection(report: FocusedReport): RangeReport | undefined {
    const [only, ...others] = report.selection ?? [];
    return only !== undefined && others.length === 0 && only.text === '' ? only : undefined;
}

/** UI Automation's control type for an edit control, which Chromium gives a multi-line text box. */
const UIA_EDIT = 50_004;

function probe(args: readonly string[]): Promise<Record<string, unknown>> {
    return runProbe(PROBE, args);
}

/** A point of the page, in CSS pixels, in the screen pixels UI Automation uses, on the display the window is on. */
async function onScreen({ app }: AxApp, x: number, y: number): Promise<{ x: number; y: number; scale: number }> {
    const placement = await app.evaluate(({ BrowserWindow, screen }) => {
        const window = BrowserWindow.getAllWindows()[0];
        return window === undefined
            ? undefined
            : { content: window.getContentBounds(), scale: screen.getDisplayMatching(window.getBounds()).scaleFactor };
    });
    if (placement === undefined) {
        throw new Error('no window to place the point in');
    }
    const { content, scale } = placement;
    return { x: (content.x + x) * scale, y: (content.y + y) * scale, scale };
}

/** MSAA's standard roles, as `uia-probe msaa-at` reports them in `roleId` (its `role` text is localized). */
const ROLE_SYSTEM_CARET = 7;
const ROLE_SYSTEM_OUTLINEITEM = 36;
const ROLE_SYSTEM_TEXT = 42;

/** An object as `uia-probe msaa-at` reports it. */
interface MsaaObject {
    readonly roleId?: number;
    readonly name?: string;
    readonly line?: string;
    readonly ancestors?: readonly MsaaObject[];
}

/** What MSAA hit-tests at a point of the page, in CSS pixels, as NVDA's mouse tracking and JAWS' mouse echo do. */
async function msaaAt(launched: AxApp, x: number, y: number): Promise<{ readonly hit?: MsaaObject }> {
    const point = await onScreen(launched, x, y);
    return (await probe(['msaa-at', String(Math.round(point.x)), String(Math.round(point.y))])) as { hit?: MsaaObject };
}

/** A terminal cell in screen pixels, which UI Automation reports. */
async function cellOnScreen(launched: AxApp, row: number, column: number): Promise<Rect> {
    const cell = await cellInPage(launched, row, column);
    const { x, y, scale } = await onScreen(launched, cell.x, cell.y);
    return { x, y, width: cell.width * scale, height: cell.height * scale };
}

/** The app in the foreground with `hi` on its session's first row, its terminal focused. */
async function launchWithHi(): Promise<AxApp> {
    const launched = await launchSayingHi(supportAccessibility);
    const raised = await probe(['foreground', String(electronMainPid(launched.app.process().pid ?? 0))]);
    if (raised['error'] !== undefined) {
        await launched.close();
        throw new Error(String(raised['error']));
    }
    await launched.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.focus());
    await launched.terminal.focus();
    return launched;
}

const skip = skipReason('win32', axHostMissing() ?? (existsSync(PROBE) ? undefined : 'build tools/uia-probe'));

describe.skipIf(skip !== undefined)('the terminal in UI Automation and MSAA (A11Y-01, A11Y-04, A11Y-06, S9)', () => {
    let launched: AxApp;
    const pid = (): string => String(electronMainPid(launched.app.process().pid ?? 0));

    beforeAll(async () => {
        launched = await launchWithHi();
    }, 180_000);

    afterAll(() => launched?.close());

    it('is the focused, named edit control holding the terminal text, with a text pattern', async () => {
        const report = (await probe(['focused', pid(), '5000'])) as FocusedReport;
        expect(report.error).toBeUndefined();
        expect(report.controlType).toBe(UIA_EDIT);
        expect(report.hasKeyboardFocus).toBe(true);
        expect(report.name?.endsWith(`, ${launched.host}`), report.name).toBe(true);
        expect(report.textPattern).toBe(true);
        expect(report.textPrefix?.split(/\r?\n/)[0]).toBe('hi');
    });

    it('knows what the keys type, for shortcuts on any keyboard layout (A11Y-05.2)', async () => {
        expect(await knowsKeyboardLayout(launched)).toBe(true);
    });

    it('says a command’s output and what changed through UI Automation’s notifications, which NVDA hears (A11Y-02.1, A11Y-12.1)', () =>
        checkAnnouncements(launched, async (ms) => {
            const report = (await probe(['announcements', pid(), String(ms)])) as AnnouncementReport;
            expect(report.error).toBeUndefined();
            return report.announcements ?? [];
        }));

    it('reports a caret whose bounds cover the terminal cursor cell, for Magnifier (A11Y-06.2, A11Y-06.3)', async () => {
        const report = (await probe(['focused', pid(), '5000'])) as FocusedReport;
        const cell = await cellOnScreen(launched, 1, await rowLength(launched, 1));
        const [caret] = report.caretRects ?? collapsedSelection(report)?.rects ?? [];
        expect(caret?.height ?? 0, JSON.stringify(report)).toBeGreaterThan(0);
        expect(Math.abs((caret?.x ?? 0) - cell.x)).toBeLessThan(cell.width / 2 + 1);
        expect(Math.abs((caret?.y ?? 0) - cell.y)).toBeLessThan(cell.height / 2 + 1);
    });

    it('reads the line under the pointer, as Magnifier read aloud does on Ctrl+Alt+click (A11Y-06.5)', async () => {
        const cell = await cellOnScreen(launched, 0, 0);
        const report = await probe([
            'at',
            String(Math.round(cell.x + cell.width / 2)),
            String(Math.round(cell.y + cell.height / 2)),
        ]);
        expect(report['error']).toBeUndefined();
        expect(String(report['line']).trim()).toBe('hi');
    });

    it('reads the line under the pointer through MSAA and IAccessible2, as NVDA and JAWS do (A11Y-06.5)', () =>
        checkMsaaLine(launched));

    it('finds the session under the pointer through MSAA, past the window frame (A11Y-06.5)', () =>
        checkMsaaSession(launched));

    it('reports the text and caret NVDA and JAWS read, and the system caret on the cursor (A11Y-13.3)', () =>
        checkMsaaFocus(launched, pid()));

    it('exposes a word chosen with the mouse as the text pattern selection (A11Y-04.1)', async () => {
        const cell = await cellInPage(launched, 0, 0);
        await launched.window.mouse.dblclick(cell.x + cell.width / 2, cell.y + cell.height / 2);
        const report = (await probe(['focused', pid(), '5000'])) as FocusedReport;
        expect(report.selection?.map((range) => range.text)).toEqual(['hi']);
        expect(report.selection?.[0]?.rects.length ?? 0).toBeGreaterThan(0);
        const read = (await probe(['msaa-focused', pid(), '5000'])) as MsaaFocus;
        expect(read.selections, JSON.stringify(read)).toEqual(['hi']);
    });

    it('exposes what is selected to and from a blank row, and nothing after a quick click (A11Y-04.1, A11Y-04.3)', () =>
        checkBlankRowSelection(launched, async () => {
            const report = (await probe(['focused', pid(), '5000'])) as FocusedReport;
            return selectionIn(report, report.selection?.[0]?.text);
        }));

    it('gives review mode the same text, caret and line under the pointer (A11Y-03, A11Y-06.5)', async () => {
        await checkReviewMode(launched, pid());
    });
});

/** The focused object as `uia-probe msaa-focused` reports it, through MSAA, IAccessible2 and the system caret. */
interface MsaaFocus {
    readonly roleId?: number;
    readonly name?: string;
    readonly focused?: boolean;
    readonly text?: string;
    readonly caretLine?: string;
    readonly caretBounds?: readonly Rect[];
    readonly selections?: readonly string[];
    readonly windowCaret?: SystemCaret | null;
    readonly pageCaret?: SystemCaret | null;
    readonly error?: string;
}

/** The MSAA caret of a window: state 0 is a visible one. */
interface SystemCaret {
    readonly roleId: number;
    readonly state: number;
    readonly bounds: readonly Rect[];
}

/** What NVDA and JAWS read at the prompt, and the system caret magnifiers follow, on the cursor's cell. */
async function checkMsaaFocus(launched: AxApp, pid: string): Promise<void> {
    const report = (await probe(['msaa-focused', pid, '5000'])) as MsaaFocus;
    const shown = JSON.stringify(report);
    expect([report.roleId, report.focused], shown).toEqual([ROLE_SYSTEM_TEXT, true]);
    expect(report.name?.endsWith(`, ${launched.host}`), shown).toBe(true);
    expect(report.text?.split(/\r?\n/)[0], shown).toBe('hi');
    expect(report.caretLine?.trimEnd(), shown).toMatch(PROMPT_END);
    expect(report.selections, shown).toEqual([]);
    const caret = report.windowCaret ?? report.pageCaret;
    expect([caret?.roleId, caret?.state], shown).toEqual([ROLE_SYSTEM_CARET, 0]);
    const cell = await cellOnScreen(launched, 1, await rowLength(launched, 1));
    const [bounds] = caret?.bounds ?? [];
    expect(bounds?.height ?? 0, shown).toBeGreaterThan(0);
    expect(Math.abs((bounds?.x ?? 0) - cell.x), shown).toBeLessThan(cell.width / 2 + 1);
    expect(Math.abs((bounds?.y ?? 0) - cell.y), shown).toBeLessThan(cell.height / 2 + 1);
}

/**
 * MSAA's hit test at the terminal's first cell, which holds `hi`, lands in the terminal, on its text box or on a text
 * inside it, and IAccessible2's text there reads that line.
 */
async function checkMsaaLine(launched: AxApp): Promise<void> {
    const cell = await cellInPage(launched, 0, 0);
    const report = await msaaAt(launched, cell.x + cell.width / 2, cell.y + cell.height / 2);
    const chain = [report.hit, ...(report.hit?.ancestors ?? [])];
    expect(
        chain.map((object) => object?.roleId),
        JSON.stringify(report),
    ).toContain(ROLE_SYSTEM_TEXT);
    expect(report.hit?.line?.trim(), JSON.stringify(report)).toBe('hi');
}

/**
 * MSAA's hit test at the first session row lands on that row or inside it, not on the window's frame, where Electron
 * 30 and later stopped it (A11Y-13.4).
 */
async function checkMsaaSession(launched: AxApp): Promise<void> {
    const row = await launched.window.locator('[role="treeitem"][data-session-key]').first().boundingBox();
    if (row === null) {
        throw new Error('no session row to point at');
    }
    const report = await msaaAt(launched, row.x + row.width / 2, row.y + row.height / 2);
    const chain = [report.hit, ...(report.hit?.ancestors ?? [])];
    expect(
        chain.map((object) => object?.roleId),
        JSON.stringify(report),
    ).toContain(ROLE_SYSTEM_OUTLINEITEM);
}

/** Opens review mode on the `hi` session, checks what UI Automation reports for it, then closes it again. */
async function checkReviewMode(launched: AxApp, pid: string): Promise<void> {
    const { window } = launched;
    await window.keyboard.press(shortcutKeys('review.toggle'));
    const review = window.getByRole('textbox', { name: /^Review / });
    await expect.poll(() => hasFocus(review)).toBe(true);
    const report = (await probe(['focused', pid, '5000'])) as FocusedReport;
    expect(report.controlType, JSON.stringify(report)).toBe(UIA_EDIT);
    expect(report.textPrefix?.split(/\r?\n/)[0]).toBe('hi');
    expect(collapsedSelection(report)?.rects.length ?? 0).toBeGreaterThan(0);
    const line = await review.evaluate((field) => {
        const box = field.getBoundingClientRect();
        return { x: box.left + 4, y: box.top + Number.parseFloat(getComputedStyle(field).lineHeight) / 2 };
    });
    const read = (await probe(['msaa-focused', pid, '5000'])) as MsaaFocus;
    expect(read.text?.split(/\r?\n/)[0], JSON.stringify(read)).toBe('hi');
    await window.mouse.move(line.x, line.y);
    // Chromium answers a hit test with the last one's result until the page has answered the new one.
    const pointed = async (): Promise<string | undefined> => {
        const { hit } = await msaaAt(launched, line.x, line.y);
        return hit?.line?.trim() ?? JSON.stringify(hit);
    };
    await expect.poll(pointed, { timeout: 5_000 }).toBe('hi');
    const { x, y } = await onScreen(launched, line.x, line.y);
    const point = await probe(['at', String(Math.round(x)), String(Math.round(y))]);
    expect(String(point['line']).trim(), JSON.stringify(point)).toBe('hi');
    await window.keyboard.press('Escape');
}
