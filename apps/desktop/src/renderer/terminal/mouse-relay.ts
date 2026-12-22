/** What a program that takes the mouse needs to get: xterm listens for these on its own elements. */
const RELAYED = ['mousedown', 'mouseup', 'mousemove', 'mouseleave', 'click', 'dblclick', 'auxclick', 'wheel'] as const;
/** A secondary click's button, which a menu asked for with the keyboard does not have. */
const SECONDARY = 2;

/** The text surface, and the terminal below it that a program may take the mouse in. */
export interface MouseRelayOptions {
    readonly surface: HTMLElement;
    /** Whether a program takes the mouse now. */
    readonly active: () => boolean;
    /** The element of xterm's that gets the events. */
    readonly target: () => HTMLElement | null;
}

/**
 * Passes the mouse on to xterm while a program takes it. The text surface stays on top all the while, so what lies
 * under the pointer is the terminal's text for assistive technology as well: with `pointer-events: none`, which would
 * send the events through by itself, hit tests found only the bare canvas (A11Y-06.5, A11Y-13.2). Listen before
 * anything else on the surface that takes the mouse, which then gets none of it.
 */
export function relayMouse({ surface, active, target }: MouseRelayOptions): () => void {
    const relay = (event: MouseEvent): void => {
        const element = target();
        if (!active() || element === null) {
            return;
        }
        event.stopImmediatePropagation();
        // Keeps the press from moving the caret, and the wheel from scrolling; the release must stay, as it pastes.
        if (event.type === 'mousedown' || event.type === 'wheel') {
            event.preventDefault();
        }
        element.dispatchEvent(
            event instanceof WheelEvent ? new WheelEvent(event.type, event) : new MouseEvent(event.type, event),
        );
    };
    const keep = (event: Event): void => {
        if (active()) {
            event.stopImmediatePropagation();
        }
    };
    const onContextMenu = (event: MouseEvent): void => {
        if (active() && event.button === SECONDARY && !event.shiftKey) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    };
    const capture = { capture: true, passive: false };
    for (const type of RELAYED) {
        surface.addEventListener(type, relay, capture);
    }
    surface.addEventListener('pointerdown', keep, capture);
    surface.addEventListener('contextmenu', onContextMenu, capture);
    return () => {
        for (const type of RELAYED) {
            surface.removeEventListener(type, relay, capture);
        }
        surface.removeEventListener('pointerdown', keep, capture);
        surface.removeEventListener('contextmenu', onContextMenu, capture);
    };
}
