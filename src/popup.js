const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const params = new URLSearchParams(location.search);
const isTabMode = params.has("tabId");
if (isTabMode) document.body.classList.add("tab-mode");

const VIEW_LABEL = { cookies: "Cookies", local: "Local Storage", session: "Session Storage" };

const state = {
  tab: null,
  view: params.get("view") || "cookies",
  data: { cookies: [], local: [], session: [] },
  errors: { cookies: null, local: null, session: null },
  openId: null,
  adding: false,
  filter: "",
  wholeDomain: false,
};

// ---------- helpers ----------
function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, "");
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) n.append(c);
  return n;
}

let toastTimer;
function toast(msg, kind = "ok") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = `toast ${kind}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), kind === "error" ? 5000 : 2200);
}

async function copy(text, what = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} to clipboard`);
  } catch {
    const ta = el("textarea", {}, text);
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    toast(`${what} to clipboard`);
  }
}

function download(name, text, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function stamp() {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
}

function hostName() {
  try { return new URL(state.tab.url).hostname || "page"; } catch { return "page"; }
}

function cookieId(c) {
  return `c|${c.storeId || ""}|${c.domain}|${c.path}|${c.name}`;
}

function itemId(item) {
  return state.view === "cookies" ? cookieId(item) : `s|${item.key}`;
}

function tryJson(v) {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return null;
  try { return JSON.parse(t); } catch { return null; }
}

function toLocalInput(sec) {
  const d = new Date(sec * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function describeExpiry(c) {
  if (c.session) return "Session";
  const ms = c.expirationDate * 1000 - Date.now();
  if (ms < 0) return "Expired";
  const days = ms / 864e5;
  if (days >= 365) return `${Math.round(days / 365)}y`;
  if (days >= 1) return `${Math.round(days)}d`;
  const hrs = ms / 36e5;
  if (hrs >= 1) return `${Math.round(hrs)}h`;
  return `${Math.max(1, Math.round(ms / 6e4))}m`;
}

// ---------- loading ----------
async function resolveTab() {
  if (isTabMode) return chrome.tabs.get(Number(params.get("tabId")));
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isScriptable(url) {
  return /^(https?|file):/.test(url || "") && !/^https:\/\/chromewebstore\.google\.com/.test(url) &&
    !/^https:\/\/chrome\.google\.com\/webstore/.test(url);
}

async function loadView(view) {
  state.errors[view] = null;
  try {
    if (view === "cookies") {
      if (!/^https?:/.test(state.tab.url)) throw new Error("Cookies are only available on http(s) pages.");
      const list = await Store.getCookies(state.tab.url, state.wholeDomain);
      list.sort((a, b) => a.name.localeCompare(b.name));
      state.data.cookies = list;
    } else {
      if (!isScriptable(state.tab.url)) throw new Error("Chrome does not allow extensions to read storage on this page.");
      const list = await Store.listStorage(state.tab.id, view);
      list.sort((a, b) => a.key.localeCompare(b.key));
      state.data[view] = list;
    }
  } catch (e) {
    state.data[view] = [];
    state.errors[view] = e.message || String(e);
  }
}

async function loadAll() {
  await Promise.all(["cookies", "local", "session"].map(loadView));
  render();
}

async function reloadCurrent() {
  await loadView(state.view);
  render();
}

// ---------- rendering ----------
function render() {
  for (const v of ["cookies", "local", "session"]) {
    $(`[data-count="${v}"]`).textContent = state.errors[v] ? "–" : state.data[v].length;
  }
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === state.view));
  $("#all-domains-wrap").hidden = state.view !== "cookies";
  $$("[data-only]").forEach((b) => (b.hidden = b.dataset.only !== state.view));

  const list = $("#list");
  list.replaceChildren();
  const empty = $("#empty");
  const err = state.errors[state.view];
  for (const b of ["#btn-add", "#btn-import", "#btn-clear"]) $(b).disabled = !!err;
  if (err) {
    empty.textContent = err;
    empty.hidden = false;
    return;
  }

  if (state.adding) list.append(state.view === "cookies" ? cookieEditor(null) : storageEditor(null));

  const q = state.filter.toLowerCase();
  const items = state.data[state.view].filter((it) => {
    if (!q) return true;
    const name = state.view === "cookies" ? it.name : it.key;
    return name.toLowerCase().includes(q) || String(it.value).toLowerCase().includes(q) ||
      (it.domain || "").toLowerCase().includes(q);
  });

  for (const it of items) list.append(row(it));

  if (!items.length && !state.adding) {
    empty.textContent = q ? `No ${VIEW_LABEL[state.view].toLowerCase()} match "${state.filter}".` :
      `No ${VIEW_LABEL[state.view].toLowerCase()} on this page. Use + Add to create one.`;
    empty.hidden = false;
  } else empty.hidden = true;
}

function row(item) {
  const id = itemId(item);
  const isCookie = state.view === "cookies";
  const open = state.openId === id;
  const node = $("#row-template").content.firstElementChild.cloneNode(true);
  node.classList.toggle("open", open);
  $(".row-name", node).textContent = isCookie ? item.name : item.key;
  $(".row-value", node).textContent = item.value === "" ? "(empty)" : String(item.value).slice(0, 300);
  if (item.value === "") $(".row-value", node).classList.add("muted");

  const meta = $(".row-meta", node);
  if (isCookie) {
    meta.append(el("span", { class: "pill", title: "Domain" }, item.domain));
    if (item.httpOnly) meta.append(el("span", { class: "pill", title: "HttpOnly" }, "HttpOnly"));
    if (item.secure) meta.append(el("span", { class: "pill", title: "Secure" }, "Secure"));
    meta.append(el("span", { class: "pill exp", title: item.session ? "Session cookie" : new Date(item.expirationDate * 1000).toString() }, describeExpiry(item)));
  } else {
    meta.append(el("span", { class: "pill" }, `${new Blob([item.value ?? ""]).size} B`));
    if (tryJson(item.value)) meta.append(el("span", { class: "pill" }, "JSON"));
  }

  $(".row-head", node).addEventListener("click", () => {
    state.openId = open ? null : id;
    state.adding = false;
    render();
  });

  if (open) node.append(isCookie ? cookieEditor(item) : storageEditor(item));
  return node;
}

function valueField(value) {
  const ta = el("textarea", { class: "value", spellcheck: "false", rows: 4 });
  ta.value = value ?? "";
  const jsonBtns = el("div", { class: "value-tools" },
    el("button", { type: "button", class: "link", onclick: () => {
      const j = tryJson(ta.value);
      if (j == null) return toast("Value is not valid JSON", "error");
      ta.value = JSON.stringify(j, null, 2);
      autosize(ta);
    } }, "Format JSON"),
    el("button", { type: "button", class: "link", onclick: () => {
      const j = tryJson(ta.value);
      if (j == null) return toast("Value is not valid JSON", "error");
      ta.value = JSON.stringify(j);
      autosize(ta);
    } }, "Minify"),
    el("button", { type: "button", class: "link", onclick: () => {
      try { ta.value = decodeURIComponent(ta.value); autosize(ta); } catch { toast("Not URL-encoded", "error"); }
    } }, "URL-decode"),
    el("button", { type: "button", class: "link", onclick: () => { ta.value = encodeURIComponent(ta.value); autosize(ta); } }, "URL-encode"),
    el("button", { type: "button", class: "link", onclick: () => copy(ta.value, "Value copied") }, "Copy value"),
  );
  ta.addEventListener("input", () => autosize(ta));
  requestAnimationFrame(() => autosize(ta));
  return { ta, tools: jsonBtns };
}

function autosize(ta) {
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight + 2, isTabMode ? 600 : 260) + "px";
}

function field(label, input, cls = "") {
  return el("label", { class: `field ${cls}` }, el("span", {}, label), input);
}

function editorActions(onSave, onDelete, onCopy) {
  return el("div", { class: "editor-actions" },
    el("button", { type: "submit", class: "primary" }, "Save"),
    onCopy ? el("button", { type: "button", class: "ghost", onclick: onCopy }, "Copy JSON") : null,
    el("button", { type: "button", class: "ghost", onclick: () => { state.openId = null; state.adding = false; render(); } }, "Cancel"),
    el("span", { class: "spacer" }),
    onDelete ? el("button", { type: "button", class: "danger", onclick: onDelete }, "Delete") : null,
  );
}

function storageEditor(item) {
  const view = state.view;
  const key = el("input", { type: "text", spellcheck: "false", required: true, placeholder: "key" });
  key.value = item ? item.key : "";
  const { ta, tools } = valueField(item ? item.value : "");

  const form = el("form", { class: "editor" },
    field("Key", key),
    field("Value", ta, "wide"),
    tools,
    editorActions(
      null,
      item && (async () => {
        await Store.removeStorage(state.tab.id, view, item.key);
        toast(`Deleted "${item.key}"`);
        state.openId = null;
        reloadCurrent();
      }),
      item && (() => copy(JSON.stringify({ [item.key]: item.value }, null, 2), "Item copied")),
    ),
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const k = key.value;
    if (!k) return toast("Key is required", "error");
    try {
      if (item && item.key !== k) await Store.removeStorage(state.tab.id, view, item.key);
      await Store.setStorage(state.tab.id, view, k, ta.value);
      toast(item ? "Saved" : `Added "${k}"`);
      state.adding = false;
      state.openId = `s|${k}`;
      reloadCurrent();
    } catch (err) { toast(err.message, "error"); }
  });
  if (!item) requestAnimationFrame(() => key.focus());
  return form;
}

