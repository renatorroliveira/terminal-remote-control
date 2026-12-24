#!/bin/sh
# Checks the ebuild where Gentoo would install it (P-149): run as root in a stage3 container with a Portage tree, given
# the overlay `node tools/release/gentoo.ts` made and the folder of debs it made it from, such as
#   docker create --name tree gentoo/portage
#   docker run --rm --volumes-from tree -v "$PWD:/repo:ro" gentoo/stage3 \
#       /repo/tools/verify-artifact/ebuild-install.sh /repo/<the overlay> /repo/<the debs>
# Its dependencies resolve in that tree, its Manifest matches the debs, and it installs and uninstalls whole,
# with no set-user-ID file. The dependencies themselves, a desktop's worth of packages, are not built.
set -eu
overlay=$1
debs=$2
name=terminal-remote-control
package=gui-terms/$name
app=/opt/$name
command=/usr/bin/$name-desktop

fail() {
    echo "✗ $*" >&2
    exit 1
}

[ -d /var/db/repos/gentoo/profiles ] || fail 'no Portage tree in /var/db/repos/gentoo'
cp -r "$overlay" "/var/db/repos/$name-overlay"
mkdir -p /etc/portage/repos.conf /etc/portage/package.accept_keywords /var/cache/distfiles
printf '[%s]\nlocation = /var/db/repos/%s\nauto-sync = no\n' "$name-overlay" "$name-overlay" >/etc/portage/repos.conf/$name.conf
echo "$package" >/etc/portage/package.accept_keywords/$name
cp "$debs"/$name-*.deb /var/cache/distfiles/

# A container cannot nest Portage's own sandboxes.
export FEATURES='-ipc-sandbox -network-sandbox -pid-sandbox -mount-sandbox -sandbox -usersandbox'
emerge --pretend --quiet --autounmask=y "$package" >/tmp/resolved 2>&1 || true
grep -q "$package" /tmp/resolved || fail "it does not resolve: $(tail -n 20 /tmp/resolved)"
if grep -q 'there are no ebuilds to satisfy' /tmp/resolved; then
    fail "a dependency is not in the tree: $(grep -A 3 'no ebuilds' /tmp/resolved)"
fi
emerge --nodeps --quiet "$package" >/tmp/merged 2>&1 || fail "it does not install: $(tail -n 30 /tmp/merged)"
[ "$(readlink -f "$command")" = "$app/$name-desktop" ] || fail "no $command"
[ -x "$app/$name-desktop" ] || fail 'the program cannot run'
[ -x "$app/resources/bin/askpass" ] || fail 'the ssh helper cannot run'
grep -q "^Exec=$command " /usr/share/applications/dev.trc.desktop.desktop || fail 'no desktop entry'
[ -z "$(find "$app" -perm /6000)" ] || fail 'it holds a set-user-ID file'
for page in "man1/$name-desktop.1" "man7/$name.7"; do
    ls "/usr/share/man/$page"* >/dev/null 2>&1 || fail "no man page $page"
done
emerge --unmerge --quiet "$package" >/dev/null 2>&1 || fail 'it does not uninstall'
if [ -e "$app" ] || [ -L "$command" ] || [ -n "$(find /usr/share/man -name "$name*")" ]; then
    fail 'removing it left files behind'
fi
echo "✓ the ebuild resolves, installs and uninstalls on $(cat /etc/gentoo-release)"
