# Collab Editor frontend (React + Vite)

## Run
```bash
cd frontend
npm install
npm test            # client OT simulation (no install needed, plain node)
npm run dev         # http://localhost:5173, proxies /api and /ws to :8080
npm run build       # writes into backend/src/main/resources/static/app
```
After `npm run build`, open http://localhost:8080/app/index.html.
If that page returns 401/403, add `/app/**` next to `/ws-test.html` in your
Spring Security permit-all list.

Test with two people: open one normal window and one private window, sign in
as raj@test.com and priya@test.com (the token is kept per tab in sessionStorage).

## Layout
- `src/ot/ot.js`      transform, apply, diff, caret mapping (port of Ot.java rules)
- `src/ot/client.js`  inflight + buffer state machine
- `src/ot/simulation.test.mjs`  5000 random runs, N clients, random delay
- `src/protocol.js`   WebSocket + message shapes (only place with field-name guesses)
- `src/components/`   Login, Sidebar, Editor (top bar, writing page, status bar), SidePanel (History / People / Activity), ShareModal, NewDocModal

## Assumptions to verify against docs/WS-PROTOCOL.md
- Envelope `{type, data}`; `ack.data.revision`; `op.data = {from, revision, ops}`.
- `joined.data` has `text`, `revision`, `you.{userId,role}`. Online users are read from
  `users`/`participants`/`presence`/`members` (whichever exists).
- `presence_join/update` carry `{userId, role, name|displayName|email}`; `presence_leave` carries `userId`.
- Document list items have `id`, `title`, optionally `role`; versions have `id, kind, label, createdAt`.
- Same-position insert tie-break: the op ordered first on the server stays left.

## Known gaps
- Live cursors of other users are not drawn: the server has no cursor message yet.
- No rich text (bold, headings), comments or AI panel: the server only syncs plain text.
- If your role is not found in the `joined` message, the page lets you try editing and the server still enforces permissions. Open the browser console: the `joined` message is logged as `[collab] joined`.
- After a dropped connection, unconfirmed edits are discarded (the user is told).

