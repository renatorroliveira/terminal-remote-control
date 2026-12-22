# grep crashes when it ignores case (Git for Windows)

| Field               | Value                                                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Git for Windows: fixed in 2.56.1(2), with grep 3.12                                                                                                                             |
| Affects             | Windows; Git for Windows before 2.56.1(2), with grep 3.0                                                                                                                        |
| Who is hurt         | Git hooks and scripts                                                                                                                                                           |
| Upstream            | [git#2434](https://github.com/git-for-windows/git/issues/2434), closed in 2019; fixed by [MSYS2-packages#6679](https://github.com/msys2/MSYS2-packages/pull/6679) on 2026-11-20 |
| Evidence            | Seen in our hook. The reports are for `-F -i` together                                                                                                                          |
| Drop the workaround | Once we can expect that version everywhere                                                                                                                                      |

## What goes wrong

The `grep` that comes with Git for Windows ends with "Aborted" when asked to ignore case. In a hook that looks for forbidden
words, a crash can look like "nothing found".

## Example

```sh
echo Text | grep -F -i text   # Aborted
```

## Our workaround

The hook makes both sides lower case and compares exactly: `tools/git-hooks/denylist.sh`.
