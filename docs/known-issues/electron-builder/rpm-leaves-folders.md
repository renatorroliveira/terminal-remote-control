# Removing an rpm leaves empty folders behind

| Field               | Value                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-builder, which doesn't use fpm's option for it                                                                           |
| Affects             | Fedora, openSUSE and others with rpm; electron-builder 26.18.0                                                                    |
| Who is hurt         | Tidy systems                                                                                                                      |
| Upstream            | No report found for electron-builder, 2026-12-22. fpm has [the option since 2013](https://github.com/jordansissel/fpm/issues/199) |
| Evidence            | Our package checks                                                                                                                |
| Drop the workaround | Once electron-builder passes the option itself                                                                                    |

## What goes wrong

The package lists its files, not its folders, so rpm doesn't know that the folders are its own and leaves them.

## Example

```sh
sudo rpm --erase app
ls -d /opt/App   # still there
```

## Our workaround

`fpm: ['--directories=…']` in `apps/desktop/electron-builder.yml`. `tools/verify-artifact/rpm-install.sh` checks that nothing
is left.