function cookieEditor(item) {
  const host = hostName();
  const c = item || { name: "", value: "", domain: host, path: "/", secure: state.tab.url.startsWith("https:"),
    httpOnly: false, hostOnly: true, session: false, sameSite: "lax", expirationDate: Date.now() / 1000 + 365 * 864e2 };

  const name = el("input", { type: "text", spellcheck: "false", required: true, placeholder: "name" });
  name.value = c.name;
  const { ta, tools } = valueField(c.value);
  const domain = el("input", { type: "text", spellcheck: "false" });
  domain.value = c.domain;
  const path = el("input", { type: "text", spellcheck: "false" });
  path.value = c.path;
  const exp = el("input", { type: "datetime-local", step: "1" });
  exp.value = c.session ? toLocalInput(Date.now() / 1000 + 365 * 864e2) : toLocalInput(c.expirationDate);
  const session = el("input", { type: "checkbox" });
  session.checked = !!c.session;
  exp.disabled = session.checked;
  session.addEventListener("change", () => (exp.disabled = session.checked));
  const sameSite = el("select", {},
    ...[["unspecified", "Not set"], ["lax", "Lax"], ["strict", "Strict"], ["no_restriction", "None"]]
      .map(([v, l]) => el("option", { value: v, selected: c.sameSite === v }, l)));
  const flag = (label, checked, title) => {
    const i = el("input", { type: "checkbox" });
    i.checked = !!checked;
    return [i, el("label", { class: "check", title }, i, label)];
  };
  const [secure, secureL] = flag("Secure", c.secure, "Only sent over HTTPS");
  const [httpOnly, httpOnlyL] = flag("HttpOnly", c.httpOnly, "Hidden from page JavaScript");
  const [hostOnly, hostOnlyL] = flag("Host only", c.hostOnly, "Not sent to subdomains");

  const read = () => ({
    name: name.value, value: ta.value, domain: domain.value.trim(), path: path.value.trim() || "/",
    secure: secure.checked, httpOnly: httpOnly.checked, hostOnly: hostOnly.checked,
    sameSite: sameSite.value, session: session.checked,
    expirationDate: session.checked ? undefined : new Date(exp.value).getTime() / 1000,
    storeId: c.storeId,
  });

  const form = el("form", { class: "editor" },
    field("Name", name),
    field("Value", ta, "wide"),
    tools,
    el("div", { class: "grid" },
      field("Domain", domain),
      field("Path", path),
      field("Expires", exp),
      field("SameSite", sameSite),
    ),
    el("div", { class: "flags" }, el("label", { class: "check" }, session, "Session"), secureL, httpOnlyL, hostOnlyL),
    editorActions(
      null,
      item && (async () => {
        await Store.removeCookie(item);
        toast(`Deleted "${item.name}"`);
        state.openId = null;
        reloadCurrent();
      }),
      item && (() => copy(JSON.stringify(Formats.exportCookie(item), null, 2), "Cookie copied")),
    ),
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const next = read();
    if (!next.name) return toast("Name is required", "error");
    if (!next.session && isNaN(next.expirationDate)) return toast("Invalid expiry date", "error");
    if (!/^\.?[a-z0-9_-]+(\.[a-z0-9_-]+)*$/i.test(next.domain)) return toast(`"${next.domain}" is not a valid domain`, "error");
    const page = hostName(), bare = next.domain.replace(/^\./, "").toLowerCase();
    if (page !== bare && !page.endsWith("." + bare) &&
      !confirm(`"${next.domain}" does not match ${page}, so the cookie will not appear on this page. Save anyway?`)) return;
    try {
      const changedIdentity = item && (item.name !== next.name || item.domain !== next.domain ||
        item.path !== next.path || item.hostOnly !== next.hostOnly);
      if (changedIdentity) await Store.removeCookie(item);
      let saved;
      try {
        saved = await Store.setCookie(next, state.tab.url);
      } catch (err) {
        if (changedIdentity) await Store.setCookie(item, state.tab.url).catch(() => {});
        throw err;
      }
      toast(item ? "Saved" : `Added "${saved.name}"`);
      state.adding = false;
      state.openId = cookieId(saved);
      reloadCurrent();
    } catch (err) {
      toast(err.message, "error");
      if (item && err) reloadCurrent();
    }
  });
  if (!item) requestAnimationFrame(() => name.focus());
  return form;
}

