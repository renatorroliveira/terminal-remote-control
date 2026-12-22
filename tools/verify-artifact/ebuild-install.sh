#!/bin/sh
# Checks the ebuild where Gentoo would install it (P-134): run as root in a stage3 container with a Portage tree, given a
# folder that holds the release's Gentoo repository archive and the debs it names, such as
#   docker create --name tree gentoo/portage
#   docker run --rm --volumes-from tree -v "$PWD:/repo:ro" gentoo/stage3 \
#       /repo/tools/verify-artifact/ebuild-install.sh /repo/<the folder>
# Its dependencies resolve in that tree, its Manifest matches the debs, and it installs and uninstalls whole,
# with no set-user-ID file. The dependencies themselves, a desktop's worth of packages, are not built.
set -eu
folder=$1
package=app-misc/trc-desktop-bin
app=/opt/trc-desktop-bin

fail() {
    echo "✗ $*" >&2
    exit 1
}

[ -d /var/db/repos/gentoo/profiles ] || fail 'no Portage tree in /var/db/repos/gentoo'
tar -xzf "$folder"/TRC-*-gentoo.tar.gz -C /var/db/repos
mkdir -p /etc/portage/repos.conf /etc/portage/package.accept_keywords /var/cache/distfiles
printf '[trc]\nlocation = /var/db/repos/trc-gentoo\nauto-sync = no\n' >/etc/portage/repos.conf/trc.conf
echo "$package" >/etc/portage/package.accept_keywords/trc
cp "$folder"/TRC-*.deb /var/cache/distfiles/

# A container cannot nest Portage's own sandboxes.
export FEATURES='-ipc-sandbox -network-sandbox -pid-sandbox -mount-sandbox -sandbox -usersandbox'
emerge --pretend --quiet --autounmask=y "$package" >/tmp/resolved 2>&1 || true
grep -q "$package" /tmp/resolved || fail "it does not resolve: $(tail -n 20 /tmp/resolved)"
if grep -q 'there are no ebuilds to satisfy' /tmp/resolved; then
    fail "a dependency is not in the tree: $(grep -A 3 'no ebuilds' /tmp/resolved)"
fi
emerge --nodeps --quiet "$package" >/tmp/merged 2>&1 || fail "it does not install: $(tail -n 30 /tmp/merged)"
[ "$(readlink -f /usr/bin/trc-desktop)" = "$app/trc-desktop" ] || fail 'no trc-desktop command'
[ -x "$app/trc-desktop" ] || fail 'the program cannot run'
[ -x "$app/resources/bin/askpass" ] || fail 'the ssh helper cannot run'
grep -q '^Exec=/usr/bin/trc-desktop ' /usr/share/applications/dev.trc.desktop.desktop || fail 'no desktop entry'
[ -z "$(find "$app" -perm /6000)" ] || fail 'it holds a set-user-ID file'
emerge --unmerge --quiet "$package" >/dev/null 2>&1 || fail 'it does not uninstall'
if [ -e "$app" ] || [ -L /usr/bin/trc-desktop ]; then
    fail 'removing it left files behind'
fi
echo "✓ the ebuild resolves, installs and uninstalls on $(cat /etc/gentoo-release)"
