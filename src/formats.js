// Import / export format helpers.
const Formats = (() => {
  const SAME_SITE = { no_restriction: "no_restriction", none: "no_restriction", lax: "lax", strict: "strict", unspecified: "unspecified" };

  function normalizeCookie(c) {
    const out = {
      name: String(c.name ?? c.key ?? ""),
      value: String(c.value ?? ""),
      domain: c.domain || c.host || "",
      path: c.path || "/",
      secure: !!c.secure,
      httpOnly: !!(c.httpOnly ?? c.httponly),
      hostOnly: c.hostOnly ?? (c.domain ? !String(c.domain).startsWith(".") : true),
      session: false,
      sameSite: SAME_SITE[String(c.sameSite ?? c.samesite ?? "unspecified").toLowerCase()] || "unspecified",
    };
    const exp = c.expirationDate ?? c.expires ?? c.expiry;
    if (exp === undefined || exp === null || exp === "" || c.session === true || exp === -1) out.session = true;
    else if (typeof exp === "number") out.expirationDate = exp > 1e11 ? exp / 1000 : exp;
    else {
      const t = Date.parse(exp);
      if (!isNaN(t)) out.expirationDate = t / 1000; else out.session = true;
    }
    return out;
  }

  function exportCookie(c) {
    const o = {
      name: c.name, value: c.value, domain: c.domain, path: c.path,
      secure: c.secure, httpOnly: c.httpOnly, hostOnly: c.hostOnly,
      sameSite: c.sameSite, session: c.session,
    };
    if (!c.session) o.expirationDate = c.expirationDate;
    return o;
  }

  function toNetscape(cookies) {
    const lines = ["# Netscape HTTP Cookie File", "# Exported by Storage & Cookie Editor", ""];
    for (const c of cookies) {
      const domain = c.hostOnly ? c.domain.replace(/^\./, "") : (c.domain.startsWith(".") ? c.domain : "." + c.domain);
      lines.push([
        (c.httpOnly ? "#HttpOnly_" : "") + domain,
        c.hostOnly ? "FALSE" : "TRUE",
        c.path,
        c.secure ? "TRUE" : "FALSE",
        c.session ? 0 : Math.round(c.expirationDate),
        c.name,
        c.value,
      ].join("\t"));
    }
    return lines.join("\n") + "\n";
  }

  function parseNetscape(text) {
    const out = [];
    for (let line of text.split(/\r?\n/)) {
      let httpOnly = false;
      if (line.startsWith("#HttpOnly_")) { httpOnly = true; line = line.slice(10); }
      if (!line.trim() || line.startsWith("#")) continue;
      const p = line.split("\t");
      if (p.length < 7) continue;
      const exp = Number(p[4]);
      out.push(normalizeCookie({
        domain: p[0], hostOnly: p[1] !== "TRUE", path: p[2], secure: p[3] === "TRUE",
        expirationDate: exp > 0 ? exp : undefined, name: p[5], value: p.slice(6).join("\t"), httpOnly,
      }));
    }
    return out;
  }

  function toHeader(cookies) {
    return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  }

  function parseHeader(text) {
    return text.split(";").map((s) => s.trim()).filter(Boolean).map((pair) => {
      const i = pair.indexOf("=");
      return { name: i < 0 ? pair : pair.slice(0, i), value: i < 0 ? "" : pair.slice(i + 1) };
    });
  }

  // Returns { cookies?, local?, session? }; arrays of cookies / [key, value] entries.
  function parseImport(text, view) {
    const trimmed = text.trim();
    if (!trimmed) throw new Error("Nothing to import.");
    let data;
    try { data = JSON.parse(trimmed); } catch {
      if (view === "cookies") {
        const ns = parseNetscape(trimmed);
        if (ns.length) return { cookies: ns };
        if (trimmed.includes("=")) return { cookies: parseHeader(trimmed).map(normalizeCookie) };
      }
      throw new Error("Could not read input: expected JSON" + (view === "cookies" ? ", cookies.txt or a Cookie header." : "."));
    }

    const isBackup = data && !Array.isArray(data) && typeof data === "object" &&
      ("cookies" in data || "localStorage" in data || "sessionStorage" in data);
    if (isBackup) {
      const r = {};
      if (data.cookies) r.cookies = data.cookies.map(normalizeCookie);
      if (data.localStorage) r.local = toEntries(data.localStorage);
      if (data.sessionStorage) r.session = toEntries(data.sessionStorage);
      return r;
    }
    if (view === "cookies") {
      const arr = Array.isArray(data) ? data : Object.entries(data).map(([name, value]) => ({ name, value }));
      return { cookies: arr.map(normalizeCookie).filter((c) => c.name) };
    }
    return { [view]: toEntries(data) };
  }

  function toEntries(data) {
    const str = (v) => (typeof v === "string" ? v : JSON.stringify(v));
    if (Array.isArray(data)) {
      return data.map((e) => Array.isArray(e) ? [String(e[0]), str(e[1])] : [String(e.key ?? e.name), str(e.value ?? "")])
        .filter(([k]) => k && k !== "undefined");
    }
    if (data && typeof data === "object") return Object.entries(data).map(([k, v]) => [k, str(v)]);
    throw new Error("Expected an object or array.");
  }

  function storageToObject(items) {
    const o = {};
    for (const { key, value } of items) o[key] = value;
    return o;
  }

  return { normalizeCookie, exportCookie, toNetscape, toHeader, parseImport, storageToObject, toEntries };
})();
