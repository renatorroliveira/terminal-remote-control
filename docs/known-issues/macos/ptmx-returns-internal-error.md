# Opening several terminals at once can fail with an unknown error

| Field               | Value                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | macOS, the kernel (XNU)                                                                                                                  |
| Affects             | macOS, up to 27.0 by others' reports                                                                                                     |
| Who is hurt         | Programs that open many pseudo-terminals at the same time                                                                                |
| Upstream            | No public report by Apple. Another project measured it and wrote [a report for Apple](https://github.com/gold-silver-copper/fux/pull/64) |
| Evidence            | Seen in our tests; the cause is in Apple's source                                                                                        |
| Drop the workaround | Once the oldest macOS we support doesn't do it                                                                                           |

## What goes wrong

Two programs that open `/dev/ptmx` at the same moment can be given the same terminal. The kernel notices and tries again,
but after 10 tries it lets an internal code out: `open` fails with the error number -6, `EREDRIVEOPEN`, which no
documentation mentions.

## Example

Open `/dev/ptmx` from 16 threads in a loop. Now and then `errno` is -6. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

The daemon tries up to 16 times when it sees that number: `crates/trcd/src/holder/pty.rs`, with a test beside it.

**Not covered:** the project above describes a second fault, where `grantpt` sometimes never returns. We haven't seen it.

## References

- Apple's source: [the code](https://github.com/apple-oss-distributions/xnu/blob/xnu-12377.121.6/bsd/sys/errno.h#L280),
  [where it comes from](https://github.com/apple-oss-distributions/xnu/blob/xnu-12377.121.6/bsd/kern/tty_dev.c#L496),
  [the 10 tries](https://github.com/apple-oss-distributions/xnu/blob/xnu-12377.121.6/bsd/vfs/vfs_vnops.c#L788)
