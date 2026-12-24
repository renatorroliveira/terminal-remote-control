import { type KeyboardEvent, type PointerEvent, useRef } from 'react';
import { useIntl } from 'react-intl';
import { SIDEBAR_WIDTH } from '../../shared/layout';
import { splitterMessages } from '../sessions/messages';
import styles from './SidebarSplitter.module.css';

/** What the splitter resizes and reports. */
export interface SidebarSplitterProps {
    /** The sidebar's current width in CSS pixels. */
    readonly width: number;
    /** The sidebar's element ID. */
    readonly controls: string;
    /** The width changed, while dragging or from a key. */
    readonly onResize: (width: number) => void;
    /** The user settled on a width: a key press, or the end of a drag. */
    readonly onResized: (width: number) => void;
    /** Whether the sidebar is hidden. */
    readonly collapsed: boolean;
    /** Enter hides or shows the sidebar (APG window splitter). */
    readonly onToggleCollapsed: () => void;
}

/** How far one arrow key press moves the splitter. */
const KEY_STEP = 10;

/**
 * The APG window splitter on the sidebar's right edge (US-1.6.3): drag it, or focus it and press Left or Right
 * (10 px), Home (300 px) or End (800 px); Enter hides the sidebar and shows it again. It reports the width as its
 * value and in pixels as text, or that the sidebar is hidden. It takes the pointer over 24 px (A11Y-11.3), so the width
 * changes by how far it is dragged from where it was taken, and a click leaves it.
 */
export function SidebarSplitter(props: SidebarSplitterProps) {
    const { width, controls, onResize, onResized, collapsed, onToggleCollapsed } = props;
    const intl = useIntl();
    const drag = useRef<{ readonly from: number; readonly width: number; readonly moved: boolean }>(undefined);
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.key === 'Enter' || (collapsed && event.key === 'ArrowRight')) {
            event.preventDefault();
            onToggleCollapsed();
            return;
        }
        const next = collapsed ? undefined : keyWidth(event.key, width);
        if (next !== undefined) {
            event.preventDefault();
            onResize(next);
            onResized(next);
        }
    };
    const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
        if (event.button === 0) {
            event.preventDefault();
            drag.current = { from: event.clientX, width, moved: false };
            capture(event);
        }
    };
    const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
        const { current } = drag;
        if (current !== undefined && (current.moved || event.clientX !== current.from)) {
            drag.current = { ...current, moved: true };
            onResize(clampWidth(current.width + event.clientX - current.from));
        }
    };
    const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
        const { current } = drag;
        drag.current = undefined;
        if (current?.moved === true) {
            onResized(clampWidth(current.width + event.clientX - current.from));
        }
    };
    return (
        // biome-ignore lint/a11y/useSemanticElements: an APG window splitter is a focusable separator widget, which <hr> is not.
        <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-controls={controls}
            aria-label={intl.formatMessage(splitterMessages.label)}
            aria-valuenow={width}
            aria-valuemin={SIDEBAR_WIDTH.min}
            aria-valuemax={SIDEBAR_WIDTH.max}
            aria-valuetext={intl.formatMessage(collapsed ? splitterMessages.hidden : splitterMessages.value, { width })}
            className={styles['splitter']}
            data-collapsed={collapsed ? '' : undefined}
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
        />
    );
}

/** A width inside the range the sidebar allows. */
export function clampWidth(width: number): number {
    return Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)));
}

function keyWidth(key: string, width: number): number | undefined {
    switch (key) {
        case 'ArrowLeft':
            return clampWidth(width - KEY_STEP);
        case 'ArrowRight':
            return clampWidth(width + KEY_STEP);
        case 'Home':
            return SIDEBAR_WIDTH.min;
        case 'End':
            return SIDEBAR_WIDTH.max;
        default:
            return undefined;
    }
}

function capture(event: PointerEvent<HTMLDivElement>): void {
    try {
        event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
        return;
    }
}
