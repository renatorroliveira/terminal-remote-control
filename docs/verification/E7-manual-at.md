# E7 manual accessibility passes (PRD §11.3)

The owner runs these passes on a Linux release candidate. They cover what 0.9.0 adds: the Linux app (US-7.1), This
computer on Linux (US-7.2), and the shell menus and renaming on every desktop (US-7.3). The passes of `E1-manual-at.md`
to `E6-manual-at.md` describe the features E7 did not change. Each pass lists what to do and what must happen; mark it
**Pass** or **Fail** with a note. A failure is a high-severity accessibility defect unless it is cosmetic (§11.6).

**As P-123 records:** the automated checks gate 0.9.0, and these passes run before 1.0.0. **No one has run any of them
yet.** What the automated checks read in their place is listed at the end, with what they cannot tell.

## Setup

1. Install the release candidate as the user guide says, On Linux: the deb on Ubuntu, the rpm on Fedora, the ebuild on
   Gentoo, or the AppImage.
2. Add a Linux host in the sidebar, with a key your agent holds.
3. Use Orca with its default settings; pass 6 uses GNOME Magnifier and KDE's Zoom, pass 7 the keyboard alone, pass 8
   dictation and an input method.

| #   | Pass                                             | Where                                    | Result | Notes |
| --- | ------------------------------------------------ | ---------------------------------------- | ------ | ----- |
| 1   | First launch and screen-reader mode              | Orca; GNOME Wayland, GNOME X11, KDE      |        |       |
| 2   | Typing and reading the terminal                  | Orca; GNOME Wayland, GNOME X11, KDE      |        |       |
| 3   | Review mode, selection and copy                  | Orca; GNOME Wayland, KDE                 |        |       |
| 4   | The Menu button, shells and renaming             | Orca; GNOME Wayland, KDE                 |        |       |
| 5   | Orca's mouse review                              | Orca; GNOME Wayland maximized and not    |        |       |
| 6   | The magnifier follows the cursor and the focus   | GNOME Magnifier; KDE Zoom                |        |       |
| 7   | Keyboard only, High Contrast, Large Text, motion | GNOME, KDE                               |        |       |
| 8   | Dictation and an input method in the terminal    | IBus or Fcitx 5 with Japanese; dictation |        |       |
| 9   | A braille display follows the terminal           | Orca with BRLTTY                         |        |       |
| 10  | The app that cannot run says why                 | Orca; the AppImage on Ubuntu 24.04       |        |       |
| 11  | Review mode under the mouse on Windows           | NVDA mouse tracking, JAWS mouse echo     |        |       |
| 12  | The pointer under VoiceOver                      | VoiceOver on macOS                       |        |       |
| 13  | Shell menus and F2 on macOS and Windows          | VoiceOver, Narrator, NVDA, JAWS          |        |       |

## 1. First launch and screen-reader mode (US-7.1.1, A11Y-10.2)

1. Start the app, then turn Orca on with Super+Alt+S. **Expect:** within a second or so the app says that screen-reader
   mode is on, and Orca reads the window and the focused control.
2. Quit, and start the app with Orca already on. **Expect:** the same.
3. **Expect:** each step of installing This computer's daemon is announced, then that it connected.

## 2. Typing and reading the terminal (A11Y-01, A11Y-02, A11Y-06)

1. Press Ctrl+Shift+T. **Expect:** focus moves to the new terminal, a text entry named with the session and host.
2. Type `echo one two` and press Enter. **Expect:** Orca echoes keys and words as set, the app speaks `one two` once,
   and neither says the typed line again.
3. Press Up, then Left several times, then Ctrl+Left. **Expect:** Orca reads each character, then the word.
   **Known:** Orca may read a line recalled with Up twice.
4. Run `sleep 2; echo ready` in a session at rest. **Expect:** Orca starts to speak `ready` within half a second of its
   showing (NFR-04).
5. Run `seq 1 200`. **Expect:** Ctrl stops the speech, and typing stays responsive while the app speaks.

## 3. Review mode, selection and copy (A11Y-03, A11Y-04)

