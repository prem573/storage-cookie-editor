// Checks GitHub Releases for a newer build. Web Store installs update themselves, so they skip this.
const Updates = (() => {
  const REPO = "prem573/storage-cookie-editor";
  const CHECK_EVERY_MS = 30 * 60 * 1000;

  function newer(a, b) {
    const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }

  async function latest(force) {
    const { updateCheck } = await chrome.storage.local.get("updateCheck");
    if (!force && updateCheck && Date.now() - updateCheck.at < CHECK_EVERY_MS) return updateCheck;
    let info;
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`GitHub ${res.status}`);
      const rel = await res.json();
      const asset = (rel.assets || []).find((a) => a.name.endsWith(".zip"));
      info = {
        at: Date.now(),
        version: String(rel.tag_name || "").replace(/^v/, ""),
        page: rel.html_url,
        zip: asset ? asset.browser_download_url : rel.html_url,
      };
    } catch (apiErr) {
      // The API allows 60 unauthenticated requests/hour per IP; the releases page redirect has no such limit.
      const res = await fetch(`https://github.com/${REPO}/releases/latest`, { method: "HEAD" });
      const tag = (res.url.match(/\/releases\/tag\/(v?[\d.]+)$/) || [])[1];
      if (!res.ok || !tag) throw apiErr;
      const version = tag.replace(/^v/, "");
      info = {
        at: Date.now(),
        version,
        page: res.url,
        zip: `https://github.com/${REPO}/releases/download/${tag}/storage-cookie-editor-v${version}.zip`,
      };
    }
    await chrome.storage.local.set({ updateCheck: info });
    return info;
  }

  // Returns the newer version shown in the banner, or null when up to date.
  async function check(force) {
    const manifest = chrome.runtime.getManifest();
    if (manifest.update_url) return null;
    const info = await latest(force);
    if (!info.version || !newer(info.version, manifest.version)) return null;
    const { dismissedVersion } = await chrome.storage.local.get("dismissedVersion");
    if (!force && dismissedVersion === info.version) return null;

    document.getElementById("update-text").textContent =
      `Version ${info.version} is available (you have ${manifest.version}).`;
    const dl = document.getElementById("update-download");
    dl.href = info.zip;
    dl.title = "Extract this zip over your current extension folder, then click Reload extension";
    document.getElementById("update-reload").onclick = () => chrome.runtime.reload();
    document.getElementById("update-dismiss").onclick = async () => {
      await chrome.storage.local.set({ dismissedVersion: info.version });
      document.getElementById("update-banner").hidden = true;
    };
    document.getElementById("update-banner").hidden = false;
    return info.version;
  }

  const init = () => check(false);

  return { init, check, newer };
})();
