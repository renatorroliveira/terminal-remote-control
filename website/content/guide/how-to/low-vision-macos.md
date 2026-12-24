---
title: 'How to use it with low vision on a Mac'
description: 'Settings for Zoom, Hover Text, spoken selections and contrast on a Mac, and the TRC theme, text size and cursor that go with them.'
weight: 260
---

This page is for people with low vision who use Terminal Remote Control (TRC) on a Mac, with macOS Zoom, larger text,
stronger contrast or text read aloud, in any mix. At the end you will have a session open at a size and contrast you can
read, know how to have long output read aloud, and know what to do when the zoomed view goes astray.

If you use a screen reader as well, read [How to use it with VoiceOver](voiceover.md) too.

## How this page was checked

A person used Zoom with version 0.3: the zoomed view followed the keyboard focus into the dialogs that were new then. In
a prototype, before the first release, Zoom followed the cursor while typing, and Speak Selection read what was selected
in the terminal. Since then only automated checks are recorded: they read the cursor's place, the selected text and the
line under the pointer from macOS, as such tools do.

Nobody has recorded a try of Hover Text, Hover Typing or the display settings below with TRC. If something differs for
you, please [report it](https://github.com/renatorroliveira/terminal-remote-control/issues).

## Settings of macOS

All of these are in System Settings, under Accessibility. Take the ones you need; none depends on the others. The names
are those of macOS 27, with older ones where they differ.

| Setting and its place                                         | Value                         | Why                                                                                                    |
| ------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Use keyboard shortcuts to zoom, in Zoom                       | On                            | Option-Command-8 zooms in and out, Option-Command-= zooms in further, Option-Command-- zooms out       |
| Zoom style, in Zoom                                           | Full Screen to begin with     | Split Screen and Picture-in-Picture leave the rest of the screen at its own size                       |
| Follow keyboard focus, in Zoom, Advanced                      | Always                        | The view goes to the button, session or field you reach with the keyboard                              |
| Speak selection, in Read & Speak (Spoken Content in macOS 15) | On                            | Option-Esc reads the selected text aloud, and pressing it again stops                                  |
| Show controller, behind the Info button of Speak selection    | Automatically                 | Buttons to control the voice appear when it starts, which helps with long output                       |
| Speak item under the pointer, in Read & Speak                 | On, if pointing suits you     | Reads what you point at; its Info button can limit it to while you zoom                                |
| Hover Text                                                    | On, with your size and colors | Hold Command to see the text under the pointer enlarged. In macOS 27, turn on "When using the pointer" |
| Increase contrast, in Display                                 | On                            | Stronger borders in macOS, and TRC's high contrast themes when its theme is System                     |
| Pointer size and Pointer outline color, in Display            | Large, in a strong color      | The pointer is easier to find on a dark terminal                                                       |
| Shake mouse pointer to locate, in Display                     | On                            | Move the mouse quickly and the pointer grows for a moment                                              |

On a Mac laptop, the keys F1 to F12 change brightness, sound and so on unless you hold Fn. TRC uses Option-F1, Option-F2,
Command-F6, F2 to rename and Shift-F10 for a menu. To press them without Fn, turn on "Use F1, F2, etc. keys as standard function keys" in System Settings,
Keyboard, Keyboard Shortcuts, Function Keys.

## Settings of TRC

Open Settings with Command-, or the Settings button at the bottom of the sidebar. The first section, Appearance, has all
of these. Each change shows at once.

| Setting                | Value                                                       | Why                                                                                                          |
| ---------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Theme                  | High contrast dark or High contrast light, or keep Midnight | High contrast is white on black or black on white, 21 to 1. Midnight is light gray on black, 13.9 to 1       |
| Minimum text contrast  | 7 to 1 (WCAG AAA)                                           | TRC changes the colors programs choose until they reach it                                                   |
| Text size, percent     | 150 to 200 without Zoom, 100 to 130 with it                 | From 50 to 200. With Zoom, smaller text leaves more of a line in view                                        |
| Line height            | 1.2 to 1.4                                                  | Keeps your place when you move from line to line                                                             |
| Letter spacing, pixels | 1                                                           | Separates letters that look alike. Each pixel more fits fewer letters on a line                              |
| Cursor shape           | Block                                                       | The largest of the three. For a line instead, choose Bar and set "Bar cursor width, pixels" to 4 or more     |
| Blinking cursor        | Off                                                         | A steady cursor is always there to find. If movement helps you find it, turn it on; it stops after 5 seconds |

**Light on dark, or dark on light?** If bright areas dazzle you, start with High contrast dark or Midnight. If light
letters seem to glow or blur, start with High contrast light. Read the same output in each for a few minutes before you
decide: View, then Theme, switches between them.

**System,** which the menu calls Match System, follows the light or dark appearance of macOS, and turns to the high
contrast themes while Increase contrast is on. The other themes keep their own colors whatever macOS says.

**Leave alone:** Screen-reader mode, on Automatic. It may turn itself on when assistive technology that isn't a screen
reader uses the app. Without a screen reader you hear nothing from it.

### Making the whole window larger

Text size, percent changes the terminal alone. To enlarge the sidebar, the dialogs and the status bar too, zoom the
window: View, then Zoom In (Control-Command-=), Zoom Out (Control-Command--) and Actual Size (Control-Command-0). The
two add up, so the window's zoom also takes the terminal past 200 percent.

When the window has little room left, the sidebar becomes a panel. The "Sessions and hosts" button above the terminal,
or Control-Command-S, shows and hides it. Control-Command-S hides the sidebar in a wide window as well, which leaves
less to pan across.

## Step by step

### Open a session and run a command

1. Turn on Zoom with Option-Command-8 if you use it, and open Terminal Remote Control.
2. The first row of the sidebar is "This computer", your Mac. The first time, TRC sets it up, which takes a few seconds.
   Go on when it says Connected.
3. Press Command-, and choose the settings above. Press Escape to go back.
4. Press Command-T. A new session opens and you can type. The window's title names the session and its computer.
5. Type `ls -la /usr/bin` and press Return. The list is longer than the screen, which is what the next steps need. The
   zoomed view follows the cursor to the new prompt.

### Read long output

1. Press Option-Command-Up. The terminal goes back to the command you ran and puts it at the top, with its output below
   it.
2. Scroll with the wheel, the trackpad, or Shift-Page Up and Shift-Page Down, which are Fn-Shift-Up Arrow and
   Fn-Shift-Down Arrow on a laptop. New output doesn't move you while you are scrolled back.
3. To have it read aloud, press Option-Command-A, which selects the output of the last command, then Option-Esc. The
   same works for anything you select by dragging, or with a double-click on a word.
4. To read at rest, press Option-F2 for review mode: all of the session's text in one plain field over the terminal.
   Long lines wrap, every letter has the theme's own text color, and the arrow keys move through it. Escape goes back.
5. To find a word, press Command-F and type it. Return goes to the match before, Shift-Return to the one after.

### Copy, and change sessions

1. Press Option-Command-C to copy the output of the last command, without selecting it. For part of it, drag over the
   text, or hold Shift with the arrow keys in review mode, then press Command-C.
2. Press Command-T for a second session.
3. Press Command-P and type part of a session's name or its host. Return opens the first match, and Down Arrow goes to
   the others. This is less to look through than the sidebar at high zoom.
4. Type `exit` to end a session, or quit TRC with Command-Q: sessions keep running, except on [some Linux hosts](../sessions.md#hosts-that-end-your-programs), and are there when you open it again. The first time, TRC says so and asks; choose Quit.

### Work on another computer

1. In the New host field of the sidebar, type the computer as you would after `ssh`, and press Return. If a list of
   suggestions is open, the first press closes it and the second adds the host. The field empties, and the host joins
   the Hosts list above it. It isn't connected yet.
2. Press Shift-Tab once, which goes to the button of the host you added, and press Space to connect it. With the
   pointer, it is the button at the end of the host's row.
3. If TRC asks whether to trust the host's key, [Hosts](../hosts.md#trust-a-host-key) says how to check it.
4. When the host shows in the session list, press Shift-F10 on that button, or right-click its row, and choose New
   session. The shortcut for a new session opens one on the computer of the session you have open.

## Keys you will use most

| Action                                       | Keys                                                    |
| -------------------------------------------- | ------------------------------------------------------- |
| Zoom in and out, in macOS                    | Option-Command-8                                        |
| Zoom in further, zoom out, in macOS          | Option-Command-=, Option-Command--                      |
| Bigger, smaller, default terminal text       | Command-=, Command--, Command-0                         |
| Zoom the window in, out, back to actual size | Control-Command-=, Control-Command--, Control-Command-0 |
| Select the last command's output             | Option-Command-A                                        |
| Read the selection aloud, or stop            | Option-Esc                                              |
| Copy the last command's output               | Option-Command-C                                        |
| Go to the command before, the command after  | Option-Command-Up, Option-Command-Down                  |
| Review mode                                  | Option-F2                                               |
| Next region: sidebar, terminal, status bar   | Command-F6                                              |
| Go to a session by name                      | Command-P                                               |
| Show or hide the sidebar                     | Control-Command-S                                       |

[Keyboard shortcuts](../keyboard.md) lists the rest and says how to change them.

## Problems and answers

| What happens                                                         | What to do                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The zoomed view stays where it was when you press Tab                | In System Settings, Accessibility, Zoom, Advanced, set Follow keyboard focus to Always.                                                                                                                                                         |
| Some text is much fainter than the rest                              | The program prints it as dim. TRC can't yet bring dim text up to the contrast you chose: in Midnight it falls to between 2.3 and 3.8 to 1, and in High contrast light to about 4 to 1. Review mode, Option-F2, shows it in the full text color. |
| Colors look different from those in another terminal                 | Minimum text contrast changes colors that are too close to the background. That is what you asked it to do; 4.5 to 1 changes fewer.                                                                                                             |
| Option-Esc makes a sound and reads nothing, or reads the wrong thing | Nothing is selected. Select text first, with Option-Command-A, by dragging, or in review mode.                                                                                                                                                  |
| Option-Command-A selects nothing                                     | The shell doesn't mark its commands. bash, zsh, fish and PowerShell do; see [Commands](../commands.md). Drag over the text instead.                                                                                                             |
| Lines break in awkward places at a large size                        | The terminal has fewer columns when the text is larger. Hide the sidebar, make the window full screen with Control-Command-F, or read in review mode.                                                                                           |
| The sidebar is gone                                                  | Press Control-Command-S. In a small or zoomed window it is a panel behind the "Sessions and hosts" button.                                                                                                                                      |
| Option-F2 or Command-F6 changes the brightness or does nothing       | Hold Fn too, or make F1 to F12 standard function keys, as above.                                                                                                                                                                                |
| Holding Command for Hover Text and clicking opens a link             | Command-click opens the link under the pointer, after asking. Point without clicking, or choose another activation modifier in Hover Text's settings.                                                                                           |

[Settings](../settings.md) describes every setting, and [Accessibility](../accessibility.md) what TRC gives to macOS.
