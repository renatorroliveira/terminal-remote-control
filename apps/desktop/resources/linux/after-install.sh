#!/bin/sh
# Runs after the deb or the rpm is installed: adds the command, and the AppArmor profile that lets the app's sandbox use
# user namespaces on Ubuntu 24.04 and later (P-124, P-145). electron-builder's own script also makes chrome-sandbox
# set-user-ID root where namespaces are off, which this product never does (SEC-07.1): it says what is missing instead.
app='/opt/${sanitizedProductName}'
command='/usr/bin/${executable}'

if command -v update-alternatives >/dev/null 2>&1; then
    if [ -L "$command" ] && [ "$(readlink "$command")" != '/etc/alternatives/${executable}' ]; then
        rm -f "$command"
    fi
    update-alternatives --install "$command" '${executable}' "$app/${executable}" 100 ||
        ln -sf "$app/${executable}" "$command"
else
    ln -sf "$app/${executable}" "$command"
fi

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications || true
fi

# Older versions of AppArmor, as on Ubuntu 22.04, neither know the profile's rules nor need it.
if command -v apparmor_parser >/dev/null 2>&1 && apparmor_status --enabled >/dev/null 2>&1 &&
    apparmor_parser --skip-kernel-load --debug "$app/resources/apparmor-profile" >/dev/null 2>&1; then
    cp -f "$app/resources/apparmor-profile" '/etc/apparmor.d/${executable}'
    # An image built in a chroot gets the profile, which its first boot loads.
    if ! { [ -x /usr/bin/ischroot ] && /usr/bin/ischroot; }; then
        apparmor_parser --replace --write-cache --skip-read-cache '/etc/apparmor.d/${executable}' || true
    fi
fi

if [ "$(cat /proc/sys/user/max_user_namespaces 2>/dev/null)" = 0 ] ||
    [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null)" = 0 ]; then
    echo 'Terminal Remote Control: unprivileged user namespaces are off, and the app cannot start without them.' >&2
    echo 'Set user.max_user_namespaces above 0, and kernel.unprivileged_userns_clone to 1 where it exists.' >&2
fi
exit 0
