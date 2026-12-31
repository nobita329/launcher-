#!/bin/bash
# Builds the Windows installer on Linux, in the container of electron-builder that has Wine:  tools/box/installer.sh
set -e
cd "$(dirname "$0")/../.."
PATH=$PWD/.tools/node/bin:$PATH node tools/build.mjs
PATH=$PWD/.tools/node/bin:$PATH node tools/java.mjs
docker run --rm --init --name radhey-launcher-installer --memory 3g --cpus 2 -v "$PWD:/project" -v radhey-launcher-builder:/root/.cache -w /project ghcr.io/electron-userland/builder:wine \
    node node_modules/electron-builder/out/cli/cli.js --win nsis --x64 --publish never
