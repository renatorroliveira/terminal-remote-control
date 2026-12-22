type TextControl = HTMLInputElement | HTMLTextAreaElement;

interface Snapshot {
    readonly value: string;
    readonly start: number | null;
    readonly end: number | null;
}

const kept = new WeakSet<TextControl>();

/**
 * Makes a text field read-only while the arrow keys still move its caret and select, and a ref to give such a field.
 * Before Chromium 157, a field with `readonly` ignores those keys and shows no caret (https://crbug.com/40801366), so
 * only a mouse or a screen reader's own commands could read it (A11Y-03, WCAG 2.1.1). Here the field is editable to Chromium and read-only to
 * assistive technology, and every edit is refused; what cannot be, an input method's composition, is put back.
 * Drop this with Electron 46, the first to have the fix (docs/known-issues).
 */
export function keepReadOnly(field: TextControl | null): void {
    if (field === null || kept.has(field)) {
        return;
    }
    kept.add(field);
    field.readOnly = false;
    field.setAttribute('aria-readonly', 'true');
    let before = snapshotOf(field);
    field.addEventListener('beforeinput', (event) => {
        before = snapshotOf(field);
        event.preventDefault();
    });
    field.addEventListener('input', () => {
        field.value = before.value;
        field.setSelectionRange(before.start, before.end);
    });
}

function snapshotOf(field: TextControl): Snapshot {
    return { value: field.value, start: field.selectionStart, end: field.selectionEnd };
}
