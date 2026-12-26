import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(resolve(import.meta.dirname, '../../website/assets/css/tokens.css'), 'utf8');
/** The text and the ground of each pair, and the least contrast: 7 for text (AAA), 3 for borders and the focus ring. */
const PAIRS = [
    ['text-primary', 'surface', 7],
    ['text-secondary', 'surface', 7],
    ['accent-text', 'surface', 7],
    ['focus', 'surface', 7],
    ['text-primary', 'code-surface', 7],
    ['accent-text', 'code-surface', 7],
    ['focus', 'code-surface', 3],
    ['button-text', 'button', 7],
    ['text-primary', 'selection', 7],
    ['boundary', 'surface', 3],
] as const;

type Tokens = Readonly<Record<string, string>>;

/** The colors one block of the stylesheet sets, over those it starts from. */
function tokens(condition: string, base: Tokens): Tokens {
    const block = condition === '' ? CSS : (CSS.split(`@media ${condition} {`)[1] ?? '');
    const rules = block.slice(0, block.indexOf('}'));
    return {
        ...base,
        ...Object.fromEntries([...rules.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]])),
    };
}

function luminance(color: string): number {
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
        const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
    const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
}

const dark = tokens('', {});
const light = tokens('(prefers-color-scheme: light)', dark);
const THEMES: Readonly<Record<string, Tokens>> = {
    dark,
    light,
    'dark with more contrast': tokens('(prefers-contrast: more)', dark),
    'light with more contrast': tokens('(prefers-contrast: more) and (prefers-color-scheme: light)', light),
};

describe('the website’s colors (US-8.1.2, A11Y-07)', () => {
    it.each(Object.entries(THEMES))('keep their contrast in %s', (_name, theme) => {
        const low = PAIRS.map(([text, ground, least]) => ({
            pair: `${text} on ${ground}`,
            ratio: contrast(theme[text] ?? '', theme[ground] ?? ''),
            least,
        })).filter(({ ratio, least }) => !(ratio >= least));
        expect(low).toEqual([]);
    });
});
