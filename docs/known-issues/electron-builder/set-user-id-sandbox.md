# The installer makes Chromium's sandbox helper run as root

| Field               | Value                                                                                                                                                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-builder                                                                                                                                                                                                                                                                    |
| Affects             | Linux, deb and rpm; electron-builder 26.18.0                                                                                                                                                                                                                                        |
| Who is hurt         | Users who don't want a set-user-ID program installed for a desktop app                                                                                                                                                                                                              |
| Upstream            | Intended, and no way to refuse it. [#7545](https://github.com/electron-userland/electron-builder/issues/7545) questioned it and was closed by a bot in 2023. Related: [#10657](https://github.com/electron-userland/electron-builder/issues/10657), open, would do it in more cases |
| Evidence            | Our package checks                                                                                                                                                                                                                                                                  |
| Drop the workaround | Once there is an option to refuse it                                                                                                                                                                                                                                                |

## What goes wrong

Chromium's sandbox needs unprivileged user namespaces, or a helper that runs as root. If the package's script finds no
namespaces, it makes `chrome-sandbox` set-user-ID root without telling the user.

## Example

Install any deb built by electron-builder in a container without user namespaces, then:

```sh
find /opt -perm /4000   # …/chrome-sandbox
```

## Our workaround

Our own script never sets that bit. It installs an AppArmor profile where one is needed and says what is missing otherwise:
`apps/desktop/resources/linux/after-install.sh` (P-145, SEC-07.1). `pnpm verify:artifact` refuses a package that has one.

## References

- [The script](https://github.com/electron-userland/electron-builder/blob/electron-builder@26.18.0/packages/app-builder-lib/templates/linux/after-install.tpl#L14)
