---
title: 'Accessibility'
description: 'What TRC gives screen readers, magnifiers, voice control and keyboard users, and which assistive technology has been tested with it, and how.'
weight: 120
---

TRC is built so that disabled people can do everything in it. This page describes what it offers and how. For your own
setup, start with the [how-to guides](how-to/_index.md), which have a page for each screen reader, magnifier and way of
working.

## Text, caret and selection

- **Text.** Screen readers read the terminal as a text field holding the screen's text, by character, word or line. The
  text is real, not a picture of it.
- **Caret.** The text field's cursor is the terminal's cursor, so screen readers and magnifiers can follow it as you
  type, and as a program moves it.
- **Selection.** What you select in the terminal, Find selects, or a [command](commands.md) selects is the system's own
  text selection. On macOS, Speak Selection, Look Up and Services work on it; elsewhere, your screen reader's and
  Magnifier's commands for the selection do.
- **Pointer.** Tools that read what is under the mouse find the terminal's text there, also while a program uses the
  mouse.
- **Names.** The terminal has the session's name and its host, and so has the window's title. Your screen reader then
  reads the shortcut for accessibility help, which "Shortcut hint on the terminal" turns off in
  [Settings](settings.md#speech-and-announcements).

## Spoken output

In screen-reader mode, TRC speaks the open session's new output as it arrives, line after line, without moving focus:

- It doesn't repeat what you type, which your screen reader already echoes.
- Sessions in the background stay silent, apart from the [events](background-sessions.md) you choose.
- Shift-Command-A, or Ctrl+Shift+A on Windows and Linux, mutes the open session's output and unmutes it.
- When more than 20 lines arrive in a second, TRC stops reading line by line. Once the output pauses, it says how many
  lines arrived, such as "312 lines of output". The 20 can be anything from 5 to 100, in
  [Settings](settings.md#speech-and-announcements).
- In full-screen programs such as vim, less and htop, it reads the line at the cursor when the cursor moves to another
  line or that line changes. It reads nothing while the program hides the cursor.
- Pressing any key drops the output still waiting to be spoken.
- It is silent while [review mode](terminal.md#review-mode) is open, so it never talks over your reading.

To hear a command's output again, read it with [Read last command output](commands.md).

## Screen-reader mode

Screen-reader mode turns on by itself when a screen reader or other assistive technology starts using the app, and TRC
says so. To force it, pick On or Off for Screen-reader mode in [Settings](settings.md#speech-and-announcements), or
choose "Screen reader mode: on", "Screen reader mode: off" or "Screen reader mode: automatic" in the command palette;
TRC remembers the choice. To force it for one launch, start the app with an option, as in
[Command line](command-line.md).

The mode decides only whether TRC speaks output. The text, the caret and the selection are there for assistive
technology either way. GNOME Magnifier doesn't turn it on.

## Announcements

Status changes, such as Tab focus mode or a host connecting, are spoken without moving focus. Most wait for what your
screen reader is saying. Those that stop you, such as typing that was not sent, come at once. A burst about one host or
one session merges into its latest message. Set Announcements to Brief to leave out the steps of connecting to a host.

Connection failures, lost connections and other problems also stay in the
[Notifications list](keyboard.md#notifications) until you dismiss them.

## Reading with review mode

Review mode is the whole scrollback and screen as a read-only text field, which you read with the arrow keys and your
screen reader's usual commands, and select from with Shift and the arrow keys. Open it with Option-F2 on macOS, Alt+F2
on Windows or Ctrl+Shift+F2 on Linux. [The terminal](terminal.md#review-mode) describes it.

## Accessibility help and this guide

- **Accessibility help** lists the shortcuts for where you are (the terminal, review mode or the session list), then
  those that work everywhere, with the shortcut each command has now. Press Option-F1 on macOS, Alt+F1 on Windows or
  Ctrl+Shift+F1 on Linux, or choose it in the Help menu. Its buttons open this guide and the quick start for your
  system's screen readers.
- **The user guide** opens with Help, then Terminal Remote Control Help, in a window of its own, as headings, lists and
  tables that screen readers read like any web page.

## Keyboard and focus

Every control works with the keyboard and has a visible focus ring. The terminal never traps focus: Command-F6, or
Ctrl+F6 on Windows and Linux, always leaves it, and [Tab focus mode](keyboard.md#tab-focus-mode) lets Tab leave it too.
Moving focus never switches the open session. Closing a dialog returns focus to where it was, and no question times out.

Every shortcut uses a modifier or a function key, and you can [change each one](keyboard.md#changing-a-shortcut).

Everything you can do by dragging has another way: the sidebar's edge moves with the arrow keys or a number in Settings,
sessions move with Move up and Move down in their actions, and review mode selects text from the keyboard.

## Sound cues

Sound cues are off until you turn them on in [Settings](settings.md#sound), where you also set their volume. Each is
shorter than a second. None is the only sign of what happened:

| What happened                           | Sound                               | What TRC also says or shows                                    |
| --------------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
| The open session rang the bell          | One high tone                       | Says it, and shows "Bell" in the status bar                    |
| A host connected or reconnected         | Two rising tones                    | Says it, and shows the host's state as an icon and text        |
| A connection was lost                   | Two falling tones                   | Says it, shows the host's state, and lists it in Notifications |
| A connection failed                     | Two lower falling tones             | Says it or opens a dialog, and lists it in Notifications       |
| Typing was not sent                     | One low tone                        | Says it, and shows it over the terminal                        |
| A command in the open session failed    | Two short low tones                 | Says its exit code, and shows it in the status bar             |
| A command in the open session succeeded | One short high tone, off by default | Shows it in the status bar                                     |

Events in background sessions have no sound. They are announced, shown on the session's row, and posted as a
notification if you ask for that.

## Contrast, color and size

- **Themes.** In every theme, text has at least 4.5 to 1 contrast, and focus rings, borders and the cursor at least 3
  to 1. Midnight, the default, and the high-contrast themes have more. See [Themes](settings.md#themes).
- **Programs' colors.** TRC adjusts the colors programs choose in the terminal to keep at least 4.5 to 1, or 7 to 1 if
  you ask for it. Text a program prints as dim is the exception: it can fall below that.
- **Color is never the only sign.** States have a shape or an icon and text.
- **Size.** The terminal's text goes from 50% to 200%, and the whole window zooms. In a narrow or zoomed window the
  sidebar becomes a panel, so the window doesn't scroll sideways.
- **Fonts.** TRC embeds Atkinson Hyperlegible Next for the interface and Intel One Mono for the terminal.

## Motion

Nothing flashes, the bell included. The cursor doesn't blink unless you turn that on; then it stops after 5 seconds
without typing. While your system reduces motion, TRC plays no animation and the cursor never blinks. When you scroll
back, new output doesn't move the terminal.

## Voice control, dictation and input methods

- **Voice control.** Every control has a name that holds the text it shows, so you can choose it by that name, for
  example "Click New session on devbox".
- **Dictation and input methods** enter text at the terminal's cursor. A correction of a word at the cursor reaches the
  shell as the matching edit, and TRC refuses one it can't make and says so.

## What was tested, and how

Two kinds of tests stand behind this page, and they don't tell the same things.

- **By hand** means that a person used TRC with the tool.
- **Automated checks** read the running app on macOS, Windows and Linux through the interfaces assistive technology
  uses, with the calls it makes: the terminal's name, text, caret and selection, review mode, and the text under the
  pointer. Most run on every change; those on a GNOME desktop run before a release. They can't tell how speech sounds,
  whether something is said twice, or what a tool does with what it reads.

| Tool                        | By hand                                                                                                                                                                                                                                                    | Automated checks                                                                                                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VoiceOver                   | Yes, on version 0.3: quitting, launching, lost connections, and sessions shared with another computer. All passed. No check is recorded for what later versions added, such as sessions on the Mac itself, moving between commands and background sessions | Text, caret, selection and the text under the pointer                                                                                                                     |
| NVDA                        | Only informally, on version 0.8. NVDA's mouse tracking read nothing then; 0.8.1 fixed it, as the automated checks show                                                                                                                                     | Text, caret, selection and the text under the pointer, through the interfaces NVDA uses, and that announcements are sent                                                  |
| JAWS                        | No                                                                                                                                                                                                                                                         | Text, caret, selection and the text under the pointer, through the interfaces JAWS uses. Whether JAWS speaks TRC's announcements is not known                             |
| Narrator                    | Only informally, on version 0.8                                                                                                                                                                                                                            | Text, caret, selection and the text under the pointer, through the interface Narrator uses, and that announcements are sent                                               |
| Orca                        | No. Nobody has listened to it with TRC                                                                                                                                                                                                                     | Text, caret, selection and the text under the pointer, and that announcements are sent. Orca itself also ran on a test desktop, where what it sent to its speech was read |
| Braille displays            | No                                                                                                                                                                                                                                                         | None                                                                                                                                                                      |
| macOS Zoom                  | Yes, on version 0.3: it followed focus through the dialogs. It followed the cursor in a trial before 0.1                                                                                                                                                   | The cursor's position on the screen                                                                                                                                       |
| Windows Magnifier           | Only informally, on version 0.8. At times it stopped following focus                                                                                                                                                                                       | The cursor's position, and the text its read aloud asks for                                                                                                               |
| GNOME Magnifier             | No                                                                                                                                                                                                                                                         | The magnifier itself runs on a test desktop and follows the cursor as text is typed                                                                                       |
| KDE Zoom                    | No                                                                                                                                                                                                                                                         | None                                                                                                                                                                      |
| Voice Control               | No                                                                                                                                                                                                                                                         | None with the tool                                                                                                                                                        |
| Voice Access                | No                                                                                                                                                                                                                                                         | None with the tool                                                                                                                                                        |
| Dictation and input methods | On macOS, dictation and a Japanese input method, in a trial of the terminal before 0.1. No check is recorded since                                                                                                                                         | That composed text and corrections reach the shell once                                                                                                                   |
| Keyboard only               | Yes, on version 0.3, with macOS' Full Keyboard Access, through every dialog that version added                                                                                                                                                             | Moving between regions, Tab focus mode, Send next key, the dialogs and the menus                                                                                          |

The app was also tried as a whole on macOS before 0.2 came out, without a record of each check. The interface is checked
against the automatic WCAG 2.2 A and AA rules of axe-core, and the contrast of every theme is measured in the tests.

So on Windows and Linux, and with braille and voice control anywhere, treat the guides as what TRC is built to do, not
as what someone confirmed. If something doesn't work with your tool, please
[report it](https://github.com/renatorroliveira/terminal-remote-control/issues) with the tool's name and version.

## Known limits

- Windows Magnifier's view sometimes stops moving with the keyboard focus. Switch to another window and back with
  Alt+Tab to bring it back. Using its read aloud in the terminal was one thing that set it off.
- On a Linux desktop with Wayland, in a window that isn't maximized, Orca's mouse review can miss the word under the
  pointer, though it finds the right line.
- Assistive technology sees the first 5,000 lines of a longer selection in the terminal, and the part around the caret
  in review mode. Copying takes all of it.
- Text that a program prints as dim can have less contrast than you asked for.
