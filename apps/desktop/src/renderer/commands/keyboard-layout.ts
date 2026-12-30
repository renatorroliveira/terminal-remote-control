import { type Chord, chordFromKey, type KeyInput, type LayoutMap } from '../../shared/keymap';

/** The part of the Keyboard Map API used here, which TypeScript's DOM library lacks. */
interface LayoutSource {
    getLayoutMap(): Promise<LayoutMap>;
}

/** Keys pressed before a shortcut's own, when the layout is looked up, so that it is current by then. */
const MODIFIERS: ReadonlySet<string> = new Set(['Control', 'Alt', 'Meta']);

/** The keyboard this window's keys come from; what each key types by itself, as last looked up. */
let layout: LayoutMap | undefined;

/** The chord a key press makes on the user's keyboard layout (docs/design/keymap.md, rule 8). */
export function pressedChord(event: KeyInput): Chord | undefined {
    return chordFromKey(event, layout);
}

/**
 * Keeps {@link pressedChord} on the layout in use: nothing tells a page that the user switched it, so it is looked up
 * when the window gets the focus and at each press of a modifier key. Returns the stopper.
 */
export function watchKeyboardLayout(
    view: Window,
    source: LayoutSource | undefined = (view.navigator as { readonly keyboard?: LayoutSource }).keyboard,
): () => void {
    const look = (): void => {
        source?.getLayoutMap().then(
            (found) => {
                layout = found;
            },
            () => undefined,
        );
    };
    const onKeyDown = (event: KeyboardEvent): void => {
        if (MODIFIERS.has(event.key) && !event.repeat) {
            look();
        }
    };
    look();
    view.addEventListener('focus', look);
    view.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
        view.removeEventListener('focus', look);
        view.removeEventListener('keydown', onKeyDown, { capture: true });
        layout = undefined;
    };
}