// ---------- export ----------
function viewPayload(view) {
  if (view === "cookies") return state.data.cookies.map(Formats.exportCookie);
  return Formats.storageToObject(state.data[view]);
}

function fullBackup() {
  return {
    url: state.tab.url,
    exportedAt: new Date().toISOString(),
    cookies: viewPayload("cookies"),
    localStorage: viewPayload("local"),
    sessionStorage: viewPayload("session"),
  };
}

async function doExport(kind) {
  $("#export-menu").hidden = true;
  const base = `${hostName()}-${stamp()}`;
  const slug = { cookies: "cookies", local: "localStorage", session: "sessionStorage" }[state.view];
  switch (kind) {
    case "view-download":
      return download(`${base}-${slug}.json`, JSON.stringify(viewPayload(state.view), null, 2));
    case "view-copy":
      return copy(JSON.stringify(viewPayload(state.view), null, 2), `${VIEW_LABEL[state.view]} copied`);
    case "cookies-netscape":
      return download(`${base}-cookies.txt`, Formats.toNetscape(state.data.cookies), "text/plain");
    case "cookies-header":
      return copy(Formats.toHeader(state.data.cookies), "Cookie header copied");
    case "all-download":
      await loadAll();
      return download(`${base}-all.json`, JSON.stringify(fullBackup(), null, 2));
    case "all-copy":
      await loadAll();
      return copy(JSON.stringify(fullBackup(), null, 2), "Everything copied");
  }
}

