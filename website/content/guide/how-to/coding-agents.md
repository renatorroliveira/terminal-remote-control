---
title: 'How to use it with coding agents'
description: 'Run Claude Code and similar programs in TRC: read long answers, find out when an agent needs you, and keep one session for each task.'
weight: 330
---

This page is for people who work with a coding agent that runs in a terminal, such as Claude Code, with or without a
screen reader. With Terminal Remote Control (TRC) you can leave an agent working on your computer or on a host, do
something else, find out when it needs you, and read its long answers as text. The steps use Claude Code as the example;
what TRC does is the same for any program.

## Settings to change

Open Settings with Command-, (comma) on macOS, or Ctrl+, (comma) on Windows and Linux.

| Setting                                               | Value                                | Why                                                                                                                                                                        |
| ----------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Announce a bell, under Background sessions            | On, the default                      | With a screen reader, TRC says when an agent in a session you don't have open rings the bell                                                                               |
| Notify of a bell, under Background sessions           | On                                   | Your system shows it too, so you notice it from another app                                                                                                                |
| Notify of a long command that finishes                | On, if you run agents as one command | A command that prints an answer and ends, such as `claude -p`, is a long command to TRC. It needs [shell integration](../commands.md)                                      |
| New sessions start in, under Sessions                 | The open session's folder            | A second agent, or a shell beside the first, starts in the same project                                                                                                    |
| Scrollback lines, under Sessions                      | More than 10,000 for long work       | You can read further back. It counts for sessions you create afterwards                                                                                                    |
| Ask before pasting more than one line, under Sessions | On, the default                      | You see what a pasted prompt holds before the agent gets it. Leave it on: it is one switch for all sessions, and without it a shell may run each line you paste by mistake |

With a screen reader, also look at these:

| Setting                                                            | Value           | Why                                                                                      |
| ------------------------------------------------------------------ | --------------- | ---------------------------------------------------------------------------------------- |
| Screen-reader mode, under Speech and announcements                 | Automatic or On | TRC speaks what the agent prints                                                         |
| Lines a second before output is summarized, under the same section | 20, the default | A long answer that arrives at once is counted, not read out; raise it to hear more of it |

### Settings in Claude Code

**A bell when it needs you.** Outside its screen reader mode, Claude Code rings the bell in TRC only if you ask it to.
Set `preferredNotifChannel` in `~/.claude/settings.json` on the computer where Claude Code runs. It then rings when it
finishes a task or waits for your permission, and you seem to be away:

```json
{
    "preferredNotifChannel": "terminal_bell"
}
```

**With a screen reader,** start it with `claude --ax-screen-reader`, or set `"axScreenReader": true` in the same file
for every session. It then prints plain text with a label before each part, such as `claude:` or `Permission Required:`,
turns menus into numbered lists, and rings the bell when it finishes a reply or needs an answer.

**With a magnifier,** set the environment variable `CLAUDE_CODE_ACCESSIBILITY` to `1`, which keeps the terminal's cursor
visible for the magnifier to follow. Setting `prefersReducedMotion` to `true` in the file calms its animations.

## Step by step

1. Create a session for the task. Press Shift-Command-T on macOS, or Ctrl+Shift+Space on Windows and Linux. Choose the
   host, type the project's folder and a name such as `docs agent`, and choose Create. The name is what you hear and
   search for later.
2. Type `claude`, or `claude --ax-screen-reader`, and press Return (Enter).
3. Write your prompt. Shift-Return (Shift+Enter) starts a new line in Claude Code 2.1.269 or later, as TRC sends it as a
   key of its own. Ctrl+J does in any version. Return (Enter) sends the prompt.
4. To paste a longer prompt, press Command-V, or Ctrl+Shift+V. For several lines, TRC shows the text and asks first;
   choose Paste.
5. Go on with something else in another session. Press Command-T, or Ctrl+Shift+T, for a new one. The agent's session
   keeps running in the background, and TRC doesn't read it out.
6. When the agent rings the bell, its row in the session list shows "bell", and your system shows a notification if you
   turned that on. With a screen reader, TRC says "Session docs agent on devbox: bell.". Choose the notification, or press Command-P
   (Ctrl+Shift+G), type part of the name and press Return (Enter).
7. Read a long answer in review mode. Press Option-F2 on macOS, Alt+F2 on Windows or Ctrl+Shift+F2 on Linux. The text
   stays still while the agent goes on printing. Move with the arrow keys and select with Shift; copy with Command-C, or
   Ctrl+Shift+C.
8. To jump to a part of it, press Command-F, or Ctrl+Shift+F, and type a word. In Claude Code's screen reader mode,
   search for a label, such as `claude:`, and press Return (Enter) to go back from one answer to the one before.
9. Press Escape to close Find, and again to return to the terminal. Answer the agent there.
10. Quit TRC when you like, with Command-Q or Alt+F4. The agent keeps working, except on [some Linux hosts](../sessions.md#hosts-that-end-your-programs), and its session shows what it printed when you open TRC again.

## Good to know

- **One session for each task.** Each has its own name, bell and place in the list, and you can mute them one by one:
  Shift-Command-A, or Ctrl+Shift+A, stops TRC speaking the open session's output. Muting doesn't stop its bell being
  announced.
- **The bell of the open session.** Notifications from your system come only for sessions that aren't open. Before you
  go to another app, open another session, and the agent's bell will post one.
- **Drawn interfaces.** An agent that redraws its text all the time makes for noisy speech, as TRC speaks what changes.
  Use the agent's own screen reader mode if it has one, or mute the session and read in review mode.
- **Full-screen agents.** While a program draws on a full screen of its own, the scrollback doesn't grow, and review
  mode holds only that screen. Read further back with the program's own keys, or run it without its full-screen mode.
- **Programs that use the mouse** get your clicks. On Windows and Linux, hold Shift to select text with a drag; on
  macOS, select in review mode.
- **Copying from the agent.** If the agent copies text itself through the terminal (OSC 52), nothing reaches your
  clipboard until you turn on "Programs may write the clipboard (OSC 52)" for its host in Settings. Do that only for
  hosts you trust.
- **The host restarts.** TRC brings the session back in the same folder below its saved text, and doesn't start the
  agent again. See [After a restart](../restore.md).
- **Links in answers** open with Command-click or Ctrl+click, or from the list that Shift-Command-O (Ctrl+Shift+O)
  shows. TRC shows the whole address first, as the agent's text may say something else.
- **What was tested.** TRC was used with Claude Code on macOS while it was built, and an automated test checks that
  Shift-Return arrives as a key of its own. Nobody has recorded a test of an agent with a screen reader.

See also [Background sessions](../background-sessions.md), [Review mode](../terminal.md#review-mode),
[Settings](../settings.md) and [long-running work](long-running-work.md).
