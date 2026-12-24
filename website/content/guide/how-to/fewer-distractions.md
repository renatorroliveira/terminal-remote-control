---
title: 'How to use it with fewer distractions'
description: 'A quiet TRC for people sensitive to motion or flashing, or who lose focus or their place while reading: themes, spacing, notifications.'
weight: 295
---

This page is for people who are easily distracted, who get ill or unwell from motion or flashing, or who find it hard to
keep their place in text, such as people with attention disorders, dyslexia, migraine or a vestibular condition. At the
end Terminal Remote Control (TRC) will show one thing at a time, stand still, and set its text the way you read best.

## How this page was checked

Automated checks cover that TRC follows GNOME's settings for less motion, that the cursor stops blinking, and that new
output doesn't move you while you are scrolled back or in review mode. Nobody has recorded a try of TRC with these
settings and this need in mind. The values for text are places to start, not measurements.

If something moves, flashes or interrupts you and no setting stops it, please [report
it](https://github.com/renatorroliveira/terminal-remote-control/issues).

## What moves in TRC, and what doesn't

- **TRC has one small animation:** the knob of a switch slides when you change it. With reduced motion it jumps.
- **The cursor doesn't blink** unless you turn that on. Then it stops 5 seconds after you type, and never blinks while
  your system reduces motion. A program can't start it.
- **The bell never flashes** and makes no sound. The word "Bell" shows in the status bar for 3 seconds.
- **Text that a program marks as blinking** is drawn steady.
- **Scrolling is up to you.** Once you scroll back, new output doesn't move the view.
- **What programs draw is theirs.** A spinner, a progress bar or a full-screen program that repaints in strong colors
  moves in TRC as in any terminal, and TRC has no limit on how fast. If flashing can make you ill, look for an option of
  the program that turns progress and color off, or send its output to a file: `make > build.log 2>&1`.

## Settings of your system

| System     | Less motion                                                                                                           | Fewer interruptions                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| macOS      | Reduce motion, in System Settings, Accessibility, Motion; in macOS 15 it is under Display                             | A Focus such as Do Not Disturb, in Control Center                                        |
| Windows    | Animation effects off, in Settings, Accessibility, Visual effects                                                     | Do not disturb, in Settings, System, Notifications; or a focus session, in System, Focus |
| GNOME      | Reduced Motion, in Settings, Accessibility, Seeing, from GNOME 50; before that, turn off animations in the same place | Do Not Disturb, in the notification list, which Super+V opens                            |
| KDE Plasma | Not checked with TRC, which has one small animation to lose                                                           | Do not disturb, in the notification settings of System Settings                          |

On macOS, Windows and GNOME, TRC follows the first column at once, whatever theme you use.

## Settings of TRC

Open Settings with Command-, on macOS or Ctrl+, on Windows and Linux.

### To have less on the screen

| Setting                                                                                     | Value                             | Why                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notify of a bell, a session that ends, a long command that finishes, in Background sessions | Off, as they come                 | Nothing pops up over your work. The badges in the sidebar wait until you open the session. While these are off, the Notifications list doesn't keep these events either |
| Seconds before a command counts as long, in Background sessions                             | 60 or more                        | Only what took long gets a "command finished" badge                                                                                                                     |
| Close sessions that exit cleanly, in Sessions                                               | On, as it comes                   | Finished sessions leave the list                                                                                                                                        |
| Sound cues, in Sound                                                                        | Off, as they come                 | No tones                                                                                                                                                                |
| Blinking cursor, in Appearance                                                              | Off, as it comes                  | Nothing blinks                                                                                                                                                          |
| Announcements, in Speech and announcements                                                  | Brief, if you use a screen reader | It leaves out each step of connecting. Without a screen reader it changes nothing                                                                                       |

Then hide the sidebar with Control-Command-S, or Ctrl+Shift+S on Windows and Linux. The same keys bring it back, and TRC
keeps it hidden the next time you start it. View, then Full Screen, takes the rest of your desktop away.

### To keep your place in text

| Setting                               | Value                           | Why                                                                                                                       |
| ------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Theme, in Appearance                  | Light or Dark                   | Dark has the lowest contrast of the themes: light gray on dark gray, 11.3 to 1. Light is nearly black on white, 16.5 to 1 |
| Text size, percent, in Appearance     | 120 to 150                      | Fewer letters on a line                                                                                                   |
| Line height, in Appearance            | 1.4 to 1.6                      | More space between lines keeps your eye on the one you read                                                               |
| Letter spacing, pixels, in Appearance | 1                               | Letters stand apart. Each pixel more fits fewer on a line                                                                 |
| Cursor shape, in Appearance           | Block                           | You find your place at the prompt sooner                                                                                  |
| Minimum text contrast, in Appearance  | 4.5 to 1 (WCAG AA), as it comes | Choose 7 to 1 only if colors are hard to read: it makes many of them alike                                                |

Change one setting, read a screen of real output, then change the next. TRC's font for the window is Atkinson
Hyperlegible Next, which the Braille Institute made so that similar letters are told apart, and Intel One Mono is the
terminal's. TRC has no setting for another font.

## Step by step

### One task, one session

1. Open Terminal Remote Control and wait until "This computer" says Connected.
2. Press Command-T, or Ctrl+Shift+T on Windows and Linux. The focus is in the new terminal.
3. Name the session after the task: press Shift-Command-P, or Ctrl+Shift+P, type "rename" and press Return, then type
   the name and press Return again. The window's title shows it, so you can see what you were doing after an
   interruption.
4. Hide the sidebar with Control-Command-S or Ctrl+Shift+S.
5. Run your command. You can leave it: the session keeps running when you quit TRC, except on [some Linux hosts](../sessions.md#hosts-that-end-your-programs), and its output is there when you come back.

### Read output that won't stand still

1. Press Option-F2 on macOS, Alt+F2 on Windows or Ctrl+Shift+F2 on Linux for review mode. It is a still copy of the text
   in one color, with long lines wrapped. What arrives meanwhile waits below and doesn't move you.
2. Move with the arrow keys, and select with Shift and the arrow keys. Command-C, or Ctrl+Shift+C, copies.
3. Press Escape to go back.
4. When you only need the result, press Option-Command-C, or Ctrl+Shift+Y, to copy the last command's output, and read
   it in an editor.

### Pick up where you left off

1. Press Command-P, or Ctrl+Shift+G, type part of the task's name and press Return, which opens the first match.
2. Press Option-Command-Up, or Ctrl+Up, to go to the last command you ran. Each press more goes one command back.
3. The status bar shows how the last command ended, if you had the session open then and no command has ended in another
   session you had open since.
4. When you have time, open the Notifications list with Shift-Command-N or Ctrl+Shift+N, which has lost and restored
   connections, and what you turned Notify of on for. Choose Clear all when you are done.

## Keys you will use most

| Action                    | macOS             | Windows and Linux                         |
| ------------------------- | ----------------- | ----------------------------------------- |
| Hide or show the sidebar  | Control-Command-S | Ctrl+Shift+S                              |
| Review mode, a still copy | Option-F2         | Alt+F2 on Windows, Ctrl+Shift+F2 on Linux |
| Go to a session by name   | Command-P         | Ctrl+Shift+G                              |
| Go to the command before  | Option-Command-Up | Ctrl+Up                                   |
| Clear the scrollback      | Command-K         | Ctrl+Shift+L                              |
| Command palette           | Shift-Command-P   | Ctrl+Shift+P                              |

If shortcuts are hard to remember, use the command palette alone: type part of what you want, and it finds the command.
[Keyboard shortcuts](../keyboard.md) has the full list.

## Problems and answers

| What happens                                         | What to do                                                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Output races past                                    | Scroll back once, and the view stays. Or open review mode. The "New output below" button, or any key you type, returns you to the end.  |
| A program's progress bar or spinner bothers you      | Open review mode, or another session, until it ends. Many programs have an option for plain or quiet output.                            |
| Notifications still pop up                           | They come from the "Notify of" settings in Background sessions, or from another app. Do Not Disturb, in your system, holds them back.   |
| Clearing the scrollback removed something you needed | It can't be undone, and the copy on the host's disk goes too. To start with a clean view and keep the text, open a new session instead. |
| The cursor is hard to find now that it stands still  | Make it larger: Cursor shape Block, or Bar with "Bar cursor width, pixels" at 4 or more.                                                |
| Rows look too far apart in full-screen programs      | Line height counts there too. 1.2 is a middle way.                                                                                      |

[Settings](../settings.md) describes every setting, and [Background sessions](../background-sessions.md) says what TRC
reports from sessions you aren't looking at.
