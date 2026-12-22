# Programs started from an AppImage get its library paths

| Field               | Value                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | electron-builder's launcher, or AppImage                                                                                     |
| Affects             | Linux, AppImage; electron-builder 26.18.0                                                                                    |
| Who is hurt         | Apps that start other programs, such as terminals: those can load the wrong libraries                                        |
| Upstream            | [AppImageKit#396](https://github.com/AppImage/AppImageKit/issues/396), open since 2017. No report found for electron-builder |
| Evidence            | Our package checks                                                                                                           |
| Drop the workaround | Once the launcher keeps its variables from child processes                                                                   |

## What goes wrong

The launcher puts folders inside the AppImage at the front of `PATH`, `LD_LIBRARY_PATH`, `XDG_DATA_DIRS` and
`GSETTINGS_SCHEMA_DIR`. Every program the app starts inherits them. They point into a mount that disappears when the app
quits, while a shell started from it may live on.

## Example

From a terminal app packaged as an AppImage:

```sh
echo "$LD_LIBRARY_PATH"   # /tmp/.mount_App…/usr/lib:…
```

## Our workaround

The app cleans its environment as it starts, before it starts anything else:
`apps/desktop/src/main/appimage-environment.ts` (P-125). `appimage-environment.test.ts` guards it.

## References

- [What the launcher exports](https://github.com/electron-userland/electron-builder/blob/electron-builder@26.18.0/packages/app-builder-lib/src/targets/appimage/appImageUtil.ts#L274)
- [AppImageKit#616](https://github.com/AppImage/AppImageKit/issues/616), closed, about the same
