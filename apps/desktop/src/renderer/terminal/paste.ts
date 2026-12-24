const BRACKETED_START = '\u001b[200~';
const BRACKETED_END = '\u001b[201~';
const LINE_BREAK = /\r\n|\r|\n/;
const ESCAPE = '\u001b';
/** The picture of Escape, which shows where one was and does nothing. */
const VISIBLE_ESCAPE = '\u241b';
/** The one-character forms of Escape and the character after it (C1), such as U+009B for `ESC [`. */
const ONE_CHARACTER_FORMS = /[\u0080-\u009f]/g;
/** How far a one-character form lies above the character that follows Escape in the other form. */
const FORM_OFFSET = 0x40;

/**
 * Pasted text as the process receives it (US-1.12.2): line breaks as Return, and wrapped in bracketed paste when
 * the program asked for it. Nothing in the text can then start an escape sequence, so it can never end the paste early
 * and have the rest taken for typing (SEC-06): each Escape arrives as its picture, which keeps it visible. Taking the
 * bracket sequences out instead would not do, as what is left around one can form another.
 */
export function encodePaste(text: string, bracketed: boolean): string {
    const typed = text.replace(/\r\n|\n/g, '\r');
    return bracketed ? `${BRACKETED_START}${withoutSequences(typed)}${BRACKETED_END}` : typed;
}

/** How many lines pasted text holds; a final line break ends the last line rather than starting another. */
export function pastedLines(text: string): number {
    const lines = text.split(LINE_BREAK);
    return lines.length > 1 && lines.at(-1) === '' ? lines.length - 1 : lines.length;
}

function withoutSequences(text: string): string {
    return text
        .replaceAll(ESCAPE, VISIBLE_ESCAPE)
        .replace(ONE_CHARACTER_FORMS, (form) => VISIBLE_ESCAPE + String.fromCharCode(form.charCodeAt(0) - FORM_OFFSET));
}
