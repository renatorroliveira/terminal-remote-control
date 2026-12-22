# `unzip` disappeared from Git Bash (Git for Windows)

| Field               | Value                                                                                                                                                                                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | Git for Windows: restored, for the version after 2.56.1(2)                                                                                                                                                                                                                  |
| Affects             | Git for Windows 2.56.1(2), and GitHub's Windows runners with it                                                                                                                                                                                                             |
| Who is hurt         | Build scripts that unpack zip files                                                                                                                                                                                                                                         |
| Upstream            | [runner-images#15504](https://github.com/actions/runner-images/issues/15504), open since 2026-12-10. Git for Windows' [notes for its next version](https://github.com/git-for-windows/build-extra/blob/4393889d6dc5efc9f377d8cc608027fb3237e206/ReleaseNotes.md) restore it |
| Evidence            | Our CI                                                                                                                                                                                                                                                                      |
| Drop the workaround | Once the runners have the next Git for Windows. PowerShell's way works everywhere, so it can also stay                                                                                                                                                                      |

## What goes wrong

Git Bash had `unzip` only because another part needed it. When that part went, so did `unzip`, and scripts that rely on it
fail with "command not found".

## Example

```sh
unzip archive.zip   # in Git Bash: command not found
```

## Our workaround

CI unpacks zips with PowerShell's `Expand-Archive`: `.github/actions/windows-rust/action.yml`.