1. Press Ctrl+Shift+F2. **Expect:** Orca says review mode, and the arrow keys read it by line, character and word.
2. Hold Shift and extend the selection; press Ctrl+Shift+C. **Expect:** Orca reads what was selected, and the app says
   it copied.
3. Press Escape. **Expect:** focus returns to the terminal.

## 4. The Menu button, shells and renaming (US-7.3, A11Y-05)

1. Press Ctrl+F6, then F10. **Expect:** the menu opens and Orca reads File, Edit, View, Terminal and Help.
2. On a host's + button press Enter. **Expect:** a menu with New session first, then each shell; Escape returns to
   where you were.
3. On a session in the list press F2, type a name, press Enter. **Expect:** Orca reads the field, then the new name.
4. Tab to the foot of the sidebar. **Expect:** the gear reads as Settings.

## 5. Orca's mouse review (A11Y-06.5, A11Y-13.4)

1. Turn on mouse review in Orca's preferences and move the pointer over terminal rows, then over review mode.
   **Expect:** Orca reads the row under the pointer, maximized and not. **Known:** in a GNOME Wayland window that is not
   maximized, reading word by word inside a row may be off, as Orca does not learn where the window is.

## 6. The magnifier follows the cursor and the focus (A11Y-06.3)

1. Turn GNOME Magnifier on with Super+Alt+8 and type past the edge of the view. **Expect:** the view follows the
   cursor, then the focus as Ctrl+F6 moves it.
2. On KDE turn Zoom on with Meta+= and repeat. **Expect:** the same, with Zoom set to follow focus and the text cursor.

## 7. Keyboard only and display settings (A11Y-05, A11Y-07, A11Y-08)

1. Do passes 1 to 4 without the mouse and with no screen reader. **Expect:** a visible focus at each step, no trap.
2. With the System theme, turn High Contrast, Large Text and Reduced Animation on and off while the app runs.
   **Expect:** it follows each at once; with another theme, all but High Contrast.

## 8. Dictation and an input method (A11Y-09)

1. With a Japanese input method, compose and commit a word at the prompt. **Expect:** the composition shows at the
   cursor, and the committed text reaches the shell once.
2. Dictate a word, then correct it. **Expect:** the shell's line holds the corrected word alone.

## 9. A braille display follows the terminal (A11Y-01)

1. Type, move along the line and read output. **Expect:** the display shows the cursor's row and the cursor in it.

## 10. The app that cannot run says why (P-124)

1. On Ubuntu 24.04 start the AppImage with Orca on. **Expect:** a window opens, Orca reads its title and the Quit button
   with the reason; the link opens the releases page; Enter and Escape quit.

## 11. Review mode under the mouse on Windows (A11Y-13.4, P-146)

1. Open review mode with Alt+F2, turn on NVDA's mouse tracking and move the pointer over the text. **Expect:** NVDA
   reads each line. Repeat with JAWS' mouse echo.
2. Drag to select across several lines, starting on text. **Expect:** the selection is what you dragged over.

## 12. The pointer under VoiceOver on macOS (A11Y-06.5)

1. In VoiceOver Utility, Navigation, have the VoiceOver cursor follow the mouse, and move the pointer over the
   terminal's lines, then over review mode. **Expect:** VoiceOver reads each line as the pointer reaches it.

## 13. Shell menus and F2 on macOS and Windows (US-7.3)

1. Repeat pass 4, steps 2 to 4, with each screen reader. **Expect:** the same, in its own words.

## What the automated checks read instead

`pnpm test:ax:linux` and `pnpm test:ax:gnome` read, through AT-SPI2 with the calls Orca and GNOME Magnifier make, the
focused terminal's role, name, text, caret, selection and bounds, review mode, the text under a point, and the Menu
button's menus, on X11 and in a headless GNOME Shell on Wayland, where they also change GNOME's display settings and read
what the page made of them. S10 ran Orca itself in that container and read its speech
log. These checks cannot tell how speech sounds, whether it comes twice, how a real pointer behaves under Wayland, or
anything about braille and KDE's Zoom.
