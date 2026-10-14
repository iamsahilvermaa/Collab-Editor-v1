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
- `src/editing/format.js`  pure text-formatting helpers used by the toolbar (+ `format.test.mjs`)
- `src/editing/history.js`  undo/redo that stays correct while others type (+ `history.test.mjs`)
- `src/editing/durable.js`  remembers what the server has saved (`saved` + `epoch`) and, after a server restart, puts back accepted edits the server forgot (+ `restart.test.mjs`: 600 randomized runs with crashes)
- `src/editing/typing.js`  "X is typing" sender (throttled, idle stop) and expiry of other people's signals (+ `typing.test.mjs`)
- `src/editing/find.js`  find / replace helpers (+ `find.test.mjs`)
- `src/editing/viewPrefs.js`  font, size, zoom, line spacing, alignment, direction, spell check; saved per browser
- `src/components/Toolbar.jsx`  ribbon with 4 tabs (Home, Insert, Edit, View)
- `src/components/FindBar.jsx`, `FindLayer.jsx`  find/replace bar and match highlighting
- `src/components/`   Login, Sidebar (navigation), Workspace (document grid/list), Editor (top bar, writing page, status bar), SidePanel (History / Outline / People / Activity), ShareModal, NewDocModal (templates), DocDetailsModal, ProfileModal, ShortcutsModal, Modal, Toasts
- `src/styles.css`    the whole design (tokens, light/dark themes) in one file; the last section ("Integration layer") styles the parts the editor needs on top of the base design
- Icons come from `lucide-react`; `components/Icons.jsx` is a small local set used for a few extra icons and the toolbar

Not in this app (the backend has no support for them): comments, folders, storage quotas, Google sign-in, link-sharing options. Documents are plain text; the toolbar writes Markdown into it.

## Assumptions to verify against docs/WS-PROTOCOL.md
- Envelope `{type, data}`; `ack.data.revision`; `op.data = {from, revision, ops}`.
- `joined.data` has `text`, `revision`, `you.{userId,role}`. Online users are read from
  `users`/`participants`/`presence`/`members` (whichever exists).
- `presence_join/update` carry `{userId, role, name|displayName|email}`; `presence_leave` carries `userId`.
- Document list items have `id`, `title`, optionally `role`; versions have `id, kind, label, createdAt`.
- Same-position insert tie-break: the op ordered first on the server stays left.

## Known gaps
- Live cursors of other users are not drawn: the server has no cursor message yet.
- **Layout decision:** this is a flowing web document (one continuous canvas, like Google Docs without print pages). Page size, margins, headers/footers, page breaks and multi-column layouts are out of scope.
- The toolbar works on plain text: Bold, Italic, Underline, Highlight, headings, lists and quotes insert Markdown/HTML-style marks (`**bold**`, `_italic_`, `<u>underline</u>`, `==highlight==`, `# Heading`) instead of real styling, because the server only syncs plain text. Font, size, zoom, line spacing, alignment and RTL are local to each browser (they apply to the whole page, not to a selection).
- Images are stored as HTML `<img>` tags in the shared text (URL or a small data URL from this device), with alt text, caption, width and wrap/align. They are not drawn inside the textarea; collaborators still see the same markup.
- Format painter copies Markdown/HTML marks from a selection and paints them onto the next selection. Keep-with-next is a paginated-Word feature, so it is not used here.
- Outline (side panel) lists headings; Insert → table of contents writes a heading list into the document.
- Undo/redo is per person: it only reverts your own edits and keeps what others typed. It is cleared when the connection is re-established.
- No comments or AI panel.
- If your role is not found in the `joined` message, the page lets you try editing and the server still enforces permissions. Open the browser console: the `joined` message is logged as `[collab] joined`.
- After a dropped connection, unconfirmed edits are kept and merged back in (`editing/merge.js`).
- If the server crashes before saving, the edits it had accepted are still on screen in every connected browser; on reconnect the first browser puts them back (`editing/durable.js`). Limits: edits are lost only if no browser that saw them is still open, and when two browsers restore at the same moment the same line can appear twice (reconnects are spread out with random delay to make this rare).
- Title changes are pushed live (`title_changed`); description changes are not.

