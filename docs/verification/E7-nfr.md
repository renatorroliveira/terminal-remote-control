# E7 NFR verification and soak (ST-110)

Measured on 2026-12-22 UTC on Gentoo (kernel 6.18.35, OpenRC with elogind) on a 12th Gen Intel Core i9-12900K with
62 GiB, the processor E6 was measured on under Windows, against the Linux test hosts in Docker Engine 29.1.3 on the same
kernel, by `pnpm test:nfr`, then again with `TRC_NFR_HOST=local`. The app and the daemon are those of `fedb8ec`; later
commits change tests, documents and how the install script receives the daemon on a Mac. The app's test build ran in a
private X desktop (P-132), drawn in software, and percentiles are by nearest rank. The owner's own desktop and browser
were open, and nothing else of ours ran.

## What Linux changes

- **Every target is met but one row, which measures more than NFR-03 asks.** NFR-03 is the time until the interrupt is
  delivered. Pressed in the app, Ctrl+C reached the flooding program in 53 ms at p95. The row "until the program reports
  it" ends when the program's answer is back, behind all the output already on its way: 149 ms against 100 ms in the
  hosts' run, 85 ms in the local one, and 76 to 163 ms in 13 more. A one-off probe, not kept in the repo, split it for
  15 interrupts: 14 reached the program within 2 ms and one after 74 ms, and 0.5 to 1.9 MiB of output then arrived before
  the answer, at 12 to 22 MiB/s. The busiest process was one of the daemon's, probably the
  session's holder, whose terminal emulator reads all output: `top` cut its command line short.
- **E7 did not cause it.** The released 0.8.1, its app code and its daemon, measured 105 to 165 ms in five runs taken in
  turn with this version's 97 to 163 ms. E5 measured 3 to 28 ms on macOS, where the app took in 54 to 61 MiB/s.
  The suite's check failed on that row in the hosts' run here. **Owner, 2026-12-22:** NFR-03's target is the delivery,
  which the row "Ctrl+C in the app to SIGINT" measures; the suite still records the answer's time, without a target.
- **Test windows were drawn once a second at first.** On X11 Chromium draws a fully transparent window, as test builds
  open (D-27), about once a second; one that another window covers, or that lets clicks through, keeps 60 frames a second.
  The first run therefore measured about a second to the next frame. In the private desktop test windows now open opaque,
  and the runs below are from after that.
- **NFR-04** was measured as the time to the app's announcement, with screen-reader mode on and no Orca running. No run
  with Orca has timed its speech: pass 2 of [E7-manual-at.md](E7-manual-at.md) does, and no one has run it yet (P-123).

## The test hosts (`pnpm test:nfr`)

