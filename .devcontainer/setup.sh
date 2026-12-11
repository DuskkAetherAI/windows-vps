#!/usr/bin/env bash
set -euo pipefail
sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  xfce4 xfce4-terminal dbus-x11 xvfb x11vnc novnc websockify \
  xterm fonts-dejavu fonts-liberation nodejs npm
sudo npm install --global ws
sudo apt-get clean
sudo rm -rf /var/lib/apt/lists/*
mkdir -p "$HOME/.vnc" "$HOME/.cache"
