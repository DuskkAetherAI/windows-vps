#!/usr/bin/env bash
set -euo pipefail

DISPLAY_NUM="${DISPLAY_NUM:-:1}"
GEOMETRY="${DESKTOP_GEOMETRY:-1280x800}"
VNC_PORT="${VNC_PORT:-5901}"
WEB_PORT="${WEB_PORT:-6080}"

if ! command -v Xvfb >/dev/null || ! command -v websockify >/dev/null; then
  echo "Desktop packages are missing. Rebuild the Codespace container."
  exit 1
fi

# Codespaces port 6080 must remain PRIVATE. The VNC server listens only on
# localhost; websockify exposes the browser client through the forwarded port.
if ! pgrep -f "Xvfb ${DISPLAY_NUM}" >/dev/null; then
  nohup Xvfb "$DISPLAY_NUM" -screen 0 "${GEOMETRY}x24" -nolisten tcp \
    >"$HOME/.cache/xvfb.log" 2>&1 &
  sleep 2
fi

export DISPLAY="$DISPLAY_NUM"
if ! pgrep -u "$USER" -f "xfce4-session" >/dev/null; then
  nohup dbus-launch --exit-with-session startxfce4 \
    >"$HOME/.cache/xfce.log" 2>&1 &
  sleep 3
fi

# Generate a one-session VNC password if one has not been supplied.
# Keep it out of Git and do not share it. Codespaces port access remains Private.
if [ -z "${VNC_PASSWORD:-}" ]; then
  VNC_PASSWORD="$(openssl rand -base64 18 | tr -d '\n')"
  echo "$VNC_PASSWORD" > "$HOME/.vnc/session-password"
  chmod 600 "$HOME/.vnc/session-password"
  echo "A temporary VNC password was generated and saved in ~/.vnc/session-password"
  echo "Do not paste it into GitHub or the Render dashboard."
fi

x11vnc -storepasswd "$VNC_PASSWORD" "$HOME/.vnc/passwd" >/dev/null
chmod 600 "$HOME/.vnc/passwd"
if ! pgrep -f "x11vnc.*${VNC_PORT}" >/dev/null; then
  nohup x11vnc -display "$DISPLAY_NUM" -rfbport "$VNC_PORT" \
    -localhost -forever -shared -rfbauth "$HOME/.vnc/passwd" \
    >"$HOME/.cache/x11vnc.log" 2>&1 &
  sleep 2
fi

NOVNC_WEB="$(command -v novnc_proxy || true)"
if [ -z "$NOVNC_WEB" ]; then
  NOVNC_WEB="/usr/share/novnc/utils/novnc_proxy"
fi
if [ ! -x "$NOVNC_WEB" ]; then
  echo "Could not locate noVNC proxy. Check the package installation."
  exit 1
fi

if ! pgrep -f "websockify.*${WEB_PORT}" >/dev/null; then
  nohup "$NOVNC_WEB" --listen "$WEB_PORT" --vnc "localhost:${VNC_PORT}" \
    >"$HOME/.cache/novnc.log" 2>&1 &
  sleep 2
fi

echo "Desktop services started."
echo "Open the PRIVATE forwarded port ${WEB_PORT} from the Codespaces Ports tab."
echo "VNC password file: ~/.vnc/session-password (never commit or share)."
