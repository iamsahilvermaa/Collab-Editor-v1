// WebSocket connection + message shapes (see docs/WS-PROTOCOL.md).
// All guessing about field names lives in this file, so if your server uses
// a different name for something, fix it here only.

export const CLOSE = {
  TOKEN_EXPIRED: 4401,
  ACCESS_REMOVED: 4403,
  DOC_GONE: 4404,
  RATE_LIMITED: 4429,
};

export function wsUrl(docId, token) {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws/documents/${encodeURIComponent(docId)}?token=${encodeURIComponent(token)}`;
}

// Normalise a user object from joined / presence_* messages.
export function normUser(u) {
  if (!u) return null;
  if (typeof u === 'string') u = { userId: u };
  const id = u.userId ?? u.id;
  return {
    id,
    name: u.displayName || u.name || u.username || u.email || String(id).slice(0, 8),
    role: u.access ?? u.role ?? null, // the server calls it `access` (OWNER | EDITOR | VIEWER)
  };
}

export function usersFromJoined(data) {
  const list = data.peers || data.users || data.participants || data.presence || data.members || [];
  return list.map(normUser).filter(Boolean);
}

export function openSocket(docId, token, handlers) {
  const ws = new WebSocket(wsUrl(docId, token));
  ws.onopen = () => handlers.onOpen?.();
  ws.onclose = (e) => handlers.onClose?.(e.code, e.reason);
  ws.onerror = () => {};
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handlers.onMessage?.(msg.type, msg.data ?? {});
  };
  return {
    sendOp: (baseRevision, ops) =>
      ws.send(JSON.stringify({ type: 'op', data: { baseRevision, ops } })),
    ping: () => ws.send(JSON.stringify({ type: 'ping' })),
    // Live caret / selection. anchor = where the selection started, head = the caret.
    cursor: (anchor, head, revision) =>
      ws.send(JSON.stringify({ type: 'cursor', data: { anchor, head, revision } })),
    // "I am typing" / "I stopped". Server drops it for viewers.
    typing: (on) => ws.send(JSON.stringify({ type: 'typing', data: { typing: !!on } })),
    // Live mouse pointer. x, y are fractions (0 to 1) of the editor box.
    mouse: (x, y) => ws.send(JSON.stringify({ type: 'mouse', data: { x, y } })),
    close: (code = 1000) => ws.close(code),
    get open() { return ws.readyState === WebSocket.OPEN; },
  };
}

const hueFor = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
};
export const colorFor = (id) => `hsl(${hueFor(id)} 65% 45%)`;
export const colorAlpha = (id, a) => `hsl(${hueFor(id)} 70% 55% / ${a})`;
