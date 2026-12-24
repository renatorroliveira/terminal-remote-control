# A tagged PDF that Chromium prints doesn't meet PDF/UA

| Field               | Value                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Chromium's printing, and Skia, which writes the PDF                                                                                                                                                                                         |
| Affects             | Every platform; the Chromium of Playwright 1.65.0                                                                                                                                                                                           |
| Who is hurt         | Readers whose organization asks for PDF/UA. In a screen reader, links may have no description of their own                                                                                                                                  |
| Upstream            | In part, seen on 2026-12-24: [missing XMP metadata](https://issues.chromium.org/issues/419049141) and [`NonStruct` tags](https://issues.chromium.org/issues/40864325), both reported as new on 2026-12-01. We found no report of the others |
| Evidence            | veraPDF 1.28.2 on the user guide's PDF, 2026-12-24: 100 rules of PDF/UA-1 pass and 6 fail                                                                                                                                                   |
| Drop the workaround | There is none. Claim PDF/UA once veraPDF passes the guide                                                                                                                                                                                   |

## What goes wrong

`page.pdf({ tagged: true, outline: true })` writes a PDF with a tag tree, a language, an outline, and tagged headings,
lists, tables and links. veraPDF still refuses it as PDF/UA-1:

| Rule               | What fails                                                               |
| ------------------ | ------------------------------------------------------------------------ |
| 7.1-8              | The document has no XMP metadata                                         |
| 7.1-3              | Some content is neither tagged nor marked as decoration                  |
| 7.1-5              | `Strong`, a tag of PDF 2.0, isn't mapped to one that PDF/UA-1 knows      |
| 7.2-20             | A list item holds its content directly, without the `LBody` tag          |
| 7.18.1-2, 7.18.5-2 | A link has no description in its `Contents` key, only the text it covers |

## Example

1. Print any page with a list, bold text and a link: `page.pdf({ path: 'a.pdf', tagged: true, outline: true })`.
2. Run `verapdf --flavour ua1 a.pdf`.

## Our workaround

None. `tools/user-docs/pdf-checks.ts` requires what Chromium does write, so a release stops if the tags, the headings, the
title, the language or the outline go missing. We say that the PDF is tagged, not that it meets PDF/UA, and the same guide
is on the website, in the app and in the man pages.

veraPDF waits 5 seconds for each warning in a container without a network, as it looks up the computer's name: give the
container one it can resolve, with `docker run --network none --hostname localhost`.

## References

- [Making PDFs Output by Web Systems Accessible](https://dev.classmethod.jp/en/articles/accessible-pdf-generation/),
  2026-11-30, which finds the metadata, the untagged content and the links with Chromium 158 and veraPDF 1.30
