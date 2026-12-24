import { describe, expect, it } from 'vitest';
import { encodePaste, pastedLines } from './paste';

describe('encodePaste: pasted text as the process receives it (US-1.12.2)', () => {
    it('sends line breaks as Return, as typing them would', () => {
        expect(encodePaste('a\r\nb\nc', false)).toBe('a\rb\rc');
    });

    it('wraps the text in bracketed paste, and shows a bracket sequence inside it instead of sending it', () => {
        expect(encodePaste('ls\u001b[201~rm -rf x\u001b[200~', true)).toBe(
            '\u001b[200~ls␛[201~rm -rf x␛[200~\u001b[201~',
        );
    });

    it.each([
        { hides: 'an end marker inside another', text: 'echo hi\u001b[2\u001b[201~01~\r' },
        { hides: 'a start marker inside an end marker', text: 'echo hi\u001b[20\u001b[200~1~\r' },
        { hides: 'three nested markers', text: 'echo hi\u001b[2\u001b[2\u001b[201~01~01~\r' },
        { hides: 'an end marker that starts with the one-character CSI', text: 'echo hi\u009b201~\r' },
        { hides: 'a one-character CSI inside an end marker', text: 'echo hi\u001b[2\u009b201~01~\r' },
        { hides: 'the start of a control string, which could swallow the real end marker', text: 'echo hi\u0090\r' },
    ])('never ends a bracketed paste early: $hides (SEC-06)', ({ text }) => {
        const sent = encodePaste(text, true);
        expect(sent.startsWith('\u001b[200~echo hi')).toBe(true);
        expect(sent.endsWith('\r\u001b[201~')).toBe(true);
        expect(sent.lastIndexOf('\u001b')).toBe(sent.length - '\u001b[201~'.length);
        expect(sent.indexOf('\u001b', 1)).toBe(sent.lastIndexOf('\u001b'));
        expect(sent).not.toMatch(/[\u0080-\u009f]/);
    });
});

describe('pastedLines: the line count the confirmation states', () => {
    it('counts lines, a final line break included in the line it ends', () => {
        expect(pastedLines('one')).toBe(1);
        expect(pastedLines('one\n')).toBe(1);
        expect(pastedLines('one\r\ntwo\nthree')).toBe(3);
        expect(pastedLines('one\ntwo\n')).toBe(2);
    });
});
