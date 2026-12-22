# A program in a pseudoconsole writes to its creator's redirected output

| Field               | Value                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Windows, or at least its documentation                                                                                                                                                                   |
| Affects             | Windows 10 and 11                                                                                                                                                                                        |
| Who is hurt         | Programs that create a pseudoconsole while their own output goes to a file or a pipe                                                                                                                     |
| Upstream            | [terminal#11276](https://github.com/microsoft/terminal/issues/11276), closed with this workaround; the documentation issue [#4585](https://github.com/microsoft/terminal/issues/4585) is open since 2020 |
| Evidence            | Seen in our daemon on Windows                                                                                                                                                                            |
| Drop the workaround | Not expected                                                                                                                                                                                             |

## What goes wrong

A process created with `PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE` should use the pseudoconsole. If the creator's own standard
handles are redirected, the new process gets copies of those instead, and its output goes to the creator's file or pipe.
Nothing appears in the terminal.

## Example

Run any ConPTY sample with its output redirected, such as `sample.exe > out.txt`. The child's output lands in `out.txt`. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

Set `STARTF_USESTDHANDLES` and leave the three handles null: `crates/trcd/src/holder/conpty.rs` (S15). The tests of the
holder cover it, as they run with redirected output.

## References

- [The workaround, from the terminal team](https://github.com/microsoft/terminal/issues/11276#issuecomment-923207186)
- Our measurements: [spike S15](../../spikes/S15.md)
