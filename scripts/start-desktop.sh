#!/usr/bin/env bash
set -euo pipefail
DISPLAY_NUM="\${DISPLAY_NUM:-:1}"
GEOMETRY="\${DESKTOP_GEOMETRY:-1280x800}"
VNC_PORT="\${VNC_PORT:-5901}"
WEB_PORT="\${WEB_PORT:-6080}"
if ! command -v Xvfb >/dev/null || ! command -v websockify >/dev/null; then
  echo "Desktop packages are missing. Rebuild the Codespace container."
  exit 1
fi
# VNC listens on loopback only; the authenticated outbound relay is the only
# route from Render to this private desktop.
if ! pgrep -f "Xvfb \${DISPLAY_NUM}" >/dev/null; then
  nohup Xvfb "$DISPLAY_NUM" -screen 0 "\${GEOMETRY}x24" -nolisten tcp >"$HOME/.cache/xvfb.log" 2>&1 &
  sleep 2
fi
export DISPLAY="$DISPLAY_NUM"
if ! pgrep -u "$USER" -f "xfce4-session" >/dev/null; then
  nohup dbus-launch --exit-with-session startxfce4 >"$HOME/.cache/xfce.log" 2>&1 &
  sleep 3
fi
if ! pgrep -f "x11vnc.*\${VNC_PORT}" >/dev/null; then
  nohup x11vnc -display "$DISPLAY_NUM" -rfbport "$VNC_PORT" -localhost -forever -shared -nopw >"$HOME/.cache/x11vnc.log" 2>&1 &
  sleep 2
fi
NOVNC_WEB="$(command -v novnc_proxy || true)"
if [ -z "$NOVNC_WEB" ]; then NOVNC_WEB="/usr/share/novnc/utils/novnc_proxy"; fi
if [ ! -x "$NOVNC_WEB" ]; then
  echo "Could not locate noVNC proxy. Check the package installation."
  exit 1
fi
if ! pgrep -f "websockify.*\${WEB_PORT}" >/dev/null; then
  nohup "$NOVNC_WEB" --listen "$WEB_PORT" --vnc "localhost:\${VNC_PORT}" >"$HOME/.cache/novnc.log" 2>&1 &
  sleep 2
fi
echo "Private XFCE desktop is ready on localhost:\${WEB_PORT}."
