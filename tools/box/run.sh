#!/bin/bash
# tools/box/run.sh <name> <command…>   runs a command in the test container; pictures and logs land in work/<name>
set -e
here=$(cd "$(dirname "$0")/../.." && pwd); name=$1; shift
mkdir -p "$here/work/$name"
exec docker run --rm --init --name "radhey-launcher-$name" --memory "${MEMORY:-3g}" --cpus "${CPUS:-2}" --pids-limit 1000 --shm-size 512m --ulimit nofile=65536:65536 $NET -v "radhey-launcher-${GAMES:-$name}:/games" \
    -v "$here:/app:ro" -v "$here/work/$name:/out" -e SCREEN -e MOD -e CLICKS -e SDL_VIDEO_FORCE_EGL=1 -e SDL_VIDEO_X11_FORCE_EGL=1 radhey-launcher-box /app/tools/box/screen.sh "$@"
