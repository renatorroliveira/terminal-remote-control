#!/bin/sh
# Runs the end-to-end specs that take one host in the Linux app with a Mac as that host (US-4.5, US-7.1.1, P-148). Runs in
# an Ubuntu 24.04 x64 VM, made from linux-vm.yaml on the Mac, as .github/workflows/mac-host.yml does. $1 is the
# repository, mounted from the Mac with its macOS daemon built and, in mac-host, a key that its account $2 takes.
set -eu
source=$1
user=$2
node=24.23.0
node_sha256=2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369
host=host.lima.internal
work=$HOME/trc

sudo sysctl -qw kernel.apparmor_restrict_unprivileged_userns=0
sudo apt-get update -q
sudo apt-get install -yq at-spi2-core dbus dbus-x11 libasound2t64 libgbm1 libgtk-3-0t64 libnotify4 libnss3 libsecret-1-0 \
    libxss1 libxtst6 python3 rsync xdg-utils xvfb xz-utils >/dev/null

curl -fsSL -o /tmp/node.tar.xz "https://nodejs.org/dist/v$node/node-v$node-linux-x64.tar.xz"
echo "$node_sha256  /tmp/node.tar.xz" | sha256sum -c -
mkdir -p "$HOME/node"
tar -xJf /tmp/node.tar.xz -C "$HOME/node" --strip-components 1
PATH=$HOME/node/bin:$PATH
export PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable pnpm

rsync -a --exclude node_modules --exclude /target --exclude /.zig-cache --exclude /mac-host "$source/" "$work/"
run=$work/tools/test-hosts/.run
mkdir -m 700 -p "$run"
install -m 600 "$source/mac-host/id_ed25519" "$run/id_ed25519"
ssh-keyscan -T 10 "$host" 2>/dev/null | sed "s/^$host/trc-mac/" >"$run/known_hosts"
cp "$run/known_hosts" "$run/known_hosts.smoke"
cat >"$run/ssh_config" <<CONFIG
Host trc-mac-gui
    HostName $host
    User $user
    HostKeyAlias trc-mac
    IdentityFile $run/id_ed25519
    IdentitiesOnly yes
    UserKnownHostsFile $run/known_hosts
    ConnectTimeout 5
CONFIG
on_mac() {
    ssh -F "$run/ssh_config" -o BatchMode=yes trc-mac-gui "$@"
}
on_mac sw_vers

# How fast this VM reaches its Mac, which every wait in the specs includes: three logins, then 20 MiB each way.
seconds() {
    started=$(date +%s%N)
    "$@"
    echo "$(((($(date +%s%N) - started)) / 1000000)) ms: $*" | cut -c1-120
}
seconds on_mac true
seconds on_mac true
seconds on_mac true
head -c 20971520 /dev/zero >/tmp/zeros
seconds on_mac 'cat >/dev/null' </tmp/zeros
seconds on_mac 'head -c 20971520 /dev/zero' >/tmp/received
tail -n 1 /tmp/received | tr -d '\0'
# What the installer did on a Mac up to 0.8.1, as a Mac's head refuses to read nothing.
on_mac 'head -c 0 </dev/null; echo "head -c 0: status $?"; head -c 1 </dev/null; echo "head -c 1: status $?"' 2>&1
seconds on_mac 'dd bs=1 count=4000000 of=/dev/null 2>/dev/null' </tmp/zeros
cat "$work/apps/desktop/resources/daemon/manifest.json"
uptime

cd "$work"
pnpm install --frozen-lockfile
# Each step of the app's connections, from its own log, then what the first failed tests saw.
report() {
    uptime
    find /tmp -path '*/trc-e2e-*/user-data/logs/connection-host.log' 2>/dev/null | head -n 3 | while read -r log; do
        echo "== $log"
        grep '"connection state"' "$log" | head -n 12
    done
    find apps/desktop/test-results -name error-context.md 2>/dev/null | head -n 4 | while read -r file; do
        echo "== $file"
        head -n 80 "$file"
    done
}
trap report EXIT
# The VM draws in software on a shared runner, so a test gets twice the suite's own limit.
TRC_E2E_HOST=trc-mac-gui pnpm test:e2e commands daemon quit restore shared terminal --timeout 120000
