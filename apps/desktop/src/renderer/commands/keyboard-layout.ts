import {
    type Chord,
    chordFromKey,
    type KeyInput,
    type LayoutMap,
    type TypedScript,
    typedScript,
    usKeyAt,
} from '../../shared/keymap';

/** The part of the Keyboard Map API used here, which TypeScript's DOM library lacks. */
interface LayoutSource {
    getLayoutMap(): Promise<LayoutMap>;
}

/** Keys pressed before a shortcut's own, when the layout is looked up, so that it is current by then. */
const MODIFIERS: ReadonlySet<string> = new Set(['Control', 'Alt', 'Meta']);
/**
 * Keys that may switch the layout when they are released with no other key pressed: two of them together, one that does
 * alone, or one with a key that the system kept.
 */
const HELD: ReadonlySet<string> = new Set([...MODIFIERS, 'Shift', 'AltGraph']);

/** The keyboard this window's keys come from; what each key types by itself, as last looked up. */
let layout: LayoutMap | undefined;
/** The script of the last letter typed, until someone who types two may have switched. */
let script: TypedScript | undefined;
/** Whether the user has typed another script than Latin in this window. */
let typesOther = false;
/** Whether the user has typed a Latin letter where the system has another: on a second layout with Latin letters. */
let typesElsewhere = false;
/** Keys that switch the layout by themselves: Caps Lock where the user chose it, and X11's, as they are named there. */
const SWITCHES: ReadonlySet<string> = new Set([
    'CapsLock',
    'GroupNext',
    'GroupPrevious',
    'GroupFirst',
    'GroupLast',
    'ModeChange',
]);

/** The chord a key press makes on the user's keyboard layout (docs/design/keymap.md, rule 8). */
export function pressedChord(event: KeyInput): Chord | undefined {
    return chordFromKey(event, layout, scriptInUse(event));
}

/**
 * Which script the layout in use types, as far as a key press and those before it tell. The system cannot: its map is of
 * a layout with Latin letters while another script is in use, and on Linux of the user's first such layout even while a
 * second is (docs/known-issues/chromium/linux-layout-map-of-first-layout.md). So a key that types something else than
 * the map has there is of another script, or of a second layout with Latin letters if the user has typed on one.
 */
export function scriptInUse(event: KeyInput): TypedScript | undefined {
    if (script === 'other' || (script === 'latin' && typesElsewhere)) {
        return script;
    }
    return isAsTold(event) ? 'latin' : undefined;
}

/**
 * Whether a key types what the map has there. The map does not tell what it types with Shift, but that is no mark where
 * the map has a letter, and on a US keyboard it is what the US key in its place gives anyway.
 */
function isAsTold({ code, key, shiftKey }: KeyInput): boolean {
    const told = layout?.get(code);
    if (layout === undefined || told === undefined) {
        // Such as the key of / on a Brazilian keyboard, beside a US layout.
        return usKeyAt(code) === undefined;
    }
    return shiftKey ? !/^[a-z]$/.test(told) && !isUs(layout) : told === key;
}

function isUs(map: LayoutMap): boolean {
    return [...map].every(([code, types]) => types === (usKeyAt(code)?.toLowerCase() ?? types));
}

/** The ASCII mark that a key of the user's Latin layout types without Shift, as the system tells. */
export function unshiftedMark({ code }: KeyInput): string | undefined {
    const told = layout?.get(code) ?? '';
    return /^[!-/:-@[-`{-~]$/.test(told) ? told : undefined;
}

/** Takes what a key press tells of the script in use. */
function learn(event: KeyboardEvent): void {
    const typed = typedScript(event);
    script = typed ?? script;
    typesOther ||= typed === 'other';
    typesElsewhere ||= typed === 'latin' && isElsewhere(event);
}

/** Whether a key types something else than the map has there; it does not tell of letters typed with Shift or AltGr. */
function isElsewhere(event: KeyboardEvent): boolean {
    const told = layout?.get(event.code);
    const plain = !event.shiftKey && !event.getModifierState('AltGraph');
    return plain && told !== undefined && told !== event.key;
}

/** The user may have switched the layout, which only someone who types two scripts does from one to the other. */
function forget(): void {
    script = typesOther ? undefined : script;
}

/** Whether a key press switches the layout, or may: the Windows, Super or Command key, and Control with Space. */
function switchesLayout({ key, ctrlKey }: KeyboardEvent): boolean {
    return key === 'Meta' || SWITCHES.has(key) || (key === ' ' && ctrlKey);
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
    let heldAlone = false;
    const onKeyDown = (event: KeyboardEvent): void => {
        learn(event);
        heldAlone = HELD.has(event.key);
        if (switchesLayout(event)) {
            forget();
        }
        if (MODIFIERS.has(event.key) && !event.repeat) {
            look();
        }
    };
    const onKeyUp = (event: KeyboardEvent): void => {
        if (heldAlone && HELD.has(event.key)) {
            forget();
            heldAlone = false;
        }
    };
    const onFocus = (): void => {
        forget();
        look();
    };
    look();
    view.addEventListener('focus', onFocus);
    view.addEventListener('keydown', onKeyDown, { capture: true });
    view.addEventListener('keyup', onKeyUp, { capture: true });
    return () => {
        view.removeEventListener('focus', onFocus);
        view.removeEventListener('keydown', onKeyDown, { capture: true });
        view.removeEventListener('keyup', onKeyUp, { capture: true });
        layout = undefined;
        script = undefined;
        typesOther = false;
        typesElsewhere = false;
    };
}
