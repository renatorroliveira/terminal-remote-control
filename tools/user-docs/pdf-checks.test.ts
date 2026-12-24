import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pdfProblems } from './pdf-checks';

const TAGS =
    '<< /Title (Guide) /Producer (Skia) >> /StructTreeRoot 1 0 R /MarkInfo << /Marked true >> /Lang (en) /Outlines 2 0 R';
const ELEMENTS = '<< /S /H1 >> << /S /TH >> << /S /LI >>';

describe('pdfProblems: what an accessible PDF needs (P-154)', () => {
    it('finds nothing wrong with a tagged PDF, whose objects may be compressed', () => {
        const packed = deflateSync(Buffer.from(ELEMENTS)).toString('latin1');
        const pdf = `%PDF-1.7 ${TAGS} << /Type /ObjStm >>\nstream\n${packed}\nendstream`;
        expect(pdfProblems(Buffer.from(pdf, 'latin1'))).toEqual([]);
        expect(pdfProblems(Buffer.from(`%PDF-1.7 ${TAGS} ${ELEMENTS}`, 'latin1'))).toEqual([]);
    });

    it('names what is missing', () => {
        const untagged = pdfProblems(Buffer.from('%PDF-1.7 /Outlines 2 0 R', 'latin1'));
        expect(untagged).toContain('it lacks a tag tree');
        expect(untagged).toContain('it lacks the guide’s language');
        expect(untagged).toContain('it lacks a title in its metadata');
        expect(untagged).not.toContain('it lacks an outline');
        const other = `%PDF-1.7 ${TAGS.replace('(en)', '(en-US)').replace('/Title (Guide)', '')} ${ELEMENTS} << /Title (Hosts) >>`;
        expect(pdfProblems(Buffer.from(other, 'latin1'))).toEqual([
            'it lacks the guide’s language',
            'it lacks a title in its metadata',
        ]);
    });
});
