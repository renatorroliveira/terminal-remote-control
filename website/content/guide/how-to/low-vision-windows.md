---
title: 'How to use it with low vision on Windows'
description: 'Settings for Magnifier and its read aloud, contrast themes, text size and pointer on Windows, and the TRC settings that go with them.'
weight: 261
---

This page is for people with low vision who use Terminal Remote Control (TRC) on Windows 11, with Magnifier, a contrast
theme, larger text or Magnifier's read aloud, in any mix. At the end you will have a session open at a size and contrast
you can read, know how to have output read aloud from the cursor or from the pointer, and know what to do when Magnifier
stops following you.

If you use a screen reader as well, read the page for [NVDA](nvda.md), [JAWS](jaws.md) or [Narrator](narrator.md) too.

## How this page was checked

A person used Magnifier and its read aloud with TRC, on version 0.8 and without a test script. That is how the fault described under
Problems and answers became known: now and then Magnifier stops following the keyboard focus. Automated checks on
Windows read the cursor's place, the selected text and the line under the pointer the way Magnifier asks for them.

For contrast themes, automated checks cover the colors TRC draws, but nobody has recorded a try by hand, nor one of Text
size, the text cursor indicator or the pointer settings. If something differs for you, please [report
it](https://github.com/renatorroliveira/terminal-remote-control/issues).

## Settings of Windows

All but one of these are in Settings, under Accessibility, which Windows+U opens. Windows+Ctrl+M goes to Magnifier's.

| Setting and its place                   | Value                                         | Why                                                                                                    |
| --------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Magnifier                               | On when you need it                           | Windows+Plus turns it on and zooms in, Windows+Minus zooms out, Windows+Esc turns it off               |
| View, in Magnifier                      | Full screen to begin with                     | Ctrl+Alt+M goes through full screen, lens and docked                                                   |
| Have Magnifier follow my, in Magnifier  | Mouse pointer, Keyboard focus and Text cursor | The view follows the control you move to and the cursor as you type                                    |
| Keep the text cursor, in Magnifier      | Centered                                      | You see what is before and after the cursor. Within the edges of the screen moves the view less        |
| Reading shortcut, in Magnifier, Reading | Ctrl+Alt, as it comes                         | TRC has no shortcut with Ctrl+Alt, so nothing collides                                                 |
| Contrast themes                         | Aquatic, Desert, Dusk or Night sky            | Left Alt+Left Shift+Print Screen turns the chosen one on and off. See System, below                    |
| Text size                               | To taste                                      | Enlarges text in Windows and in apps that follow it. Set TRC's own text size as well                   |
| Scale, in System, Display               | 125% to 175%                                  | Enlarges text, icons and apps together, TRC included                                                   |
| Mouse pointer and touch                 | A larger size, and a style that stands out    | The pointer is easier to find on a dark terminal                                                       |
| Text cursor indicator, in Text cursor   | On, with a size and color you see             | Marks the text cursor in text fields. The terminal draws its own cursor; TRC's settings make it larger |

## Settings of TRC

Open Settings with Ctrl+, or the Settings button at the bottom of the sidebar. The first section, Appearance, has all of
these. Each change shows at once.

| Setting                | Value                                                                                  | Why                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Theme                  | System with a contrast theme; else High contrast dark, High contrast light or Midnight | High contrast is white on black or black on white, 21 to 1. Midnight is light gray on black, 13.9 to 1       |
| Minimum text contrast  | 7 to 1 (WCAG AAA)                                                                      | TRC changes the colors programs choose until they reach it                                                   |
| Text size, percent     | 150 to 200 without Magnifier, 100 to 130 with it                                       | From 50 to 200. Under Magnifier, smaller text leaves more of a line in view                                  |
| Line height            | 1.2 to 1.4                                                                             | Keeps your place when you move from line to line                                                             |
| Letter spacing, pixels | 1                                                                                      | Separates letters that look alike. Each pixel more fits fewer letters on a line                              |
| Cursor shape           | Block                                                                                  | The largest of the three. For a line instead, choose Bar and set "Bar cursor width, pixels" to 4 or more     |
| Blinking cursor        | Off                                                                                    | A steady cursor is always there to find. If movement helps you find it, turn it on; it stops after 5 seconds |

**Light on dark, or dark on light?** If bright areas dazzle you, start with High contrast dark or Midnight. If light
letters seem to glow or blur, start with High contrast light. Read the same output in each for a few minutes before you
decide: View, then Theme, switches between them.

**System and contrast themes.** With Theme set to System, the terminal takes the colors of your Windows contrast theme:
its background, text, link and selection colors. Most of the colors programs use then become the theme's text color, so
you lose what they tell apart by color. With any other theme, the sidebar and the dialogs still take the contrast
theme's colors, but the terminal keeps its own, and the colors of programs with it. The menu in View calls System "Match
System".

**Leave alone:** Screen-reader mode, on Automatic. It may turn itself on when assistive technology that isn't a screen
reader uses the app. Without a screen reader you hear nothing from it. Leave "Ctrl+C copies when text is selected" off
as well: a selection outside the magnified view would turn an interrupt into a copy.

### Making the whole window larger

Text size, percent changes the terminal alone. To enlarge the sidebar, the dialogs and the status bar too, zoom the
window: View, then Zoom In, Zoom Out and Actual Size. Alt moves to the menu bar. The two add up, so the window's zoom
also takes the terminal past 200 percent.

When the window has little room left, the sidebar becomes a panel. The "Sessions and hosts" button above the terminal,
or Ctrl+Shift+S, shows and hides it. Ctrl+Shift+S hides the sidebar in a wide window as well, which leaves less to pan
across.

## Step by step

### Open a session and run a command

1. Turn on Magnifier with Windows+Plus if you use it, and open Terminal Remote Control from the Start menu.
2. The first row of the sidebar is "This computer", your PC. The first time, TRC sets it up, which takes a few seconds.
   Go on when it says Connected.
3. Press Ctrl+, and choose the settings above. Press Escape to go back.
4. Press Ctrl+Shift+T. A new session opens, in PowerShell unless you chose another shell, and you can type. The window's
   title names the session and its computer.
5. Type `Get-Command` and press Enter. The list is longer than the screen, which is what the next steps need. Magnifier
   follows the cursor to the new prompt.

### Read long output

1. Press Ctrl+Up. The terminal goes back to the command you ran and puts it at the top, with its output below it.
2. Scroll with the wheel or with Shift+Page Up and Shift+Page Down. New output doesn't move you while you are scrolled
   back.
3. To have it read aloud, press Ctrl+Shift+Up, which selects the output of the last command, then Ctrl+Alt+Enter.
   Magnifier reads from the start of the selection. Ctrl+Alt+Enter again pauses it, and any other key stops it.
4. To read from a certain place, hold Ctrl+Alt and click there. Ctrl+Alt+H reads the sentence before, Ctrl+Alt+K the one
   after.
5. To read at rest, press Alt+F2 for review mode: all of the session's text in one plain field over the terminal. Long
   lines wrap, every letter has the theme's own text color, and the arrow keys move through it. Magnifier's read aloud
   works there too. Escape goes back.
6. To find a word, press Ctrl+Shift+F and type it. Enter goes to the match before, Shift+Enter to the one after.

### Copy, and change sessions

1. Press Ctrl+Shift+Y to copy the output of the last command, without selecting it. For part of it, drag over the text,
   or hold Shift with the arrow keys in review mode, then press Ctrl+Shift+C.
2. Press Ctrl+Shift+T for a second session. Ctrl+Tab goes from one to the next.
3. Press Ctrl+Shift+G and type part of a session's name or its host. Enter opens the first match, and Down Arrow goes to
   the others. This is less to look through than the sidebar at high zoom.
4. Type `exit` to end a session, or close the window with Alt+F4: sessions keep running, except on [some Linux hosts](../sessions.md#hosts-that-end-your-programs), and are there when you open TRC again. The first time, TRC says so and asks; choose Quit.

### Work on another computer

1. In the New host field of the sidebar, type the computer as you would after `ssh`, and press Enter. If a list of
   suggestions is open, the first press closes it and the second adds the host. The field empties, and the host joins
   the Hosts list above it. It isn't connected yet.
2. Press Shift+Tab once, which goes to the button of the host you added, and press Space to connect it. With the
   pointer, it is the button at the end of the host's row.
3. If TRC asks whether to trust the host's key, [Hosts](../hosts.md#trust-a-host-key) says how to check it.
4. When the host shows in the session list, press Shift+F10 on that button, or right-click its row, and choose New
   session. The shortcut for a new session opens one on the computer of the session you have open.

[Install](../install.md) says what Windows needs for your key.

## Keys you will use most

| Action                                            | Keys                                     |
| ------------------------------------------------- | ---------------------------------------- |
| Turn on Magnifier and zoom in, zoom out, turn off | Windows+Plus, Windows+Minus, Windows+Esc |
| Read aloud from the cursor or selection           | Ctrl+Alt+Enter                           |
| Read aloud from the pointer                       | Ctrl+Alt+click                           |
| Bigger, smaller, default terminal text            | Ctrl+=, Ctrl+-, Ctrl+Shift+0             |
| Select the last command's output                  | Ctrl+Shift+Up                            |
| Copy the last command's output                    | Ctrl+Shift+Y                             |
| Go to the command before, the command after       | Ctrl+Up, Ctrl+Down                       |
| Review mode                                       | Alt+F2                                   |
| Next region: sidebar, terminal, status bar        | Ctrl+F6                                  |
| Go to a session by name                           | Ctrl+Shift+G                             |
| Show or hide the sidebar                          | Ctrl+Shift+S                             |

[Keyboard shortcuts](../keyboard.md) lists the rest and says how to change them.

## Problems and answers

| What happens                                      | What to do                                                                                                                                                                                                                                   |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Magnifier stops following the focus or the cursor | Press Alt+Tab to another window and Alt+Tab back. Read aloud is one thing that sets it off, though not every time. The cause isn't known, and there is no better answer yet.                                                                 |
| The view jumps around too much                    | In Magnifier's settings, turn off what you don't need under "Have Magnifier follow my", and keep the text cursor within the edges of the screen.                                                                                             |
| Some text is much fainter than the rest           | The program prints it as dim. TRC can't yet bring dim text up to the contrast you chose: in Midnight it falls to between 2.3 and 3.8 to 1, and in High contrast light to about 4 to 1. Review mode, Alt+F2, shows it in the full text color. |
| Colors programs use are gone                      | A contrast theme is on and Theme is System. Choose another theme in TRC to keep them in the terminal.                                                                                                                                        |
| Ctrl+Alt+Enter reads the wrong thing              | It starts at the selection, or at the cursor when nothing is selected. Select the text first, with Ctrl+Shift+Up, by dragging, or in review mode.                                                                                            |
| Ctrl+Shift+Up selects nothing                     | The shell doesn't mark its commands. PowerShell, bash, zsh and fish do; Command Prompt and WSL's shells don't. See [Commands](../commands.md). Drag over the text instead.                                                                   |
| Lines break in awkward places at a large size     | The terminal has fewer columns when the text is larger. Hide the sidebar, choose View, then Full Screen, or read in review mode.                                                                                                             |
| The sidebar is gone                               | Press Ctrl+Shift+S. In a small or zoomed window it is a panel behind the "Sessions and hosts" button.                                                                                                                                        |
| The terminal's cursor stays thin or small         | Windows' text cursor thickness doesn't change it. Use Cursor shape and "Bar cursor width, pixels" in TRC.                                                                                                                                    |

[Settings](../settings.md) describes every setting, and [Accessibility](../accessibility.md) what TRC gives to Windows.
