// Frame layout of the Yjs socket (the server side is YjsRelayCore.java, documented in
// docs/WS-PROTOCOL.md). Pure functions, no Yjs and no WebSocket, so plain Node can test them.

export const UPDATE = 0;
export const AWARENESS = 1;
export const SYNCED = 2;
export const SNAPSHOT = 3;
export const ACK = 4;
export const INFO = 6; // server -> client: {"t":"hello"|"role"|"title", ...} as UTF-8 JSON
export const COPY = 7; // client -> server: the page as HTML (UTF-8), stored for search, versions, print

// Same limit as YjsRelayCore.MAX_COPY_BYTES. A bigger copy is never sent (the server would ignore it).
export const MAX_COPY_BYTES = 2 * 1024 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const frame = (tag, ...parts) => {
  const size = 1 + parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  out[0] = tag;
  let at = 1;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

/** A COPY frame for `html`, or null when it is too big to be stored. */
export function copyFrame(html) {
  const bytes = encoder.encode(String(html ?? ''));
  if (bytes.length > MAX_COPY_BYTES) return null;
  return frame(COPY, bytes);
}

export const normRole = (r) => {
  const v = String(r ?? '').toUpperCase();
  return v === 'OWNER' || v === 'EDITOR' || v === 'VIEWER' || v === 'COMMENTER' ? v : null;
};

/**
 * Reads an INFO frame. Returns one of
 *   {t:'hello', userId, name, role}   {t:'role', role}   {t:'title', title}
 * or null for anything else (a newer server may add kinds; an older client ignores them).
 */
export function parseInfo(u8) {
  if (!u8 || u8.length < 2 || u8[0] !== INFO) return null;
  let m;
  try { m = JSON.parse(decoder.decode(u8.subarray(1))); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  if (m.t === 'hello' && typeof m.userId === 'string') {
    return { t: 'hello', userId: m.userId, name: typeof m.name === 'string' ? m.name : '', role: normRole(m.role) };
  }
  if (m.t === 'role') {
    const role = normRole(m.role);
    return role ? { t: 'role', role } : null;
  }
  if (m.t === 'title' && typeof m.title === 'string') return { t: 'title', title: m.title };
  return null;
}
