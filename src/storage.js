// Data access for cookies (chrome.cookies) and web storage (injected into the page).
const Store = (() => {
  function cookieUrl(c) {
    const host = (c.domain || "").replace(/^\./, "");
    return `http${c.secure ? "s" : ""}://${host}${c.path || "/"}`;
  }

  async function getCookies(pageUrl, wholeDomain) {
    if (!wholeDomain) return chrome.cookies.getAll({ url: pageUrl });
    const host = new URL(pageUrl).hostname;
    const parts = host.split(".");
    const base = parts.length > 2 ? parts.slice(-2).join(".") : host;
    return chrome.cookies.getAll({ domain: base });
  }

  async function setCookie(c, pageUrl) {
    const details = {
      url: c.domain ? cookieUrl(c) : pageUrl,
      name: c.name,
      value: c.value ?? "",
      path: c.path || "/",
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
    };
    if (c.domain && !c.hostOnly) details.domain = c.domain;
    if (c.sameSite && c.sameSite !== "unspecified") details.sameSite = c.sameSite;
    if (details.sameSite === "no_restriction") details.secure = true;
    if (!c.session && c.expirationDate) details.expirationDate = Number(c.expirationDate);
    if (c.storeId) details.storeId = c.storeId;
    if (c.partitionKey) details.partitionKey = c.partitionKey;
    const res = await chrome.cookies.set(details);
    if (!res) {
      const err = chrome.runtime.lastError;
      throw new Error(err ? err.message : `Chrome rejected cookie "${c.name}" (check domain, secure and SameSite).`);
    }
    return res;
  }

  async function removeCookie(c) {
    const d = { url: cookieUrl(c), name: c.name };
    if (c.storeId) d.storeId = c.storeId;
    if (c.partitionKey) d.partitionKey = c.partitionKey;
    return chrome.cookies.remove(d);
  }

  // ---- web storage, executed inside the page ----
  function pageStorage(op, type, a, b) {
    const s = type === "session" ? window.sessionStorage : window.localStorage;
    switch (op) {
      case "list": {
        const out = [];
        for (let i = 0; i < s.length; i++) {
          const k = s.key(i);
          out.push({ key: k, value: s.getItem(k) });
        }
        return out;
      }
      case "set":
        s.setItem(a, b);
        return true;
      case "remove":
        s.removeItem(a);
        return true;
      case "rename":
        { const v = s.getItem(a); s.removeItem(a); s.setItem(b, v); }
        return true;
      case "clear":
        s.clear();
        return true;
      case "bulk":
        if (b) s.clear();
        for (const [k, v] of a) s.setItem(k, v);
        return a.length;
    }
  }

  async function runInPage(tabId, frameId, ...args) {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId || 0] },
      func: pageStorage,
      args,
    });
    if (!res) throw new Error("Could not access this page.");
    if (res.error) throw new Error(res.error.message || String(res.error));
    return res.result;
  }

  return {
    getCookies,
    setCookie,
    removeCookie,
    listStorage: (tabId, type) => runInPage(tabId, 0, "list", type),
    setStorage: (tabId, type, k, v) => runInPage(tabId, 0, "set", type, k, v),
    removeStorage: (tabId, type, k) => runInPage(tabId, 0, "remove", type, k),
    renameStorage: (tabId, type, from, to) => runInPage(tabId, 0, "rename", type, from, to),
    clearStorage: (tabId, type) => runInPage(tabId, 0, "clear", type),
    bulkStorage: (tabId, type, entries, replace) => runInPage(tabId, 0, "bulk", type, entries, replace),
  };
})();
