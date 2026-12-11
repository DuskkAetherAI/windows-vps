#!/usr/bin/env node
"use strict";
const WebSocket = require("ws");
const SECRET = process.env.DESKTOP_TUNNEL_SECRET;
const CODESPACE_NAME = process.env.CODESPACE_NAME;
const RELAY_URL = process.env.DESKTOP_RELAY_URL || "wss://cloud-desktop-control-api.onrender.com/tunnel/agent";
const LOCAL_VIEWER_URL = "ws://127.0.0.1:6080/websockify";
if (!SECRET || !CODESPACE_NAME) {
  console.error("Desktop relay is not configured: DESKTOP_TUNNEL_SECRET or CODESPACE_NAME is missing.");
  process.exit(1);
}
let upstream;
let local;
let retryDelay = 3000;
function closeLocal() {
  if (local) { const old = local; local = null; try { old.close(); } catch {} }
}
function connect() {
  const url = RELAY_URL + "?name=" + encodeURIComponent(CODESPACE_NAME);
  upstream = new WebSocket(url, { headers: { Authorization: "Bearer " + SECRET } });
  upstream.on("open", () => { retryDelay = 3000; console.log("Authenticated desktop relay connected."); });
  upstream.on("message", (data, isBinary) => {
    if (isBinary) {
      if (local && local.readyState === WebSocket.OPEN) local.send(data, { binary: true });
      return;
    }
    let command;
    try { command = JSON.parse(data.toString()); } catch { return; }
    if (command.type === "open") {
      closeLocal();
      local = new WebSocket(LOCAL_VIEWER_URL);
      local.on("open", () => {
        if (upstream.readyState === WebSocket.OPEN) upstream.send(JSON.stringify({ type: "ready" }));
      });
      local.on("message", (frame, binary) => {
        if (upstream.readyState === WebSocket.OPEN) upstream.send(frame, { binary });
      });
      local.on("close", () => {
        if (upstream.readyState === WebSocket.OPEN) upstream.send(JSON.stringify({ type: "unready" }));
      });
      local.on("error", error => console.error("Local noVNC socket:", error.message));
    } else if (command.type === "close") {
      closeLocal();
      if (upstream.readyState === WebSocket.OPEN) upstream.send(JSON.stringify({ type: "unready" }));
    }
  });
  upstream.on("close", () => {
    closeLocal();
    console.log("Relay disconnected; reconnecting shortly.");
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 15000);
  });
  upstream.on("error", error => console.error("Relay connection:", error.message));
}
connect();
