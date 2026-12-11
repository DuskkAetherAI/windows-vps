const API = "https://cloud-desktop-control-api.onrender.com";
const keyInput = document.querySelector("#control-key");
const message = document.querySelector("#message");
const list = document.querySelector("#codespaces");
let controlKey = "";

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
async function refresh() {
  if (!controlKey) throw new Error("Enter your dashboard control key first.");
  list.innerHTML = "<p class='hint'>Loading Codespaces…</p>";
  const data = await api("/api/codespaces");
  if (!data.codespaces.length) {
    list.innerHTML = "<p class='hint'>No Codespaces were found on this GitHub account.</p>";
    return;
  }
  list.innerHTML = data.codespaces.map(c => {
    const name = escapeHtml(c.name);
    const state = escapeHtml(c.state || "unknown");
    const repo = escapeHtml(c.repository || "Repository unavailable");
    const active = c.state === "Available" || c.state === "Shutdown";
    const start = c.state !== "Available";
    return `<article class="space-row">
      <div class="space-info"><strong>${name}</strong><span>${repo}</span><span class="state">${state}</span></div>
      <div class="space-actions">
        <button class="primary" data-action="start" data-name="${name}" ${start ? "" : "disabled"}>Start</button>
        <button class="secondary" data-action="stop" data-name="${name}" ${c.state === "Available" ? "" : "disabled"}>Stop</button>
      </div>
    </article>`;
  }).join("");
}
document.querySelector("#connect").addEventListener("click", async () => {
  controlKey = keyInput.value.trim();
  if (!controlKey) return setMessage("Paste the CONTROL_KEY from Render first.", true);
  try {
    await refresh();
    setMessage("Connected. Codespaces loaded from GitHub.");
  } catch (e) {
    controlKey = "";
    setMessage(e.message, true);
  }
});
document.querySelector("#forget").addEventListener("click", () => {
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
  if (!button) return;
  const action = button.dataset.action;
  const name = button.dataset.name;
  button.disabled = true;
  setMessage((action === "start" ? "Starting " : "Stopping ") + name + "…");
  try {
    await api("/api/codespaces/" + encodeURIComponent(name) + "/" + action, { method: "POST" });
    setMessage(action === "start" ? "Start request accepted. Refresh status in a moment." : "Stop request accepted.");
    await refresh();
  } catch (e) { setMessage(e.message, true); button.disabled = false; }
});
