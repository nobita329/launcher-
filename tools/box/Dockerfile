# A computer with a screen that does not exist, to run the app and the game for tests on a server.
FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends xvfb xauth x11-utils imagemagick libgtk-3-0t64 libnss3 libasound2t64 libgbm1 libxss1 libxtst6 libnotify4 libsecret-1-0 libgl1-mesa-dri mesa-utils mesa-vulkan-drivers libegl1 libgl1 libglx-mesa0 libxi6 libxrandr2 libxcursor1 libxxf86vm1 libopenal1 fonts-dejavu-core ca-certificates procps openbox xdotool && rm -rf /var/lib/apt/lists/*
RUN useradd -m player
WORKDIR /app
# Versions before 1.13 ask for this program on Linux
RUN apt-get update && apt-get install -y --no-install-recommends x11-xserver-utils && rm -rf /var/lib/apt/lists/*
