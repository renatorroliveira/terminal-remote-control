#!/bin/sh
# Checks an rpm where rpm distributions would install it (P-118, P-145): run as root in a container of one, such as
#   docker run --rm -v "$PWD:/repo:ro" fedora:45 /repo/tools/verify-artifact/rpm-install.sh /repo/<the rpm>
# It installs with its dependencies, finds every library it loads, keeps its command through an upgrade, which runs the
# old version's removal script after the new version's install, and leaves nothing behind once removed.
set -eu
package=$1
app='/opt/Terminal Remote Control'
command=/usr/bin/terminal-remote-control-desktop

fail() {
    echo "✗ $*" >&2
    exit 1
}

check() {
    [ "$(readlink -f "$command")" = "$app/terminal-remote-control-desktop" ] || fail "no $command $1"
    missing=$(ldd "$app/terminal-remote-control-desktop" | grep 'not found' || true)
    [ -z "$missing" ] || fail "libraries missing $1: $missing"
    [ -f /usr/share/applications/dev.trc.desktop.desktop ] || fail "no desktop entry $1"
    # Docker lets no program make a user namespace, where electron-builder's own script would set this up as root's.
    [ -z "$(find "$app" -perm /6000)" ] || fail "a set-user-ID file $1"
}

# Neither tool knows the package's signature, which E8 adds (SEC-04.1).
if command -v dnf >/dev/null; then
    dnf install -y -q --nogpgcheck "$package"
else
    # The image has no `find`, which `check` needs.
    zypper --non-interactive --quiet --no-gpg-checks install --allow-unsigned-rpm "$package" findutils
fi
command -v find >/dev/null || fail 'no find to look for set-user-ID files with'
check 'after the install'
rpm --upgrade --force --nosignature "$package"
check 'after an upgrade'
rpm --erase terminal-remote-control
left=$(find /usr/share/man -name 'terminal-remote-control*')
if [ -e "$app" ] || [ -L "$command" ] || [ -e /etc/apparmor.d/terminal-remote-control-desktop ] || [ -n "$left" ]; then
    fail 'removing the package left files behind'
fi
# shellcheck disable=SC1091
. /etc/os-release
echo "✓ $package installs, upgrades and uninstalls on $PRETTY_NAME"
