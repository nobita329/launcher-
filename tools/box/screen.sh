#!/bin/bash
# Inside the test container: a screen that does not exist, a small window manager, then the command, as an ordinary user
[ "$(id -u)" = 0 ] && { chown player /games /out; exec setpriv --reuid=player --regid=player --init-groups env HOME=/home/player "$0" "$@"; }
export DISPLAY=:99
Xvfb :99 -screen 0 "${SCREEN:-1280x800x24}" +extension GLX -nolisten tcp >/dev/null 2>&1 &
for _ in $(seq 50); do xdpyinfo >/dev/null 2>&1 && break; sleep 0.1; done
openbox >/dev/null 2>&1 &
exec "$@"