// ---------- import ----------
async function doImport(text, replace, target) {
  const parsed = Formats.parseImport(text, target);
  let total = 0;
  const failures = [];
  if (parsed.cookies) {
    if (replace) for (const c of state.data.cookies) await Store.removeCookie(c);
    for (const c of parsed.cookies) {
      if (!c.domain) { c.domain = hostName(); c.hostOnly = true; }
      try { await Store.setCookie(c, state.tab.url); total++; } catch (e) { failures.push(`${c.name}: ${e.message}`); }
    }
  }
  for (const v of ["local", "session"]) {
    if (!parsed[v]) continue;
    total += await Store.bulkStorage(state.tab.id, v, parsed[v], replace);
  }
  await loadAll();
  if (failures.length) toast(`Imported ${total}, ${failures.length} failed: ${failures[0]}`, "error");
  else toast(`Imported ${total} item${total === 1 ? "" : "s"}`);
}

function openImport(target) {
  const d = $("#import-dialog");
  $("#import-text").value = "";
  $("#import-replace").checked = false;
  $("#import-target").value = typeof target === "string" ? target : state.view;
  d.showModal();
  $("#import-text").focus();
}

// ---------- share by code ----------
const share = { mode: "send", incoming: null, timer: null };

function setShareMode(mode) {
  share.mode = mode;
  $$(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.share === mode));
  $("#share-send").hidden = mode !== "send";
  $("#share-receive").hidden = mode !== "receive";
  if (mode === "receive") $("#recv-code").focus();
}

