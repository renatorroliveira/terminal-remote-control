/** The sections of the user guide the app opens directly (A11Y-10.4). */
export const GUIDE_SECTION_NAMES = ['voiceover', 'windows-screen-readers', 'orca'] as const;

/** A section of the user guide the app opens directly. */
export type GuideSection = (typeof GUIDE_SECTION_NAMES)[number];

/** Each section's heading id in the guide: a page's own name, or its name and the heading's in it (P-151). */
export const GUIDE_SECTIONS: Readonly<Record<GuideSection, string>> = {
    voiceover: 'voiceover',
    'windows-screen-readers': 'how-to-find-your-page',
    orca: 'orca',
};
