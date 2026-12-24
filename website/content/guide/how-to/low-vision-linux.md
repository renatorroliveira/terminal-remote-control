---
title: 'How to use it with low vision on Linux'
description: "Settings for the GNOME magnifier, larger text, High Contrast and KDE's Zoom, and the TRC theme, text size and cursor that go with them."
weight: 262
---

This page is for people with low vision who use Terminal Remote Control (TRC) on Linux, on GNOME or KDE Plasma, with the
desktop's magnifier, larger text or stronger contrast, in any mix. At the end you will have a session open at a size and
contrast you can read, know how to move through long output, and know what to do when the magnified view stays behind.

If you use a screen reader as well, read [How to use it with Orca](orca.md) too. For reading text aloud, GNOME's and
KDE's own help name only Orca.

## How this page was checked

Nobody has yet tried TRC with a magnifier on Linux by hand. For GNOME, automated checks run TRC in a GNOME session on
Wayland with the magnifier on, and check that its view follows the terminal's cursor while text is typed, moved through
and printed. They also turn GNOME's larger text on and check that the app grows. For KDE Plasma's Zoom there is no check at all.

If something differs for you, please [report it](https://github.com/renatorroliveira/terminal-remote-control/issues),
with your desktop and its version.

## Settings of GNOME

These are in Settings, under Accessibility. The accessibility icon in the top bar, when it shows, has the main switches
too. The names are those of GNOME 48.

| Setting and its place                          | Value                                             | Why                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Desktop Zoom, in Zoom                          | On when you need it                               | Super+Alt+8 turns it on and off, Super+Alt+= zooms in, Super+Alt+- zooms out                           |
| Magnification Factor, in Zoom                  | 2, then more to taste                             | How much larger things are                                                                             |
| Magnifier View, in Zoom                        | Follow Mouse Cursor, or Screen Area               | The whole screen, or an area of it such as the top half, with the rest at its own size                 |
| Follow Behavior, in Zoom                       | Moves with Contents to begin with                 | How the view moves with the mouse. It follows the text cursor and the keyboard focus without a setting |
| Crosshairs and Color Filters, in Zoom          | To taste                                          | Lines that mark the pointer, and inverted colors, brightness and contrast for the magnified view       |
| Large Text, in Seeing; Text Size from GNOME 50 | On or larger, or as it comes if you magnify a lot | Makes TRC's whole window larger, terminal and sidebar, at once                                         |
| High Contrast, in Seeing                       | On                                                | Stronger contrast in GNOME, and TRC's high contrast themes when its theme is System                    |
| Cursor Size, in Seeing                         | Larger                                            | A mouse pointer that is easier to find                                                                 |

## Settings of KDE Plasma

These are in System Settings, under Accessibility, on the Zoom & Magnifier page.

| Setting                    | Value                     | Why                                                                    |
| -------------------------- | ------------------------- | ---------------------------------------------------------------------- |
| Zoom                       | Full screen to begin with | Meta+= zooms in, Meta+- zooms out, and Meta+0 goes back to actual size |
| Enable text caret tracking | On                        | The view follows the text cursor as you type                           |
| Pointer tracking           | Proportional, or Centered | How the view moves with the pointer                                    |

Since Plasma 6.5, Zoom doesn't move to the control you reach with the keyboard on Wayland, though versions before 6.8
still show an "Enable focus tracking" switch. When you move with Tab, move the pointer there yourself. Nobody has checked
that caret tracking works with TRC; if it doesn't, the view still follows the pointer. For stronger contrast, choose High contrast dark or High contrast light in TRC itself, which needs nothing from Plasma.

## Settings of TRC

Open Settings with Ctrl+, or the Settings button at the bottom of the sidebar. The first section, Appearance, has all of
these. Each change shows at once.

| Setting                | Value                                                       | Why                                                                                                          |
| ---------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Theme                  | High contrast dark or High contrast light, or keep Midnight | High contrast is white on black or black on white, 21 to 1. Midnight is light gray on black, 13.9 to 1       |
| Minimum text contrast  | 7 to 1 (WCAG AAA)                                           | TRC changes the colors programs choose until they reach it                                                   |
| Text size, percent     | 150 to 200 without the magnifier, 100 to 130 with it        | From 50 to 200, on top of GNOME's larger text. Under a magnifier, smaller text leaves more of a line in view |
| Line height            | 1.2 to 1.4                                                  | Keeps your place when you move from line to line                                                             |
| Letter spacing, pixels | 1                                                           | Separates letters that look alike. Each pixel more fits fewer letters on a line                              |
| Cursor shape           | Block                                                       | The largest of the three. For a line instead, choose Bar and set "Bar cursor width, pixels" to 4 or more     |
| Blinking cursor        | Off                                                         | A steady cursor is always there to find. If movement helps you find it, turn it on; it stops after 5 seconds |

**Light on dark, or dark on light?** If bright areas dazzle you, start with High contrast dark or Midnight. If light
letters seem to glow or blur, start with High contrast light. Read the same output in each for a few minutes before you
decide: Theme, under View in the Menu button, switches between them.

**System,** which the menu calls Match System, follows the desktop's light or dark style and its High Contrast setting
while TRC runs. The other themes keep their own colors whatever the desktop says.

**Leave alone:** Screen-reader mode, on Automatic. Without a screen reader you hear nothing from it. GNOME's magnifier
needs nothing turned on in TRC: the app notices it, also when you turn it on later.

### Making the whole window larger

Text size, percent changes the terminal alone. To enlarge the sidebar, the dialogs and the status bar too, use GNOME's
Large Text or Text Size, or zoom the window: in the Menu button at the window's top left, choose View, then Zoom In. Zoom Out and
Actual Size are beside it. They add up, so the window's zoom also takes the terminal past 200 percent.

When the window has little room left, the sidebar becomes a panel. The "Sessions and hosts" button above the terminal,
or Ctrl+Shift+S, shows and hides it. Ctrl+Shift+S hides the sidebar in a wide window as well, which leaves less to pan
across.

## Step by step

### Open a session and run a command

1. Turn on the magnifier if you use it, with Super+Alt+8 on GNOME or Meta+= on KDE Plasma, and open Terminal Remote
   Control.
2. The first row of the sidebar is "This computer". The first time, TRC sets it up, which takes a few seconds. Go on
   when it says Connected.
3. Press Ctrl+, and choose the settings above. Press Escape to go back.
4. Press Ctrl+Shift+T. A new session opens in your login shell, and you can type. The window's title names the session
   and its computer.
5. Type `ls -la /usr/bin` and press Enter. The list is longer than the screen, which is what the next steps need.
   GNOME's magnifier follows the cursor to the new prompt.

### Read long output

1. Press Ctrl+Up. The terminal goes back to the command you ran and puts it at the top, with its output below it.
2. Scroll with the wheel or with Shift+Page Up and Shift+Page Down. New output doesn't move you while you are scrolled
   back.
3. To read at rest, press Ctrl+Shift+F2 for review mode: all of the session's text in one plain field over the terminal.
   Long lines wrap, every letter has the theme's own text color, and the arrow keys move through it. Escape goes back.
4. To find a word, press Ctrl+Shift+F and type it. Enter goes to the match before, Shift+Enter to the one after.

### Copy, and change sessions

1. Press Ctrl+Shift+Y to copy the output of the last command, without selecting it. For part of it, drag over the text,
   or hold Shift with the arrow keys in review mode, then press Ctrl+Shift+C. A middle click pastes what you selected
   last.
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

## Keys you will use most

| Action                                            | Keys                                  |
| ------------------------------------------------- | ------------------------------------- |
| Magnifier on and off, zoom in, zoom out, on GNOME | Super+Alt+8, Super+Alt+=, Super+Alt+- |
| Zoom in, zoom out, actual size, on KDE Plasma     | Meta+=, Meta+-, Meta+0                |
| Bigger, smaller, default terminal text            | Ctrl+=, Ctrl+-, Ctrl+Shift+0          |
| Select the last command's output                  | Ctrl+Shift+Up                         |
| Copy the last command's output                    | Ctrl+Shift+Y                          |
| Go to the command before, the command after       | Ctrl+Up, Ctrl+Down                    |
| Review mode                                       | Ctrl+Shift+F2                         |
| Next region: sidebar, terminal, status bar        | Ctrl+F6                               |
| Open the menus                                    | F10, outside the terminal             |
| Go to a session by name                           | Ctrl+Shift+G                          |
| Show or hide the sidebar                          | Ctrl+Shift+S                          |

[Keyboard shortcuts](../keyboard.md) lists the rest and says how to change them.

## Problems and answers

| What happens                                           | What to do                                                                                                                                                                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GNOME's zoom shortcut turns on but nothing gets larger | The magnification may be 1. Press Super+Alt+= a few times, or set Magnification Factor in Settings.                                                                                                                                                 |
| KDE's Zoom doesn't follow the cursor                   | Turn on Enable text caret tracking on the Zoom & Magnifier page. If it is on, keep the pointer near what you read, and [report it](https://github.com/renatorroliveira/terminal-remote-control/issues), as nobody has checked it.                   |
| KDE's Zoom doesn't follow the keyboard focus           | It doesn't on Wayland since Plasma 6.5. Move the pointer to the part of the window you work in.                                                                                                                                                     |
| Some text is much fainter than the rest                | The program prints it as dim. TRC can't yet bring dim text up to the contrast you chose: in Midnight it falls to between 2.3 and 3.8 to 1, and in High contrast light to about 4 to 1. Review mode, Ctrl+Shift+F2, shows it in the full text color. |
| The desktop's High Contrast changes nothing in TRC     | Only the System theme follows it. Choose System, or one of the high contrast themes, in Settings.                                                                                                                                                   |
| Ctrl+Shift+Up selects nothing                          | The shell doesn't mark its commands. bash, zsh, fish and PowerShell do; see [Commands](../commands.md). Drag over the text instead.                                                                                                                 |
| Lines break in awkward places at a large size          | The terminal has fewer columns when the text is larger. Hide the sidebar, choose Full Screen under View in the Menu button, or read in review mode.                                                                                                 |
| The sidebar is gone                                    | Press Ctrl+Shift+S. In a small or zoomed window it is a panel behind the "Sessions and hosts" button.                                                                                                                                               |
| F10 does nothing in the terminal                       | It goes to the program there. Press Ctrl+F6 first, then F10.                                                                                                                                                                                        |

[Settings](../settings.md) describes every setting, and [Accessibility](../accessibility.md) what TRC gives to the
desktop.
