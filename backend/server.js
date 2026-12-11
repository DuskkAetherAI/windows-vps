import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

const app = express();
const server = createServer(app);
const PORT = Number(process.env.PORT || 10000);
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const CONTROL_KEY = process.env.CONTROL_KEY;
const DESKTOP_TUNNEL_SECRET = process.env.DESKTOP_TUNNEL_SECRET;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "https://cloud-desktop-entry.onrender.com";

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || origin === ALLOWED_ORIGIN) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-Control-Key"]
}));

const agents = new Map();
const viewers = new Map();
const tickets = new Map();
const wss = new WebSocketServer({ noServer: true });

function requireControl(req, res, next) {
  if (!CONTROL_KEY) return res.status(503).json({ error: "Backend setup incomplete: CONTROL_KEY is not configured." });
  if (req.get("x-control-key") !== CONTROL_KEY) return res.status(401).json({ error: "Access denied." });
  if (!GITHUB_TOKEN) return res.status(503).json({ error: "Backend setup incomplete: GITHUB_TOKEN is not configured." });
  next();
}

async function github(path, options = {}) {
  const response = await fetch("https://api.github.com" + path, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + GITHUB_TOKEN,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  const body = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.message || "GitHub API request failed");
    error.status = response.status;
    throw error;
  }
  return body;
}

app.get("/health", (_req, res) => res.json({ status: "ok", service: "cloud-desktop-control-api" }));

app.get("/api/codespaces", requireControl, async (_req, res, next) => {
  try {
    const data = await github("/user/codespaces?per_page=100");
    res.json({ codespaces: (data.codespaces || []).map(c => ({
      name: c.name,
      state: c.state,
      repository: c.repository?.full_name || null,
      git_status: c.git_status?.ahead !== undefined ? c.git_status : null,
      web_url: c.web_url || null,
      desktop_connected: agents.get(c.name)?.ready === true,
      created_at: c.created_at,
      last_used_at: c.last_used_at
    })) });
  } catch (e) { next(e); }
});

app.post("/api/codespaces/:name/start", requireControl, async (req, res, next) => {
  try {
    await github("/user/codespaces/" + encodeURIComponent(req.params.name) + "/start", { method: "POST" });
    res.json({ ok: true, message: "Start request sent." });
  } catch (e) { next(e); }
});

app.post("/api/codespaces/:name/stop", requireControl, async (req, res, next) => {
  try {
    await github("/user/codespaces/" + encodeURIComponent(req.params.name) + "/stop", { method: "POST" });
    res.json({ ok: true, message: "Stop request sent." });
  } catch (e) { next(e); }
});

app.post("/api/viewer-ticket", requireControl, (req, res) => {
  const name = String(req.body?.name || "");
  const agent = agents.get(name);
  if (!name || !agent || agent.ws.readyState !== WebSocket.OPEN || !agent.ready) {
    return res.status(503).json({ error: "Desktop tunnel is not connected yet. Wait for the Codespace to finish starting, then refresh." });
  }
  const ticket = randomUUID();
  tickets.set(ticket, { name, expires: Date.now() + 60_000 });
  res.json({ ticket, expiresIn: 60 });
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/tunnel/agent") {
    const supplied = req.headers.authorization || "";
    const name = url.searchParams.get("name") || "";
    if (!DESKTOP_TUNNEL_SECRET || supplied !== "Bearer " + DESKTOP_TUNNEL_SECRET || !name) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => attachAgent(ws, name));
    return;
  }
  if (url.pathname === "/tunnel/viewer") {
    const origin = req.headers.origin;
    const ticket = url.searchParams.get("ticket") || "";
    const record = tickets.get(ticket);
    tickets.delete(ticket);
    if (!origin || origin !== ALLOWED_ORIGIN || !record || record.expires < Date.now()) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    const agent = agents.get(record.name);
    if (!agent || !agent.ready || agent.ws.readyState !== WebSocket.OPEN) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => attachViewer(ws, record.name));
    return;
  }
  socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
  socket.destroy();
});

function attachAgent(ws, name) {
  const previous = agents.get(name);
  if (previous?.ws && previous.ws !== ws) previous.ws.close(4001, "Replaced by a newer desktop session");
  const agent = { ws, ready: false };
  agents.set(name, agent);
  ws.on("message", (data, isBinary) => {
    if (!isBinary) {
      let message;
      try { message = JSON.parse(data.toString()); } catch { return; }
      if (message.type === "ready") agent.ready = true;
      if (message.type === "unready") agent.ready = false;
      return;
    }
    const viewer = viewers.get(name);
    if (viewer?.readyState === WebSocket.OPEN) viewer.send(data, { binary: true });
  });
  ws.on("close", () => {
    if (agents.get(name) === agent) agents.delete(name);
    const viewer = viewers.get(name);
    if (viewer) viewer.close(1012, "Desktop tunnel disconnected");
  });
  ws.on("error", () => {});
}

function attachViewer(ws, name) {
  const agent = agents.get(name);
  if (!agent || !agent.ready) return ws.close(1013, "Desktop is not ready");
  const previous = viewers.get(name);
  if (previous) previous.close(4001, "A new viewer connected");
  viewers.set(name, ws);
  agent.ws.send(JSON.stringify({ type: "open" }));
  ws.on("message", (data, isBinary) => {
    const current = agents.get(name);
    if (current?.ws.readyState === WebSocket.OPEN && isBinary) current.ws.send(data, { binary: true });
  });
  ws.on("close", () => {
    if (viewers.get(name) === ws) viewers.delete(name);
    const current = agents.get(name);
    if (current?.ws.readyState === WebSocket.OPEN) current.ws.send(JSON.stringify({ type: "close" }));
  });
  ws.on("error", () => {});
}

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  res.status(status).json({ error: status >= 500 ? "Backend request failed." : err.message });
});

server.listen(PORT, "0.0.0.0", () => console.log("Cloud Desktop API and private desktop relay listening on " + PORT));
