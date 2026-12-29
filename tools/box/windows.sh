#!/bin/bash
# Installs the Windows installer in Wine without questions, starts the app and takes pictures: work/wine. Wine is not Windows, but
# it shows whether the installer works and the program starts.   tools/box/windows.sh [seconds]
cd "$(dirname "$0")/../.." || exit 1
here=$PWD; seconds=${1:-60}; mkdir -p work/wine; rm -f work/wine/*.png
trap 'docker rm -f radhey-launcher-screen radhey-launcher-wine >/dev/null 2>&1' EXIT
docker volume create radhey-launcher-x >/dev/null
docker run -d --rm --init --name radhey-launcher-screen -v radhey-launcher-x:/tmp/.X11-unix -v "$here/work/wine:/out" radhey-launcher-box \
    bash -c 'rm -f /tmp/.X99-lock /tmp/.X11-unix/X99; Xvfb :99 -ac -screen 0 1280x800x24 +extension GLX & sleep 1; DISPLAY=:99 openbox' >/dev/null
sleep 2
docker run -d --rm --init --name radhey-launcher-wine --memory 3g --cpus 2 --shm-size 512m --ulimit nofile=65536:65536 -e DISPLAY=:99 -e WINEDEBUG=-all -e WINEDLLOVERRIDES="mscoree,mshtml=" -e WINEARCH=win64 -e WINEPREFIX=/tmp/wine -v radhey-launcher-x:/tmp/.X11-unix \
    -v "$here/dist:/dist:ro" -v "$here/work/wine:/out" ghcr.io/electron-userland/builder:wine bash -c '
    wineboot -i >/dev/null 2>&1; echo "wine ready $SECONDS s"
    # The PowerShell of Wine only pretends: it answers yes to everything, so the installer would think that the app is running
    wineserver -k; rm -f /tmp/wine/drive_c/windows/{system32,syswow64}/WindowsPowerShell/v1.0/powershell.exe
    cp /dist/Radhey-Launcher-Setup-*.exe /tmp/setup.exe; wine /tmp/setup.exe /S; echo "installer ended with $? after $SECONDS s"
    app=$(find /tmp/wine/drive_c/users -name "Radhey Launcher.exe" | head -1); echo "installed: ${app#/tmp/wine/}"; find /tmp/wine/drive_c/users /tmp/wine/drive_c/ProgramData -name "*.lnk" | sed "s#/tmp/wine/##"
    wine "$app" --no-sandbox --enable-logging=stderr > /out/app.log 2>&1; echo "app ended with $?"' >/dev/null
docker logs -f radhey-launcher-wine > work/wine/log.txt 2>&1 &
for i in $(seq 1 $((seconds / 10))); do sleep 10; docker exec -e DISPLAY=:99 radhey-launcher-screen import -window root "/out/$i.png"; done
cat work/wine/log.txt
