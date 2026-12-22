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
ssh -F "$run/ssh_config" -o BatchMode=yes trc-mac-gui sw_vers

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
