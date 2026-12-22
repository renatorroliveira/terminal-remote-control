# A service whose supervisor was killed can't be started again (OpenRC)

| Field               | Value                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| Fix belongs in      | OpenRC                                                                                                |
| Affects             | Linux with OpenRC; measured with 0.63                                                                 |
| Who is hurt         | Services run by `supervise-daemon`, after a crash of the supervisor itself                            |
| Upstream            | No report found, 2026-12-22. Related: [openrc#215](https://github.com/OpenRC/openrc/issues/215), open |
| Evidence            | Reproduced in an Alpine container                                                                     |
| Drop the workaround | Once `start` starts an unsupervised service                                                           |

## What goes wrong

If the supervisor is killed, the service stays marked as started. `rc-service name start` prints a warning, does nothing, and
still reports success, so a script believes that all is well.

The supervised process itself lives on without a supervisor. `zap` doesn't end it, so a `start` after it runs a second copy
beside the first. End the old one yourself, or have the new one notice it.

This is only about a supervisor that was killed. One that gave up after too many restarts marks its service as stopped, and
starting it again works.

## Example

With a service that uses `supervisor=supervise-daemon`:

```sh
rc-service name start
pkill -9 supervise-daemo      # process names are cut at 15 characters
rc-service name status        # status: unsupervised, exit status 64
rc-service name start         # WARNING: name has already been started, exit status 0
rc-service name zap
rc-service name start         # starts it
```

## Our workaround

The daemon calls `zap` before every `start` of its service: `crates/trcd/src/registration.rs` (P-128).
A second
core does no harm: it waits for the lock of the first and gives up. OpenRC starts it again up to ten times and then marks
the service as stopped, while the first core goes on serving, unsupervised. No test kills the supervisor;
`crates/trcd/tests/openrc.rs` tests the registration.

## References

- [What `start` checks](https://github.com/OpenRC/openrc/blob/e65a0cd8cd70221862c6b1464bd342763e2458c0/src/openrc-run/openrc-run.c#L585)
