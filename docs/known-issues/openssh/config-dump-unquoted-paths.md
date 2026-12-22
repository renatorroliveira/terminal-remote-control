# `ssh -G` prints lists of paths that can't be read back

| Field               | Value                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------ |
| Fix belongs in      | OpenSSH, `readconf.c`                                                                      |
| Affects             | Every platform, OpenSSH up to `master` on 2026-12-22; seen with 9.5p2                      |
| Who is hurt         | Programs that ask ssh for its settings, for users with a space in a folder name            |
| Upstream            | No report found, 2026-12-22. Searching OpenSSH's bug tracker needs a login, so we couldn't |
| Evidence            | Seen on Windows; the cause is in the source                                                |
| Drop the workaround | Once the paths are quoted or printed one per line                                          |

## What goes wrong

`ssh -G host` prints the settings ssh would use. `UserKnownHostsFile`, `GlobalKnownHostsFile` and `RevokedHostKeys` can hold
several files, which it prints on one line, separated by spaces and without quotes. If a path contains a space, there is no
telling where one ends. On Windows, where profile folders often have a space, that happens a lot.

## Example

```sh
ssh -G -o 'UserKnownHostsFile="/tmp/one file" /tmp/two' localhost | grep -i userknownhostsfile
# userknownhostsfile /tmp/one file /tmp/two
```

## Our workaround

The app reads only `UserKnownHostsFile`, and joins each word that doesn't start like a path onto the one before
(`apps/desktop/src/connection-host/ssh/client-checks.ts`, spike [S9](../../spikes/S9.md)). `client-checks.test.ts` guards it.

## References

- [Where the list is printed](https://github.com/openssh/openssh-portable/blob/322d4b6ad0de0bfaa431cc5f5414245c639f8769/readconf.c#L3795)
