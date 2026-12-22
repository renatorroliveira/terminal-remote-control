import { describe, expect, it } from 'vitest';
import { colorWindowControls, windowFrameOptions } from './window-frame';

describe('the window frame (A11Y-13.4, S10)', () => {
    it('starts the page at the window’s top edge on Linux only', () => {
        expect(windowFrameOptions('linux')).toEqual({ titleBarStyle: 'hidden', titleBarOverlay: { height: 36 } });
        expect(windowFrameOptions('darwin')).toEqual({});
        expect(windowFrameOptions('win32')).toEqual({});
    });

    it('gives the window buttons the theme’s colors, unless the window is gone', () => {
        const set: unknown[] = [];
        const window = { setTitleBarOverlay: (options: unknown) => void set.push(options), isDestroyed: () => false };
        const colors = { color: '#000000', symbolColor: '#ffffff' };
        colorWindowControls(window, colors, 'linux');
        colorWindowControls(window, colors, 'win32');
        colorWindowControls({ ...window, isDestroyed: () => true }, colors, 'linux');
        colorWindowControls(undefined, colors, 'linux');
        expect(set).toEqual([{ ...colors, height: 36 }]);
    });
});
