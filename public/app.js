const API = "https://cloud-desktop-control-api.onrender.com";
const keyInput = document.querySelector("#control-key");
const message = document.querySelector("#message");
const list = document.querySelector("#codespaces");
let controlKey = "";
let pollTimer = null;

function setMessage(text, error = false) {
  message.textContent = text;
  message.style.color = error ? "#ffaaaa" : "";
}
async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Control-Key": controlKey,
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ")");
  return data;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
}
function stateLabel(state) {
  const labels = {
    Available: "Running",
    Shutdown: "Stopped",
    Starting: "Starting",
    Stopping: "Stopping",
    Queued: "Queued",
    Exporting: "Exporting"
  };
  return labels[state] || state || "Unknown";
}
async function refresh({quiet = false} = {}) {
  if (!controlKey) throw new Error("Enter your dashboard control key first.");
  if (!quiet) list.innerHTML = "<p class='hint'>Loading Codespaces…</p>";
  const data = await api("/api/codespaces");
  if (!data.codespaces.length) {
    list.innerHTML = "<p class='hint'>No Codespaces were found on this GitHub account.</p>";
    return [];
  }
  list.innerHTML = data.codespaces.map(c => {
    const name = escapeHtml(c.name);
    const state = escapeHtml(c.state || "unknown");
    const repo = escapeHtml(c.repository || "Repository unavailable");
    const canStart = c.state === "Shutdown";
    const canStop = c.state === "Available";
    const busy = ["Starting", "Stopping", "Queued", "Exporting"].includes(c.state);
    return `<article class="space-row">
      <div class="space-info">
        <strong>${name}</strong>
        <span>${repo}</span>
        <span class="state ${busy ? "busy" : ""}">${escapeHtml(stateLabel(c.state))}</span>
      </div>
      <div class="space-actions">
        <button class="primary" data-action="start" data-name="${name}" ${canStart ? "" : "disabled"}>Start</button>
        <button class="secondary" data-action="stop" data-name="${name}" ${canStop ? "" : "disabled"}>Stop</button>
      </div>
    </article>`;
  }).join("");
  return data.codespaces;
}
function beginPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const spaces = await refresh({quiet:true});
      const busy = spaces.some(c => ["Starting", "Stopping", "Queued"].includes(c.state));
      if (!busy) {
        clearInterval(pollTimer);
        pollTimer = null;
        setMessage("Codespace status is up to date.");
      }
    } catch (e) {
      clearInterval(pollTimer);
      pollTimer = null;
      setMessage(e.message, true);
    }
  }, 7000);
}
document.querySelector("#connect").addEventListener("click", async () => {
  controlKey = keyInput.value.trim();
  if (!controlKey) return setMessage("Paste the CONTROL_KEY from Render first.", true);
  try {
    await refresh();
    setMessage("Connected. Start and Stop controls are ready.");
  } catch (e) {
    controlKey = "";
    setMessage(e.message, true);
  }
});
document.querySelector("#forget").addEventListener("click", () => {
  clearInterval(pollTimer);
  pollTimer = null;
  controlKey = "";
  keyInput.value = "";
  list.innerHTML = "<p class='hint'>Control key cleared. Connect again to load Codespaces.</p>";
  setMessage("Control key cleared from this tab.");
});
document.querySelector("#refresh").addEventListener("click", async () => {
  try { await refresh(); setMessage("Codespace status refreshed."); }
  catch (e) { setMessage(e.message, true); }
});
list.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  const name = button.dataset.name;
  button.disabled = true;
  setMessage((action === "start" ? "Starting " : "Stopping ") + name + "…");
  try {
    await api("/api/codespaces/" + encodeURIComponent(name) + "/" + action, { method: "POST" });
    setMessage(action === "start" ? "GitHub accepted the start request. Checking status…" : "GitHub accepted the stop request. Checking status…");
    await refresh({quiet:true});
    beginPolling();
  } catch (e) {
    setMessage(e.message, true);
    try { await refresh({quiet:true}); } catch {}
  }
});
