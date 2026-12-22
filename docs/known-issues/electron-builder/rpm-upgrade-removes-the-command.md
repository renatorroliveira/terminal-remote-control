# Upgrading an rpm removes the program's command

| Field               | Value                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-builder                                                                                                                                      |
| Affects             | Fedora, openSUSE and others with rpm; electron-builder 26.18.0                                                                                        |
| Who is hurt         | Everyone who upgrades such a package                                                                                                                  |
| Upstream            | [electron-builder#7326](https://github.com/electron-userland/electron-builder/issues/7326), closed as not planned by a bot in January 2026, not fixed |
| Evidence            | Our package checks                                                                                                                                    |
| Drop the workaround | Once the script can tell an upgrade from a removal                                                                                                    |

## What goes wrong

On an upgrade rpm first installs the new version and then runs the old version's removal script. electron-builder uses the
same script for deb and rpm, and it removes the command and the AppArmor profile that the new version has just installed.
The app is there, and can't be started from a terminal.

## Example

```sh
sudo rpm --install app-1.0.rpm
sudo rpm --upgrade app-1.1.rpm
command -v app   # nothing
```

## Our workaround

Our own script removes only what no newer version uses: `apps/desktop/resources/linux/after-remove.sh` (P-145).
`tools/verify-artifact/rpm-install.sh` upgrades the package and looks for the command.

## References

- [The script](https://github.com/electron-userland/electron-builder/blob/electron-builder@26.18.0/packages/app-builder-lib/templates/linux/after-remove.tpl#L7)
