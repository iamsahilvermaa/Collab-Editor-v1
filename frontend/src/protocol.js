// Shared constants for the live-editing socket (see docs/WS-PROTOCOL.md). The socket itself is
// rich/yjsProvider.js; the frame layout is rich/frames.js.

// WebSocket close codes the server uses on /ws/yjs/{documentId}.
export const CLOSE = {
  TOKEN_EXPIRED: 4401,
  ACCESS_REMOVED: 4403,
  DOC_GONE: 4404,
  RATE_LIMITED: 4429,
};

// A stable colour per user, used for avatars and for the name flag on a remote cursor.
const hueFor = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
};
export const colorFor = (id) => `hsl(${hueFor(id)} 65% 45%)`;