| ID     | Measurement                                                                                                                    | Value      | Target                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------- | -------------------------- |
| NFR-02 | trc-ubuntu: SSH round trip, ping to pong over the channel (median)                                                             | 0.3 ms     | —                          |
| NFR-02 | trc-ubuntu: keystroke to echo at the connection host, p99                                                                      | 2.5 ms     | ≤ 16.9 ms                  |
| NFR-02 | trc-latency: SSH round trip, ping to pong over the channel (median)                                                            | 101 ms     | —                          |
| NFR-02 | trc-latency: keystroke to echo at the connection host, p99                                                                     | 103 ms     | ≤ 118.1 ms                 |
| NFR-03 | trc-ubuntu: Ctrl+C under `python3` flood until the program reports it, p95                                                     | 149 ms     | ≤ 100 ms                   |
| S3b    | trc-ubuntu: output the app received under a 32 MiB flood, 1024 KiB credit window                                               | 20.6 MiB/s | —                          |
| S3b    | trc-ubuntu: time the program took to write the 32 MiB flood                                                                    | 488 ms     | never blocked (≤ 5,000 ms) |
| S3b    | trc-latency: output the app received under a 32 MiB flood, 1024 KiB credit window                                              | 3.4 MiB/s  | —                          |
| S3b    | trc-latency: time the program took to write the 32 MiB flood                                                                   | 544 ms     | never blocked (≤ 5,000 ms) |
| NFR-07 | trc-rocky paused: time until the app marks it disconnected                                                                     | 20.0 s     | ≤ 30 s                     |
| NFR-09 | trc-ubuntu: idle core, no sessions: resident memory                                                                            | 2.5 MiB    | ≤ 30 MB                    |
| NFR-09 | trc-ubuntu: idle core: CPU over 10 s                                                                                           | 0.0 %      | ≤ 0.5%                     |
| NFR-09 | trc-ubuntu: per session (largest holder plus the core's growth), 10 idle sessions                                              | 3.9 MiB    | ≤ 10 MB                    |
| NFR-10 | holder with the default 10,000 lines, full                                                                                     | 15.5 MiB   | bounded                    |
| NFR-10 | holder with the default 10,000 lines: growth after 40000 more lines                                                            | 0.5 MiB    | ≈ 0                        |
| NFR-10 | holder with the 100,000-line maximum, full                                                                                     | 107 MiB    | bounded                    |
| NFR-10 | holder with the 100,000-line maximum: growth after 300000 more lines                                                           | 4.0 MiB    | ≈ 0                        |
| NFR-09 | holder with the 100,000-line maximum: peak growth while a second client attaches from the start                                | 1.3 MiB    | ≤ 10 MB                    |
| NFR-09 | holder with the 100,000-line maximum, a full-screen program running: peak growth while a second client attaches from the start | 0.0 MiB    | ≤ 10 MB                    |
| NFR-09 | holder with the 100,000-line maximum, a full-screen program running: peak growth while the history follows the program's end   | 1.3 MiB    | ≤ 10 MB                    |
| NFR-09 | holder with the default 10,000 lines, a full-screen program running: peak growth while a second client attaches from the start | 0.0 MiB    | ≤ 10 MB                    |
| NFR-09 | holder with the default 10,000 lines, a full-screen program running: peak growth while the history follows the program's end   | 0.2 MiB    | ≤ 10 MB                    |
| NFR-05 | trc-ubuntu: create a session, with up to 100 running, p95                                                                      | 1.3 ms     | —                          |
| NFR-05 | trc-ubuntu: rename to session event, 100 sessions, p95                                                                         | 0.3 ms     | ≤ 250 ms                   |
| NFR-05 | trc-ubuntu: keystroke to echo with 101 sessions, p99                                                                           | 2.6 ms     | ≤ 16.8 ms                  |
| NFR-05 | 25 hosts: connect and install all at once                                                                                      | 0.5 s      | —                          |
| NFR-05 | 25 hosts: rename to session event, p95                                                                                         | 0.8 ms     | ≤ 250 ms                   |
| NFR-05 | 25 hosts: keystroke to echo, every keystroke on every host, p99                                                                | 2.2 ms     | ≤ 16.9 ms                  |
| NFR-08 | trc-ubuntu: output to its fdatasync'ed copy on disk, largest of 40 markers over a 1.2 MB flood                                 | 2.1 s      | ≤ 5 s                      |
| NFR-05 | trc-ubuntu: connected after a host restart to all 100 sessions restored and running                                            | 0.3 s      | —                          |
| NFR-05 | trc-ubuntu: host restart to all 100 sessions restored and running                                                              | 1.1 s      | —                          |
| SEC-08 | log files holding a typed, printed or environment canary                                                                       | 0.0 files  | 0                          |
| NFR-02 | trc-ubuntu: SSH round trip before the app types, ping to pong over the channel, p50                                            | 1.3 ms     | —                          |
| NFR-02 | trc-ubuntu: SSH round trip before the app types, ping to pong over the channel, p95                                            | 1.7 ms     | —                          |
| NFR-02 | trc-ubuntu: SSH round trip before the app types, ping to pong over the channel, p99                                            | 1.8 ms     | —                          |
| NFR-02 | trc-ubuntu: keystroke to its echo parsed in the app, p99                                                                       | 4.4 ms     | ≤ 18.4 ms                  |
| NFR-02 | trc-ubuntu: keystroke to its echo on the text surface (next frame), p99                                                        | 19.6 ms    | next frame                 |
| NFR-02 | trc-latency: SSH round trip before the app types, ping to pong over the channel, p50                                           | 102 ms     | —                          |
| NFR-02 | trc-latency: SSH round trip before the app types, ping to pong over the channel, p95                                           | 102 ms     | —                          |
| NFR-02 | trc-latency: SSH round trip before the app types, ping to pong over the channel, p99                                           | 102 ms     | —                          |
| NFR-02 | trc-latency: keystroke to its echo parsed in the app, p99                                                                      | 103 ms     | ≤ 118.5 ms                 |
| NFR-02 | trc-latency: keystroke to its echo on the text surface (next frame), p99                                                       | 105 ms     | next frame                 |
| NFR-01 | This computer: keystroke to its echo parsed in the app, p50                                                                    | 2.7 ms     | —                          |
| NFR-01 | This computer: keystroke to its echo parsed in the app, p95                                                                    | 3.6 ms     | —                          |
| NFR-01 | This computer: keystroke to its echo parsed in the app, p99                                                                    | 3.9 ms     | ≤ 16.7 ms                  |
| NFR-01 | This computer: keystroke to its echo on the text surface (next frame), p99                                                     | 18.6 ms    | next frame                 |
| NFR-03 | trc-ubuntu: Ctrl+C in the app to SIGINT in the flooding program, p95                                                           | 53.2 ms    | ≤ 100 ms                   |
| NFR-03 | trc-ubuntu: time between frames while the flood runs, p95                                                                      | 50.0 ms    | ≤ 100 ms                   |
| NFR-04 | trc-ubuntu, screen-reader mode: Return to the announcement of the output, p95                                                  | 112 ms     | ≤ 500 ms                   |
| NFR-04 | trc-ubuntu, shell integration: Return on a failing command to its announcement, p95                                            | 12.4 ms    | ≤ 500 ms                   |
| NFR-06 | interactive window to a restored host reconnecting, worst of 5                                                                 | 2.7 ms     | ≤ 1,000 ms                 |
| NFR-07 | trc-ubuntu: ssh killed to the terminal attached again, worst of 5                                                              | 324 ms     | ≤ 5,000 ms                 |
| NFR-06 | This computer: interactive window to its sessions listed as running, worst of 5                                                | 75.0 ms    | ≤ 1,000 ms                 |
| NFR-06 | launch to an interactive window (test build, Playwright included), worst of 5                                                  | 433 ms     | ≤ 2,000 ms                 |

## This computer (`TRC_NFR_HOST=local`)

The rows of that run that measure This computer: its daemon, installed in a scratch folder, ran detached.

| ID     | Measurement                                                                     | Value   | Target     |
| ------ | ------------------------------------------------------------------------------- | ------- | ---------- |
| NFR-09 | local: idle core, no sessions: resident memory                                  | 2.6 MiB | ≤ 30 MB    |
| NFR-09 | local: idle core: CPU over 10 s                                                 | 0.0 %   | ≤ 0.5%     |
| NFR-09 | local: per session (largest holder plus the core's growth), 10 idle sessions    | 4.0 MiB | ≤ 10 MB    |
| NFR-05 | local: create a session, with up to 100 running, p95                            | 1.8 ms  | —          |
| NFR-05 | local: rename to session event, 100 sessions, p95                               | 0.5 ms  | ≤ 250 ms   |
| NFR-05 | local: keystroke to echo with 101 sessions, p99                                 | 1.8 ms  | ≤ 16.8 ms  |
| NFR-01 | This computer: keystroke to its echo parsed in the app, p50                     | 2.7 ms  | —          |
| NFR-01 | This computer: keystroke to its echo parsed in the app, p95                     | 3.5 ms  | —          |
| NFR-01 | This computer: keystroke to its echo parsed in the app, p99                     | 4.2 ms  | ≤ 16.7 ms  |
| NFR-01 | This computer: keystroke to its echo on the text surface (next frame), p99      | 19.6 ms | next frame |
| NFR-06 | This computer: interactive window to its sessions listed as running, worst of 5 | 87.8 ms | ≤ 1,000 ms |
| NFR-06 | launch to an interactive window (test build, Playwright included), worst of 5   | 383 ms  | ≤ 2,000 ms |

## Soak (NFR-11)

From the same machine on the same day, after the measurements, for two hours. No scenario lost a session. Each one NFR-11
names ran its 1,000 cycles: quits and crashes at the ssh level, daemon kills and upgrades, and network flaps; the app
itself was launched 200 times besides, half on `trc-ubuntu` and half on This computer.

- **Fewer cycles than the suite's own** where NFR-11 sets no number: 60 logouts, not 1,000, which take 3.6 hours, and 30
  host restarts, not 100. E3 ran the 1,000 logouts.
- **Not run:** the LaunchAgent's soak, which needs a Mac (E4 ran it), and a soak of This computer's daemon registered with
  systemd or OpenRC, whose restarts `systemd.rs` and `openrc.rs` test once each.
- The daemon that ran and the one 0.9.0 ships come from the same Rust code. A few checks of ours, such as `pnpm check`,
  ran during the soak, so its times are upper bounds.

| ID     | Measurement                                                                                                                               | Value  | Target     |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- |
| NFR-11 | app launches on trc-ubuntu: sessions lost in 50 quits and 50 crashes                                                                      | 0.0    | 0          |
| NFR-11 | app launches on This computer: sessions lost in 50 quits and 50 crashes                                                                   | 0.0    | 0          |
| NFR-11 | daemon kill, detached on trc-ubuntu: sessions lost in 1000 cycles                                                                         | 0.0    | 0          |
| NFR-07 | daemon kill, detached on trc-ubuntu: connect again (ssh and daemon check), p95 of 1000                                                    | 219 ms | ≤ 5,000 ms |
| NFR-11 | daemon kill, under systemd with lingering on trc-systemd-linger: sessions lost in 1000 cycles                                             | 0.0    | 0          |
| NFR-07 | daemon kill, under systemd with lingering on trc-systemd-linger: connect again (ssh and daemon check), p95 of 1000                        | 428 ms | ≤ 5,000 ms |
| NFR-11 | daemon upgrade 0.2.0 to this build, detached on trc-ubuntu: sessions lost in 1000 cycles                                                  | 0.0    | 0          |
| NFR-07 | daemon upgrade 0.2.0 to this build, detached on trc-ubuntu: connect again (ssh and daemon check), p95 of 1000                             | 487 ms | ≤ 5,000 ms |
| NFR-11 | daemon upgrade 0.2.0 to this build, under systemd with lingering on trc-systemd-linger: sessions lost in 1000 cycles                      | 0.0    | 0          |
| NFR-07 | daemon upgrade 0.2.0 to this build, under systemd with lingering on trc-systemd-linger: connect again (ssh and daemon check), p95 of 1000 | 738 ms | ≤ 5,000 ms |
| NFR-11 | app quit (ssh connection closed) on trc-alpine: sessions lost in 1000 cycles                                                              | 0.0    | 0          |
| NFR-07 | app quit (ssh connection closed) on trc-alpine: connect again (ssh and daemon check), p95 of 1000                                         | 120 ms | ≤ 5,000 ms |
| NFR-11 | app crash (ssh process killed) on trc-rocky: sessions lost in 1000 cycles                                                                 | 0.0    | 0          |
| NFR-07 | app crash (ssh process killed) on trc-rocky: connect again (ssh and daemon check), p95 of 1000                                            | 242 ms | ≤ 5,000 ms |
| NFR-11 | network flap (connection stalled, then a new one) on trc-alpine: sessions lost in 1000 cycles                                             | 0.0    | 0          |
| NFR-07 | network flap (connection stalled, then a new one) on trc-alpine: connect again (ssh and daemon check), p95 of 1000                        | 119 ms | ≤ 5,000 ms |
| US-3.1 | trc-ubuntu: sessions lost or restored twice in 30 restarts                                                                                | 0.0    | 0          |
| US-3.1 | trc-ubuntu: host restart to every session restored and taking input, p95 of 30                                                            | 1.3 s  | —          |
| NFR-11 | logout without lingering (KillUserProcesses=no) on trc-systemd: sessions lost in 60 cycles                                                | 0.0    | 0          |
| NFR-07 | logout without lingering (KillUserProcesses=no) on trc-systemd: connect again (ssh and daemon check), p95 of 60                           | 264 ms | ≤ 5,000 ms |
