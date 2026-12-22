#!/bin/sh
# Runs after the deb or the rpm is removed: takes away the command and the AppArmor profile its install added (P-145).
# electron-builder's own script also runs in full when an rpm is upgraded, after the new version's install, and would
# take both away from the version just installed: rpm then passes the number of versions that stay, 1 or more. dpkg
# passes the name of its action, and runs the new version's install script after this one.
case "$1" in
    [1-9]*) exit 0 ;;
esac

if command -v update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}' || true
fi
if [ -L '/usr/bin/${executable}' ] && [ ! -e '/usr/bin/${executable}' ]; then
    rm -f '/usr/bin/${executable}'
fi

profile='/etc/apparmor.d/${executable}'
if [ -f "$profile" ]; then
    if command -v apparmor_parser >/dev/null 2>&1; then
        apparmor_parser --remove "$profile" >/dev/null 2>&1 || true
    fi
    rm -f "$profile"
fi
exit 0