function resetShare() {
  clearInterval(share.timer);
  share.incoming = null;
  $("#send-result").hidden = true;
  $("#send-go").disabled = false;
  $("#send-go").textContent = "Create code";
  $("#recv-code").value = "";
  $("#recv-preview").hidden = true;
}

async function openShare(mode) {
  resetShare();
  $("#send-host").textContent = hostName();
  const canSend = /^https?:/.test(state.tab.url || "");
  $("#send-go").disabled = !canSend;
  if (canSend) await loadAll();
  for (const v of ["cookies", "local", "session"]) {
    $(`[data-send-count="${v}"]`).textContent = state.data[v].length;
    const box = $(`[data-send="${v}"]`);
    box.disabled = !!state.errors[v];
    box.checked = !state.errors[v];
  }
  setShareMode(mode || "send");
  $("#share-dialog").showModal();
}

async function sendShare() {
  const picked = $$("[data-send]").filter((b) => b.checked).map((b) => b.dataset.send);
  if (!picked.length) return toast("Pick at least one thing to share", "error");
  const payload = { v: 1, url: state.tab.url, host: hostName(), sharedAt: new Date().toISOString() };
  if (picked.includes("cookies")) payload.cookies = (await Store.getCookies(state.tab.url, false)).map(Formats.exportCookie);
  if (picked.includes("local")) payload.localStorage = viewPayload("local");
  if (picked.includes("session")) payload.sessionStorage = viewPayload("session");
  $("#send-go").disabled = true;
  $("#send-go").textContent = "Creating…";
  try {
    const { code, expiresAt } = await Share.send(payload);
    $("#send-code").textContent = code;
    $("#send-result").hidden = false;
    $("#send-go").textContent = "Create new code";
    clearInterval(share.timer);
    const tick = () => {
      const left = Math.max(0, expiresAt - Date.now());
      $("#send-expiry").textContent = left
        ? `Expires in ${Math.floor(left / 6e4)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")} · works once`
        : "Expired";
      if (!left) clearInterval(share.timer);
    };
    tick();
    share.timer = setInterval(tick, 1000);
  } finally {
    $("#send-go").disabled = false;
    if ($("#send-result").hidden) $("#send-go").textContent = "Create code";
  }
}

async function fetchShare() {
  const btn = $("#recv-fetch");
  btn.disabled = true;
  btn.textContent = "Getting…";
  try {
    const data = await Share.receive($("#recv-code").value);
    if (!data || data.v !== 1 || !data.url) throw new Error("This code does not contain shared site data.");
    share.incoming = data;
    showIncoming();
  } finally {
    btn.disabled = false;
    btn.textContent = "Get data";
  }
}

function incomingParts(data) {
  return {
    cookies: (data.cookies || []).map(Formats.normalizeCookie).filter((c) => c.name),
    local: data.localStorage ? Formats.toEntries(data.localStorage) : [],
    session: data.sessionStorage ? Formats.toEntries(data.sessionStorage) : [],
  };
}

