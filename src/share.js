// End-to-end encrypted one-time sharing through the relay in /relay.
// The code is the secret: the relay only sees SHA-256(code) and AES-GCM ciphertext.
const Share = (() => {
  const RELAY_URL = "https://sce-relay.premdivyan.workers.dev";
  const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"; // no 0/O, 1/I/L, U
  const CODE_LEN = 12;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function newCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
    let s = "";
    for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
    return s;
  }

  function normalize(code) {
    return String(code).toUpperCase().replace(/[^0-9A-Z]/g, "")
      .replace(/O/g, "0").replace(/[IL]/g, "1");
  }

  function format(code) {
    return code.match(/.{1,4}/g).join("-");
  }

  function b64(buf) {
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function codeId(code) {
    const h = await crypto.subtle.digest("SHA-256", enc.encode(`sce-id:${code}`));
    return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function codeKey(code) {
    const base = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: enc.encode("sce-share-v1"), iterations: 200000, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  async function gzip(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function gunzip(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function relayError(res) {
    try { return (await res.json()).error || `Relay error ${res.status}`; } catch { return `Relay error ${res.status}`; }
  }

  async function send(payload) {
    const code = newCode();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await codeKey(code);
    const plain = await gzip(enc.encode(JSON.stringify(payload)));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
    const body = JSON.stringify({ v: 1, iv: b64(iv), data: b64(cipher) });
    const res = await fetch(`${RELAY_URL}/share/${await codeId(code)}`, {
      method: "PUT", headers: { "Content-Type": "text/plain" }, body,
    });
    if (!res.ok) throw new Error(await relayError(res));
    const { expiresAt } = await res.json();
    return { code: format(code), expiresAt };
  }

  async function receive(input) {
    const code = normalize(input);
    if (code.length !== CODE_LEN) throw new Error(`Codes are ${CODE_LEN} characters, like ABCD-EFGH-JKMN.`);
    const res = await fetch(`${RELAY_URL}/share/${await codeId(code)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(await relayError(res));
    const { iv, data } = JSON.parse(await res.text());
    let plain;
    try {
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await codeKey(code), unb64(data));
    } catch {
      throw new Error("Could not decrypt the shared data.");
    }
    return JSON.parse(dec.decode(await gunzip(new Uint8Array(plain))));
  }

  return { send, receive, normalize, format, RELAY_URL };
})();
