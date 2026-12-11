const input = document.querySelector("#desktop-url");
const message = document.querySelector("#message");
const saved = localStorage.getItem("desktopForwardedUrl");
if (saved) input.value = saved;

function normalizedUrl() {
  const raw = input.value.trim();
  if (!raw) throw new Error("Paste your private Codespaces forwarded URL first.");
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("The connection must use HTTPS.");
  if (!url.hostname.endsWith(".app.github.dev")) throw new Error("Use the GitHub Codespaces forwarded URL for port 6080.");
  return url.href.replace(/\/+$/, "");
}
document.querySelector("#save").addEventListener("click", () => {
  try {
    const url = normalizedUrl();
    localStorage.setItem("desktopForwardedUrl", url);
    message.textContent = "Connection URL saved in this browser. No password or token is stored.";
  } catch (e) { message.textContent = e.message; }
});
document.querySelector("#open").addEventListener("click", () => {
  try {
    const url = normalizedUrl();
    window.open(url, "_blank", "noopener,noreferrer");
    message.textContent = "Opened the private desktop in a new tab. GitHub may ask you to authenticate.";
  } catch (e) { message.textContent = e.message; }
});
