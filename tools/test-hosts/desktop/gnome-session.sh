#!/bin/bash
# In the desktop container: GNOME Shell on Wayland with no screen, on a session bus of its own, then the command given.
# GNOME Shell asks the system bus for logind and others at start and goes on without them, so the session bus stands in
# for it. TRC_TEST_GNOME tells the tests that they may ask the Shell to evaluate code, which --unsafe-mode allows.
export XDG_RUNTIME_DIR=/tmp/run-tester XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=GNOME TRC_TEST_GNOME=1
mkdir -p -m 700 "$XDG_RUNTIME_DIR"
exec dbus-run-session -- bash -c '
export DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS
gnome-shell --headless --no-x11 --unsafe-mode --wayland-display wayland-9 --virtual-monitor 1600x1000 \
    >/tmp/gnome-shell.log 2>&1 &
for _ in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/wayland-9" ] && break; sleep 0.1; done
export WAYLAND_DISPLAY=wayland-9
"$@"
status=$?
[ $status = 0 ] || tail -n 20 /tmp/gnome-shell.log
exit $status' _ "$@"