function showIncoming() {
  const data = share.incoming, parts = incomingParts(data);
  $("#recv-host").textContent = data.host;
  $("#recv-when").textContent = data.sharedAt ? `shared ${new Date(data.sharedAt).toLocaleString()}` : "";
  for (const v of ["cookies", "local", "session"]) {
    $(`[data-recv-count="${v}"]`).textContent = parts[v].length;
    const box = $(`[data-recv="${v}"]`);
    box.checked = box.disabled = false;
    if (!parts[v].length) box.disabled = true; else box.checked = true;
  }
  const items = $("#recv-items");
  items.replaceChildren(
    ...parts.cookies.map((c) => el("li", {}, `cookie  ${c.name}  (${c.domain || data.host})`)),
    ...parts.local.map(([k]) => el("li", {}, `local   ${k}`)),
    ...parts.session.map(([k]) => el("li", {}, `session ${k}`)),
  );
  const sameSite = hostName() === data.host;
  $("#recv-mismatch").hidden = sameSite;
  $("#recv-mismatch").textContent = sameSite ? "" :
    `This data is for ${data.host}, but you're on ${hostName() || "a different page"}. Accepting opens ${data.host} in a new tab and applies it there.`;
  $("#recv-accept").textContent = sameSite ? "Accept" : `Open ${data.host} & accept`;
  $("#recv-preview").hidden = false;
}

function waitForLoad(tabId) {
  return new Promise((resolve) => {
    const done = (id, info) => {
      if (id === tabId && info.status === "complete") { chrome.tabs.onUpdated.removeListener(done); resolve(); }
    };
    chrome.tabs.onUpdated.addListener(done);
    chrome.tabs.get(tabId).then((t) => { if (t.status === "complete") done(tabId, { status: "complete" }); });
  });
}

async function acceptShare() {
  const data = share.incoming, parts = incomingParts(data);
  const want = (v) => $(`[data-recv="${v}"]`).checked && parts[v].length;
  const replace = $("#recv-replace").checked, reload = $("#recv-reload").checked;
  let tab = state.tab;
  const sameSite = hostName() === data.host;
  if (!sameSite) {
    tab = await chrome.tabs.create({ url: data.url, active: false });
    await waitForLoad(tab.id);
  }
  let total = 0;
  const failures = [];
  if (want("cookies")) {
    if (replace) for (const c of await Store.getCookies(data.url, false)) await Store.removeCookie(c);
    for (const c of parts.cookies) {
      try { await Store.setCookie(c, data.url); total++; } catch (e) { failures.push(`${c.name}: ${e.message}`); }
    }
  }
  for (const v of ["local", "session"]) {
    if (want(v)) total += await Store.bulkStorage(tab.id, v, parts[v], replace);
  }
  share.incoming = null;
  $("#share-dialog").close();
  if (failures.length) toast(`Applied ${total}, ${failures.length} failed: ${failures[0]}`, "error");
  else toast(`Applied ${total} item${total === 1 ? "" : "s"} from ${data.host}`);
  if (sameSite) {
    if (reload) await chrome.tabs.reload(tab.id);
    await loadAll();
  } else {
    if (reload) await chrome.tabs.reload(tab.id);
    await chrome.tabs.update(tab.id, { active: true });
  }
}

function bindShare() {
  const run = (fn) => () => fn().catch((e) => toast(e.message || String(e), "error"));
  $("#btn-share").addEventListener("click", run(() => openShare()));
  $$(".seg-btn").forEach((b) => b.addEventListener("click", () => setShareMode(b.dataset.share)));
  $("#share-dialog [data-close]").addEventListener("click", () => $("#share-dialog").close());
  $("#share-dialog").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $("#share-dialog").addEventListener("close", () => clearInterval(share.timer));
  $("#send-go").addEventListener("click", run(sendShare));
  $("#send-copy").addEventListener("click", () => copy($("#send-code").textContent, "Code copied"));
  $("#recv-code").addEventListener("input", (e) => {
    const raw = Share.normalize(e.target.value).slice(0, 12);
    e.target.value = raw.match(/.{1,4}/g)?.join("-") || "";
  });
  $("#recv-code").addEventListener("keydown", (e) => { if (e.key === "Enter") run(fetchShare)(); });
  $("#recv-fetch").addEventListener("click", run(fetchShare));
  $("#recv-reject").addEventListener("click", () => {
    share.incoming = null;
    $("#recv-preview").hidden = true;
    $("#recv-code").value = "";
    toast("Rejected. Nothing was changed.");
  });
  $("#recv-accept").addEventListener("click", run(acceptShare));
}

