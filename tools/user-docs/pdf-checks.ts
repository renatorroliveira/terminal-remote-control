import { inflateSync } from 'node:zlib';

/** What a reader's assistive technology needs in the PDF, and the mark that shows it is there. */
const NEEDED: Readonly<Record<string, RegExp>> = {
    'a tag tree': /\/StructTreeRoot\b/,
    'its marked content declared': /\/Marked\s+true/,
    // Chromium writes the browser's own language, en-US, for a page that names none.
    'the guide’s language': /\/Lang\s*\(en\)/,
    'an outline': /\/Outlines\b/,
    'a title in its metadata': /<<(?:(?!>>)[\s\S])*\/Title\s*[(<](?:(?!>>)[\s\S])*\/Producer\b/,
    'tagged headings': /\/S\s*\/H1\b/,
    'tagged table headers': /\/S\s*\/TH\b/,
    'tagged lists': /\/S\s*\/LI\b/,
};

/** What an accessible PDF needs and `pdf` lacks; none means it may ship. */
export function pdfProblems(pdf: Buffer): readonly string[] {
    const text = pdfObjects(pdf);
    return Object.entries(NEEDED)
        .filter(([, mark]) => !mark.test(text))
        .map(([what]) => `it lacks ${what}`);
}

/** The PDF's objects as text, those in compressed object streams included. */
function pdfObjects(pdf: Buffer): string {
    const text = pdf.toString('latin1');
    const streams = [...text.matchAll(/\/ObjStm\b[\s\S]*?stream\r?\n/g)].map((match) => {
        const start = match.index + match[0].length;
        try {
            return inflateSync(pdf.subarray(start, text.indexOf('endstream', start))).toString('latin1');
        } catch {
            return '';
        }
    });
    return [text, ...streams].join('\n');
}
