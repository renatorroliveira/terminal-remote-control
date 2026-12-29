import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinAccessibilityBus, listenerFeatures, watchAccessibilitySupport } from './accessibility-support';

describe('joining the accessibility bus on Linux (A11Y-10.2, R3)', () => {
    it('asks Chromium to join it for the first window, and no longer once that is open', () => {
        const env: NodeJS.ProcessEnv = { HOME: '/home/me' };
        const joined = joinAccessibilityBus(env, 'linux');
        expect(env['ACCESSIBILITY_ENABLED']).toBe('1');
        joined();
        expect(env).toEqual({ HOME: '/home/me' });
    });

    it('leaves a choice the user made in the environment, and the other platforms, alone', () => {
        const chosen: NodeJS.ProcessEnv = { ACCESSIBILITY_ENABLED: '0' };
        joinAccessibilityBus(chosen, 'linux')();
        expect(chosen).toEqual({ ACCESSIBILITY_ENABLED: '0' });
        for (const platform of ['darwin', 'win32'] as const) {
            const env: NodeJS.ProcessEnv = {};
            joinAccessibilityBus(env, platform);
            expect(env).toEqual({});
        }
    });
});

describe('noticing assistive technology on Linux, where Electron raises no event (A11Y-10.2)', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reports each change of support within a second, once', () => {
        let enabled = false;
        const changed = vi.fn();
        const stop = watchAccessibilitySupport({ enabled: () => enabled, changed, platform: 'linux' });
        vi.advanceTimersByTime(5_000);
        expect(changed).not.toHaveBeenCalled();
        enabled = true;
        vi.advanceTimersByTime(1_000);
        expect(changed).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(5_000);
        expect(changed).toHaveBeenCalledTimes(1);
        enabled = false;
        vi.advanceTimersByTime(1_000);
        expect(changed).toHaveBeenCalledTimes(2);
        stop();
        enabled = true;
        vi.advanceTimersByTime(5_000);
        expect(changed).toHaveBeenCalledTimes(2);
    });

    it('asks for nothing on macOS and Windows, whose event reports it', () => {
        const enabled = vi.fn(() => true);
        watchAccessibilitySupport({ enabled, changed: vi.fn(), platform: 'win32' })();
        vi.advanceTimersByTime(5_000);
        expect(enabled).not.toHaveBeenCalled();
    });
});

describe('serving clients that only listen for the caret and the focus on Linux (A11Y-06.3, D-82)', () => {
    it('turns on what reports them, keeping what is on', () => {
        expect(listenerFeatures({}, 'linux', [])).toEqual(['nativeAPIs', 'webContents']);
        expect(listenerFeatures({}, 'linux', ['screenReader', 'nativeAPIs'])).toEqual([
            'screenReader',
            'nativeAPIs',
            'webContents',
        ]);
    });

    it('leaves the other platforms, and an app the user keeps off the bus, alone', () => {
        expect(listenerFeatures({ ACCESSIBILITY_ENABLED: '0' }, 'linux', [])).toBeUndefined();
        expect(listenerFeatures({}, 'darwin', [])).toBeUndefined();
        expect(listenerFeatures({}, 'win32', [])).toBeUndefined();
    });
});
