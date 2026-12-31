# Key map (E1 macOS, E6 Windows, E7 Linux)

This document fixes the default app shortcuts on macOS, Windows and Linux and the rules every binding follows (A11Y-05).
The defaults live in `apps/desktop/src/shared/keymap.ts`; these tables must match it.

## Rules

1. **The terminal gets every other key.** A key that is not an app shortcut goes to the process, including Tab,
   Escape and Control+letter (A11Y-05.2). Command never reaches the process, so Command shortcuts cost the
   terminal nothing.
2. **Every shortcut uses Control, Option or Command, or a function key** (A11Y-05.5). A printable key alone or
   with only Shift is never a shortcut.
3. **No control codes.** Control with a letter, `[`, `]`, `\`, `/`, Space or a digit, without Command, is the
   shell's (A11Y-05.6): Control+M is Return, Control+I is Tab and Control+[ is Escape.
4. **No screen reader or OS commands** (A11Y-05.6):
    - Control+Option is VoiceOver's modifier, so no shortcut holds both.
    - Option with a printable key types characters, so it needs Command or Control too.
    - Reserved: Command+Tab, Command+Space, Control+Space, Command+\`, Command+F5 and Option+Command+F5
      (VoiceOver and Accessibility Shortcuts), Control+F1 to F8 (keyboard navigation), Shift+Command+3, 4 and 5,
      Control+Command+Q, Option+Command+D, Option+Command+8, = and - (macOS Zoom), and the Edit, View and Window
      menus' own shortcuts (Command+Z, X, C, V, A, H, M, Q, Control+Command+F, Control+Command+D, and
      Control+Command+0, = and - for zooming the window).
5. **One command per chord.** A binding that breaks a rule, or repeats another command's chord, is refused with
   the reason, and the command keeps its default.
6. **Rebindable.** Every command in the table can be rebound from Settings, under Keyboard: Change records the
   next key press, which must follow these rules and belong to no other command, and Reset gives the default
   back. While it records, the menus give up their shortcuts so a Command chord reaches it. Shift+F10 and
   the Menu key open context menus (A11Y-11.11) and Shift+Page Up and Page Down scroll the terminal; these follow
   platform convention and are not rebindable.
7. **One dispatcher.** The renderer matches every shortcut, so "Send next key to terminal" (A11Y-05.3) can pass
   any of them to the process. The macOS menus show the Command shortcuts, which never reach the process anyway;
   commands bound to function keys or to Control or Option chords show no menu shortcut, so the menu never takes
   a key the terminal may need.
8. **Letters, not places** (D-84). A letter in a chord is the one the key types on the user's layout, wherever that key
   is, as the menus read it too; a digit or mark is the key that types it without Shift, and `+` counts as `=`.
    - What the key types counts first. A key that types no letter, digit or mark of a chord counts as the US key in its
      place, unless that is a letter: `)` on AZERTY as `-`, though another key types `-` there, and ü on German as `[`.
    - Where no key of the layout types a letter, or a mark of the default shortcuts, by itself, the US key in its place
      counts for it, unless, without Shift, that key types another of those marks: on scripts without Latin letters, and
      for `=` on Norwegian keyboards. A letter that another key types never falls back to its place: on Dvorak that
      would clear the scrollback for Command+T.
    - Control with the digit row, without Command, is always the digit, whose control codes are the shell's (rule 3):
      Control with the 6 and minus key of AZERTY is vim's Control+^.
    - Control alone with the key of `\` is always `\`, which quits a program (rule 3), also on Norwegian
      keyboards, where that key is `=` with Command.
    - The Keyboard Map API tells what the layout's keys type. Under Option, which types other characters on macOS, it
      tells the letter too. While another script is in use, it tells of the user's Latin layout, whose letter counts
      then. On Linux it is the first Latin layout, not always the one in use. So the app compares what is typed with it.
      Once the user typed a lower-case Latin letter, without Shift or AltGr, where the API has another, there is a
      second layout with Latin letters: a key that types an ASCII mark is then not the letter the API has there.
      Capitals do not tell, as Hebrew types them with Shift; after a Hebrew letter, and until a possible switch, they
      are the letter the API has there. Someone who also types another script may have switched to that when the window
      gets the focus, when a modifier key is released with no other key pressed, or with Caps Lock, Control+Space, the
      Windows key or a key for that, so then the API's letter counts again until the next letter.
    - The terminal goes by what the key types too, with Control and Alt and in the kitty keyboard protocol: always for
      letters, and for ASCII marks on a layout with Latin letters, which the key shows when it types what the API has
      there, or a letter typed on a second such layout. Otherwise the key is the US one in its place, as in another
      script its marks may be elsewhere: Hebrew types `]` where `[` is. These are always the US key in their place:
        - the digit row, and a key under Option on macOS;
        - with Control and without the protocol, a mark that has no control code of its own, which sends nothing where
          the US key is a letter;
        - in the protocol, a mark with Shift, for which the program wants what the key types without it, as on Linux the
          API may tell of another layout. Where the US key is a letter, the API's mark has to do.
    - With Shift the API does not tell what a key types. Beside a Latin layout other than the US one, Alt+Shift with a
      mark of another script therefore sends that mark, not the US one, where the API has no letter from A to Z, until a
      letter of that script is typed. So does a mark without Shift that both layouts have on that key: beside a
      Brazilian layout, Control with the US `]` key is Control+[ on Hebrew.
    - `keymap-layouts.fixture.ts` has 23 layouts, on which every default must have a key. Turkish has none for
      `=`, as it types `=` and `+` only with Shift and the minus sign in that place. Bépo and Turkish F, not among them,
      have none for some of the marks.

## Defaults

| Command                    | Shortcut            | Why this chord                                                                                       |
| -------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------- |
| Next region                | Command+F6          | The PRD proposed Control+F6, which macOS takes for "Move focus to floating window"                   |
| Previous region            | Shift+Command+F6    | The same, backwards                                                                                  |
| Show command palette       | Shift+Command+P     | The palette shortcut of VS Code and most editors                                                     |
| Show or hide the sidebar   | Control+Command+S   | Finder's and Xcode's sidebar shortcut                                                                |
| Tab moves focus (toggle)   | Shift+Command+M     | Free on macOS; VS Code's Control+M is Return in a terminal                                           |
| Send next key to terminal  | Shift+Command+K     | Free on macOS, next to Command+K, which clears scrollback in Terminal                                |
| Mute output announcements  | Shift+Command+A     | Free in the app; Finder's Go to Applications applies only in Finder                                  |
| Show notifications         | Shift+Command+N     | Free in the app                                                                                      |
| Accessibility help         | Option+F1           | The PRD's proposal (A11Y-10.1)                                                                       |
| New session                | Command+T           | Terminal's and every browser's new-tab shortcut                                                      |
| New session with options   | Shift+Command+T     | Beside Command+T                                                                                     |
| Next session               | Shift+Command+]     | The macOS next-tab shortcut                                                                          |
| Previous session           | Shift+Command+[     | The macOS previous-tab shortcut                                                                      |
| Close session              | Command+W           | Terminal's and every browser's close-tab shortcut, through the confirmation                          |
| Rename the focused session | F2                  | The rename key of Windows and most desktops; the Sessions list alone reads it (US-7.3.1)             |
| Go to session              | Command+P           | VS Code's Quick Open; the app prints nothing, so Print's shortcut is free (US-5.4)                   |
| List links                 | Shift+Command+O     | O for open; free in the app (US-1.12.3)                                                              |
| Bigger terminal text       | Command+=           | The text-size shortcut of Terminal and every browser (A11Y-07.4)                                     |
| Smaller terminal text      | Command+-           | The same, smaller                                                                                    |
| Default terminal text size | Command+0           | The same, back to 100%                                                                               |
| Review mode (toggle)       | Option+F2           | The PRD's proposal, VS Code's Accessible View (A11Y-03.1)                                            |
| Find in the terminal       | Command+F           | Every app's find shortcut (US-1.13)                                                                  |
| Clear scrollback           | Command+K           | Terminal's shortcut for it (US-3.2.3)                                                                |
| Previous command           | Option+Command+Up   | Command+Up already reaches the buffer's start in review mode, so Option adds the step (US-5.2, P-77) |
| Next command               | Option+Command+Down | The same, forwards                                                                                   |
| Read last command output   | Option+Command+R    | R for read; free in the app and in macOS                                                             |
| Select last command output | Option+Command+A    | Beside Command+A, which selects all                                                                  |
| Copy last command output   | Option+Command+C    | Beside Command+C, which copies the selection                                                         |
| Open the settings          | Command+,           | The macOS Settings shortcut (A11Y-10.3)                                                              |

Plain F6 (and Shift+F6) for the regions, the Windows convention, is an option in Settings (A11Y-05.2). It is off
by default because htop and mc use F6, and a command bound to F6 keeps it.

Regions, in order: the sidebar (sessions and hosts), the terminal, and the status bar. Moving to a region focuses
the element that last had focus there, or else its first control; a hidden sidebar is skipped.

## Windows rules (E6, D-67)

The rules above hold on Windows with Windows' keys:

1. **The terminal gets every other key**, Control+letter and Alt+letter included: Alt+letter is the shell's Meta key
   (readline's Alt+B and Alt+F), so in the terminal it never opens a menu, and F10 is the program's (htop and mc
   quit with it); a lone Alt press reaches the menu bar.
2. **Every shortcut uses Ctrl or Alt, or a function key.** The Windows key is the OS's, so no shortcut uses it.
3. **No control codes.** Ctrl with a letter, digit, `[`, `]`, `\`, `/` or Space alone is the shell's, and so is
   Ctrl+Shift with 2, 6 or minus, which make `@`, `^` and `_` with Control (NUL, RS and readline's undo).
   Ctrl+Shift with any other key is free, as Windows Terminal binds its commands there.
4. **No Ctrl+Alt chord**: Ctrl+Alt is AltGr on many layouts, which types characters, and Magnifier's modifier by default
   (Ctrl+Alt+Enter starts reading at the cursor or selection, Ctrl+Alt+click reads from the pointer). Alt with a
   printable key is refused too (rule 1). NVDA's and JAWS' Insert and Caps Lock chords are never bindable. Reserved:
   Alt+F4, Alt+Space (the window menu), Alt+Tab, Alt+Shift+Tab, Alt+Esc, Ctrl+Esc, Ctrl+Shift+Esc (Task Manager), F10
   and Shift+F10 (the menu bar outside the terminal, and context menus), Alt+Shift+B and Alt+Shift+C (Voice Access's
   microphone), and the copy and paste keys.
5. **Copy and paste are strict (P-86):** Ctrl+Shift+C and Ctrl+Insert copy, Ctrl+Shift+V and Shift+Insert paste;
   Ctrl+C and Ctrl+V always reach the shell. "Ctrl+C copies when text is selected" is a setting, off by default,
   since a selection a screen reader or magnifier user cannot see would turn an interrupt into a copy. Every copy
   puts CRLF line breaks on the clipboard.
6. **Menus** show only Ctrl chords with a printable key, which the key encoder never sends; arrows, Tab and
   function keys stay with the renderer and "Send next key to terminal". The Edit menu's Undo, Cut and Select All
   carry no shortcut, as their Windows keys are the shell's, and the window zoom and full screen in View carry none,
   as Ctrl+= and Ctrl+- are the terminal text size's and F11 belongs to terminal programs.

## Windows defaults

| Command                    | Shortcut         | Why this chord                                                           |
| -------------------------- | ---------------- | ------------------------------------------------------------------------ |
| Next region                | Ctrl+F6          | The PRD's proposal, the Windows convention for the next pane             |
| Previous region            | Ctrl+Shift+F6    | The same, backwards                                                      |
| Show command palette       | Ctrl+Shift+P     | The palette shortcut of VS Code and Windows Terminal                     |
| Show or hide the sidebar   | Ctrl+Shift+S     | S for sidebar, as on macOS                                               |
| Tab moves focus (toggle)   | Ctrl+Shift+M     | VS Code's Ctrl+M is Return in a terminal                                 |
| Send next key to terminal  | Ctrl+Shift+K     | As on macOS                                                              |
| Mute output announcements  | Ctrl+Shift+A     | As on macOS                                                              |
| Show notifications         | Ctrl+Shift+N     | As on macOS                                                              |
| Accessibility help         | Alt+F1           | The PRD's proposal (A11Y-10.1)                                           |
| New session                | Ctrl+Shift+T     | Windows Terminal's new tab                                               |
| New session with options   | Ctrl+Shift+Space | Windows Terminal's new-tab menu                                          |
| Next session               | Ctrl+Tab         | The Windows next-tab shortcut                                            |
| Previous session           | Ctrl+Shift+Tab   | The Windows previous-tab shortcut                                        |
| Close session              | Ctrl+Shift+W     | Windows Terminal's close tab; Ctrl+W is the shell's delete-word (P-65)   |
| Rename the focused session | F2               | As on macOS                                                              |
| Go to session              | Ctrl+Shift+G     | G for go; Ctrl+P is the shell's previous command (US-5.4)                |
| List links                 | Ctrl+Shift+O     | O for open, as on macOS (US-1.12.3)                                      |
| Bigger terminal text       | Ctrl+=           | The text-size shortcut of Windows Terminal and every browser (A11Y-07.4) |
| Smaller terminal text      | Ctrl+-           | The same, smaller                                                        |
| Default terminal text size | Ctrl+Shift+0     | Ctrl+0 is a control code (rule 3), so Shift is added                     |
| Review mode (toggle)       | Alt+F2           | The PRD's proposal, VS Code's Accessible View (A11Y-03.1)                |
| Find in the terminal       | Ctrl+Shift+F     | Windows Terminal's find (US-1.13)                                        |
| Clear scrollback           | Ctrl+Shift+L     | Beside Ctrl+L, which clears the screen in a shell (US-3.2.3)             |
| Previous command           | Ctrl+Up          | VS Code's previous command (US-5.2)                                      |
| Next command               | Ctrl+Down        | VS Code's next command                                                   |
| Read last command output   | Ctrl+Shift+R     | R for read, as on macOS                                                  |
| Select last command output | Ctrl+Shift+Up    | VS Code's select-to-previous-command shortcut                            |
| Copy last command output   | Ctrl+Shift+Y     | Y for yank, a copy in vim and emacs                                      |
| Open the settings          | Ctrl+,           | The Settings shortcut of VS Code and Windows Terminal (A11Y-10.3)        |

## Linux rules (E7, P-126)

Windows' rules hold on Linux, copy and paste included (P-86), with these differences:

1. **Super is the desktop's**, as the Windows key is Windows'. No shortcut uses it.
2. **Ctrl+Alt is the desktop's too**: GNOME and KDE switch workspaces and consoles with it, besides its use as AltGr.
3. **Reserved**, as GNOME 50 and KDE Plasma 6 bind them by default: Alt+F1 (KDE's launcher, and GNOME's before 40),
   Alt+F2 (the run dialog), Alt+F3 to Alt+F8 and Alt+F10 (the window menu, close, and moving, sizing and switching
   windows), Alt+Tab and Alt+Esc with and without Shift, Alt+Shift+F2 and Alt+Shift+F6, and KDE's Ctrl+F1 to Ctrl+F4
   (virtual desktops), Ctrl+F7, Ctrl+F9, Ctrl+F10 (window overviews) and Ctrl+F12 (the desktop). Also F10 and
   Shift+F10, Ctrl+Shift+U (IBus' Unicode entry), and the copy and paste keys.
4. **Copies** put LF line breaks on the clipboard.
5. The **File** menu ends in Quit, as Linux desktops name it.
6. **There is no menu bar** (E7 plan P-136): the Menu button at the window's top left holds the menus. F10 opens it
   outside the terminal, as in GNOME's apps; in the terminal F10 is the program's. A lone Alt press does nothing.

## Linux defaults

Every shortcut is Windows' but for these two:

| Command              | Shortcut      | Why this chord                                                                            |
| -------------------- | ------------- | ----------------------------------------------------------------------------------------- |
| Accessibility help   | Ctrl+Shift+F1 | Alt+F1 opens KDE's launcher, Ctrl+F1 is its first desktop; neither desktop binds this one |
| Review mode (toggle) | Ctrl+Shift+F2 | Beside accessibility help; Alt+F2 opens the run dialog on GNOME and KDE (A11Y-03.1)       |
