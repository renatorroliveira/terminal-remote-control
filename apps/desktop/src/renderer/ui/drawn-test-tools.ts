import Color from 'colorjs.io';
import { onTestFinished } from 'vitest';
import { cdp, page } from 'vitest/browser';

/** The least contrast a control's state or edge may have (WCAG 1.4.11). */
export const NON_TEXT_CONTRAST = 3;

/** A color as drawn, in the RGB channels' own 0 to 255. */
export type DrawnColor = readonly [red: number, green: number, blue: number];

/**
 * Draws the page as a Windows contrast theme does, until the test ends: Chromium replaces every color the app chose
 * with one of the theme's (A11Y-07.3).
 */
export async function showContrastTheme(): Promise<void> {
    const session = cdp() as unknown as { send(method: string, params: object): Promise<unknown> };
    const emulate = (value: string) =>
        session.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value }] });
    await emulate('active');
    onTestFinished(async () => void (await emulate('none')));
}

/** The color drawn at a point of `element`, in CSS pixels from its top left corner; half its height down by default. */
export async function drawnAt(element: Element, x: number, y?: number): Promise<DrawnColor> {
    const image = new Image();
    // Of the whole page, as the tools can't find an element whose ID holds a slash, as a session's does.
    const root = document.documentElement;
    image.src = `data:image/png;base64,${await page.screenshot({ element: root, save: false })}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0);
    const box = element.getBoundingClientRect();
    const scale = image.width / root.getBoundingClientRect().width;
    const at = [box.left + x, box.top + (y ?? box.height / 2)].map((offset) => Math.floor(offset * scale));
    const [red = 0, green = 0, blue = 0] = context?.getImageData(at[0] ?? 0, at[1] ?? 0, 1, 1).data ?? [];
    return [red, green, blue];
}

/** The WCAG contrast between two drawn colors. */
export function contrastBetween(left: DrawnColor, right: DrawnColor): number {
    return color(left).contrastWCAG21(color(right));
}

function color(channels: DrawnColor): Color {
    const [red, green, blue] = channels;
    return new Color('srgb', [red / 255, green / 255, blue / 255]);
}
