import express from "express";
import cors from "cors";

const app = express();
const PORT = Number(process.env.PORT || 10000);
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const CONTROL_KEY = process.env.CONTROL_KEY;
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

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  res.status(status).json({ error: status >= 500 ? "Backend request failed." : err.message });
});

app.listen(PORT, "0.0.0.0", () => console.log("Cloud Desktop API listening on " + PORT));
