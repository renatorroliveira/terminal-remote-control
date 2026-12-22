# A folder that SYSTEM can't open can't be renamed

| Field               | Value                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Windows, if it is a defect: Microsoft has said nothing about it                                                                           |
| Affects             | Windows 11 build 26300 (26H2). GitHub's runners, on other builds, are not affected                                                        |
| Who is hurt         | Programs that keep private folders for one user only                                                                                      |
| Upstream            | No Microsoft report found, 2026-12-22. Another project met the same: [opencodex#9840](https://github.com/lidge-jun/opencodex/issues/9840) |
| Evidence            | Seen on a Windows 11 PC of that build                                                                                                     |
| Drop the workaround | We keep it: letting SYSTEM in costs nothing                                                                                               |

## What goes wrong

Give a folder permissions for one user alone, with inheritance from above switched off. On this build, renaming a folder
inside it fails with "Access is denied" (error 5), although the user has full control. The inner folder has inherited
permissions that don't include SYSTEM. Files can still be renamed, and so can folders that SYSTEM may open.

It broke our installer, whose last step renames a finished folder into place.

## Example

```bat
mkdir private
icacls private /inheritance:r /grant:r "%USERNAME%:(OI)(CI)F"
mkdir private\one
ren private\one two
```

The last line fails on an affected build. After `icacls private /grant "*S-1-5-18:(OI)(CI)F"` it works.
We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

Private folders grant the user and SYSTEM. SYSTEM is Windows itself, which can reach every file anyway:
`crates/trcd/src/windows_acl.rs` (D-68). A test renames such a folder, which only means something on an affected build, so
another one checks the list of accounts.

## References

- Possibly the same change, for isolated apps only: [win32-app-isolation#99](https://github.com/microsoft/win32-app-isolation/issues/99), open
