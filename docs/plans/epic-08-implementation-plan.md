# Epic 8 implementation plan: general availability

| Field  | Value                                                                                                           |
| ------ | --------------------------------------------------------------------------------------------------------------- |
| Status | Only US-8.1, the website, is planned and in progress; US-8.2 to US-8.5 are parked until the owner picks them up |
| Owner  | Renato Oliveira                                                                                                 |
| Scope  | PRD §9.8, US-8.1 as the owner extended it on 2026-12-24                                                         |
| Inputs | [PRD.md](../PRD.md) v0.24, [TECH_STACK.md](../TECH_STACK.md) v1.17, v0.10.1, the owner's personal page          |

## 1. Context

The owner asked on 2026-12-24 for the product's website ahead of the rest of E8: a home page, a Downloads page and the
whole user guide, in the layout and colors of the owner's personal page, built with Hugo and served by GitHub Pages. The
guide must also reach Linux users as man pages, and every release must offer it as a PDF.

What exists: one guide, `USER_GUIDE.md`, written for macOS first with a chapter each for Windows and Linux, and rendered
into the app by `tools/user-docs` (D-41); a release workflow that publishes packages and their checksums (D-42).

## 2. Decisions

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P-151 | **Owner, 2026-12-24.** The website is in `website/`: Home, Downloads, and the user guide with a page for each way of using the app. Its layout, dark colors and fonts are those of the owner's personal page, ported to Hugo, as that page is a React site. Light colors are those of the app's light theme, and the visitor's system chooses. The guide's pages replace `USER_GUIDE.md` and are the one source of all its forms (D-81). English only. Every build compares each page as Hugo renders it with what the converter makes of it (`check-guide.ts`), as Hugo reads more of Markdown. |
| P-152 | Hugo is pinned by version and SHA-256 (D-80). The latest release's version, files and checksums are read from GitHub when the site is built, and the checksums must match GitHub's digests, so a visitor's browser asks no other site for anything. The job that builds the site installs no dependency; another, which runs axe in Chromium, checks what it built. A release starts a build of its own, as the pushes it makes start no workflow (P-157).                                                                                                                                       |
| P-153 | The Linux packages and the ebuild install the guide as man pages: `terminal-remote-control-desktop(1)` for the command, `terminal-remote-control(7)` with the list, and one page of section 7 per page of the guide. They are made while packaging, so they carry the version. Tables become lists, which wrap at any width and read in order. Each release also has them as a zip.                                                                                                                                                                                                              |
| P-154 | Each release has the whole guide as a PDF, printed by Playwright's Chromium with its tags, outline and language, which `pdf-checks.ts` requires. It does not meet PDF/UA-1: veraPDF 1.28.2 passes 100 of its rules and fails 6, all in what Chromium writes (`docs/known-issues/chromium/printed-pdf-not-pdf-ua.md`), so we claim no conformance.                                                                                                                                                                                                                                                |
| P-155 | **Owner, 2026-12-24.** The how-to pages cover tools that no person has tried with the app yet, and each says what was tried by hand and what only automated checks cover.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P-156 | The address is `https://renatorroliveira.github.io/terminal-remote-control/` until the owner decides on a domain. It is one line of `website/hugo.toml`, and a domain is set in the repository's Pages settings. A `robots.txt` in a project's folder is not read by search engines, so until then the sitemap is submitted to them by hand.                                                                                                                                                                                                                                                     |
| P-157 | **Owner, 2026-12-30.** Only a release publishes the website, not each push to `main` as until 0.10.2, so it describes what people can download: the workflow gets the release's tag. Pushes to `main` and pull requests still build and check it. Someone can run the workflow on `main` by hand for a correction that cannot wait; that publishes what `main` has, so the guide keeps naming the version of what no release has yet.                                                                                                                                                            |

## 3. Stories

**ST-112 The guide as pages** (P-151, P-155)

- `website/content/guide`: the reference pages, merged for the three systems, and the how-to pages; the converter as a
  parser with an HTML writer; the in-app guide and the shortcut tables from them.

**ST-113 The website** (P-151, P-152)

- Hugo templates and styles; the Downloads page and the button for the visitor's system; tags for search engines and
  social networks; `check-site.ts` and `check-browser.ts`; `website.yml`.

**ST-114 Man pages and PDF** (P-153, P-154)

- The man writer and the PDF; the packages, the ebuild and their checks; the two release files.

**ST-115 Reviews and publication**

- Audits of the guide against the code and the vendors' documentation, and a code review, until no critical or high
  finding; the owner's look at the site; GitHub Pages turned on; the first publication.

## 4. Status

| Story  | Status                                    | Commit                             |
| ------ | ----------------------------------------- | ---------------------------------- |
| ST-112 | Done                                      | d709392, e94b2a3, 7ecb4a3, b6494e9 |
| ST-113 | Done                                      | 9b4ca99, ca1803b, 1fd4c7e, 5badc1d |
| ST-114 | Done; first released with 0.10.2          | 6812669                            |
| ST-115 | Done; the site is public since 2026-12-24 | 5badc1d                            |

Found on the way: the guide always said that TRC connects to a host as soon as it is added. It does not: the host waits
as "Not connected" until its Connect button is pressed, and nothing is announced when it is added. The guide now says so.
Whether adding a host should connect it is open for the owner.