// ---------- wiring ----------
function bind() {
  $$(".tab").forEach((t) => t.addEventListener("click", () => {
    state.view = t.dataset.view;
    state.openId = null;
    state.adding = false;
    render();
  }));

  $("#search").addEventListener("input", (e) => { state.filter = e.target.value; render(); });

  $("#all-domains").addEventListener("change", async (e) => {
    state.wholeDomain = e.target.checked;
    await reloadCurrent();
  });

  $("#btn-add").addEventListener("click", () => {
    state.adding = true;
    state.openId = null;
    render();
    $("#list").scrollTop = 0;
  });

  $("#btn-clear").addEventListener("click", async () => {
    const items = state.data[state.view];
    if (!items.length) return;
    if (!confirm(`Delete all ${items.length} ${VIEW_LABEL[state.view].toLowerCase()} for ${hostName()}?`)) return;
    try {
      if (state.view === "cookies") for (const c of items) await Store.removeCookie(c);
      else await Store.clearStorage(state.tab.id, state.view);
      toast(`Deleted ${items.length} item${items.length === 1 ? "" : "s"}`);
      reloadCurrent();
    } catch (e) { toast(e.message, "error"); }
  });

  $("#btn-refresh").addEventListener("click", async () => { await loadAll(); toast("Refreshed"); });

  $("#btn-tab").addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL(`src/popup.html?tabId=${state.tab.id}&view=${state.view}`) });
    window.close();
  });

  $("#btn-export").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#export-menu").hidden = !$("#export-menu").hidden;
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".menu-wrap")) $("#export-menu").hidden = true;
  });
  $$("[data-export]").forEach((b) => b.addEventListener("click", () => doExport(b.dataset.export).catch((e) => toast(e.message, "error"))));

  $("#btn-import").addEventListener("click", () => openImport());
  $("#import-file-btn").addEventListener("click", () => {
    if (!isTabMode) {
      // File pickers close extension popups; continue in a full tab.
      chrome.tabs.create({ url: chrome.runtime.getURL(`src/popup.html?tabId=${state.tab.id}&view=${state.view}&import=1&importTarget=${$("#import-target").value}`) });
      return window.close();
    }
    $("#import-file").click();
  });
  $("#import-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (f) $("#import-text").value = await f.text();
    e.target.value = "";
  });
  $("#import-dialog").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close("cancel");
  });
  $("#import-dialog").addEventListener("close", async () => {
    if ($("#import-dialog").returnValue !== "go") return;
    try { const target = $("#import-target").value;
      await doImport($("#import-text").value, $("#import-replace").checked, target);
      if (target !== state.view) { state.view = target; state.openId = null; state.adding = false; render(); } } catch (e) { toast(e.message, "error"); }
  });

  bindShare();

  $("#btn-check-update").title = `Check for a newer version (you have v${chrome.runtime.getManifest().version})`;
  $("#btn-check-update").addEventListener("click", async () => {
    try {
      const v = await Updates.check(true);
      toast(v ? `Version ${v} is available` : "You have the latest version");
    } catch (e) { toast(`Update check failed: ${e.message}`, "error"); }
  });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "f") { e.preventDefault(); $("#search").focus(); }
    if (e.key === "Escape" && (state.openId || state.adding) && !$("#import-dialog").open && !$("#share-dialog").open) {
      state.openId = null; state.adding = false; render();
    }
  });
}

async function init() {
  bind();
  Updates.init().catch(() => {});
  try {
    state.tab = await resolveTab();
  } catch {
    $("#host").textContent = "Tab not found";
    $("#empty").textContent = "The tab this editor was opened for has been closed.";
    $("#empty").hidden = false;
    return;
  }
  const url = state.tab.url || "";
  $("#host").textContent = hostName();
  $("#origin").textContent = url.length > 80 ? url.slice(0, 80) + "…" : url;
  if (state.tab.favIconUrl && /^https?:|^data:/.test(state.tab.favIconUrl)) $("#favicon").src = state.tab.favIconUrl;
  else $("#favicon").hidden = true;
  if (isTabMode) document.title = `${hostName()} – Storage & Cookie Editor`;
  await loadAll();
  if (params.has("import")) openImport(params.get("importTarget") || state.view);
  if (params.has("share")) openShare(params.get("share"));
}

init();
