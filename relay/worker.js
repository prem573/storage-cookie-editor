// One-time encrypted share relay. Stores opaque ciphertext under a hashed code id,
// returns it once, then deletes it. It never sees the code or the decryption key.
const TTL_SECONDS = 600;
const MAX_BYTES = 5 * 1024 * 1024;
const ID_RE = /^[a-f0-9]{32}$/;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (url.pathname === "/" || url.pathname === "/health") return json({ ok: true, service: "storage-cookie-editor relay" });

    const m = url.pathname.match(/^\/share\/([^/]+)$/);
    if (!m) return json({ error: "Not found" }, 404);
    const id = m[1];
    if (!ID_RE.test(id)) return json({ error: "Invalid code" }, 400);
    const key = `share:${id}`;

    if (request.method === "PUT") {
      const len = Number(request.headers.get("Content-Length") || 0);
      if (len > MAX_BYTES) return json({ error: "Share is too large (max 5 MB)" }, 413);
      const body = await request.text();
      if (!body || body.length > MAX_BYTES) return json({ error: "Share is empty or too large (max 5 MB)" }, 413);
      if (await env.SHARES.get(key)) return json({ error: "Code already in use" }, 409);
      await env.SHARES.put(key, body, { expirationTtl: TTL_SECONDS });
      return json({ ok: true, expiresAt: Date.now() + TTL_SECONDS * 1000 });
    }

    if (request.method === "GET") {
      const body = await env.SHARES.get(key);
      if (!body) return json({ error: "Code not found, already used, or expired" }, 404);
      await env.SHARES.delete(key);
      return new Response(body, { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store", ...CORS } });
    }

    return json({ error: "Method not allowed" }, 405);
  },
};
