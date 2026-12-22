import { expect, it } from 'vitest';
import { desktopStateIn } from './desktop-state';

it('takes the desktop’s state from its own message only', () => {
    const state = { highContrast: true, reducedMotion: true, magnifier: false };
    expect(desktopStateIn({ type: 'desktop', state })).toEqual(state);
    expect(desktopStateIn({ type: 'wake' })).toBeUndefined();
    expect(desktopStateIn('desktop')).toBeUndefined();
    expect(desktopStateIn(null)).toBeUndefined();
});
