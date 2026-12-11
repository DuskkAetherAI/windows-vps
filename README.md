# Render Desktop Gateway — starter

This starter keeps **Render as the permanent entry page** and uses a GitHub Codespace as an on-demand Linux desktop experiment.

## Important limitations

- This is a Linux XFCE desktop, not Windows.
- Render hosts only the static dashboard. It does not provide the desktop CPU/RAM.
- The dashboard cannot securely start a Codespace by itself. Start the Codespace from GitHub first, then paste its private forwarded-port URL into the Render dashboard.
- Codespaces free usage is limited and can run out. Check the current quota in GitHub Settings → Billing and licensing → Codespaces.
- Keep the forwarded port **Private**. Do not change it to Public.
- This is a prototype, not a production VPS. Codespaces can stop, be deleted, or lose data if its storage is deleted. Back up important files separately.
- Never put a GitHub token, password, or API key in the static dashboard or this repository.

## Architecture

1. Render Static Site: permanent HTTPS landing/dashboard.
2. GitHub Codespaces: on-demand Linux environment.
3. XFCE + Xvfb + x11vnc + noVNC: browser-accessible desktop inside the Codespace.
4. GitHub repository: source/configuration backup only, not a live disk image.

## Quick start

1. Create a **new public repository** named `windows-vps` under your GitHub account. Do not use the Aether AI repository.
2. Upload the contents of this ZIP to the repository root.
3. In GitHub, open the repository and choose **Code → Codespaces → Create codespace on main**.
4. Wait for the Codespace setup to finish. In the Codespaces terminal run:
   ```bash
   bash scripts/start-desktop.sh
   ```
5. Open the **Ports** tab. Find port `6080` and keep its visibility set to **Private**. Copy the forwarded URL.
6. Deploy this repository to Render as a **Static Site**:
   - Build command: leave blank
   - Publish directory: `public`
7. Open the Render site, paste the private forwarded URL into the connection field, and choose **Save connection**. Then choose **Open desktop**.

The browser may ask you to sign in to GitHub to access the private forwarded port. If the browser blocks the desktop inside an embedded frame, use **Open desktop**; it opens the desktop in a separate tab.

## Desktop persistence

The Codespace workspace is stored with the Codespace, but it is not a dependable replacement for a backed-up VPS disk. Store important documents in a separate backup location. Do not commit private files or credentials to a public repository.

## Stop when finished

Stop the Codespace from the GitHub Codespaces page. This releases compute usage. The Render static dashboard remains available.

## Troubleshooting

- If the desktop does not start, run `bash scripts/start-desktop.sh` again.
- If port 6080 does not appear, confirm the startup script completed and refresh the Ports tab.
- If access is denied, confirm the port is Private and that you are signed into the correct GitHub account.
- If the Codespace is stopped, start it from GitHub before opening the Render dashboard.
