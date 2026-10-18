# Yjs move: plan

Goal: two people typing at the same moment never overwrite each other, and formatting (bold, tables, images) merges correctly. The old OT channel (`/ws/documents/*`) stayed until phase 7, which removed it.

## Phase 1: backend relay (DONE)
- `V7__yjs_updates.sql`: table `document_yjs_updates`.
- `YjsRelayHandler` and `YjsWebSocketConfig`: new channel `/ws/yjs/{documentId}`, same token and access check as the old one. The server only stores and relays bytes. Viewers cannot send updates.
- `WebSocketConfig`: binary message limit raised to 4 MB.
- Limits: one server only (no Redis cluster relay yet), no per-connection rate limit yet.

## Phase 2: frontend packages and provider
- On your machine: `npm install yjs y-prosemirror y-protocols @tiptap/extension-collaboration @tiptap/extension-collaboration-cursor`
- New `rich/yjsProvider.js`: connects to `/ws/yjs/{id}`, applies replayed updates, sends local updates, tracks seq, reconnects.
- Test: two Node clients converge after random concurrent edits.

## Phase 3: editor on Yjs
- `RichEditor` uses the Collaboration extension (the Yjs document replaces `value` / `onHtml`). Turn off Tiptap's own undo (Yjs has per-user undo).
- Remote cursors with names and colours (Collaboration Cursor), replacing the old cursor and mouse layers for the rich editor.
- Remove the 0.3 s typing debounce and the whole-page HTML diff.

## Phase 4: storage, search, versions (DONE, not yet run against the real packages)
- First open of an existing HTML document: the first editor that finds no stored updates builds the Yjs document from the old HTML (`yjsSeed.js`, fixed client id so two editors doing it at the same moment produce identical items). Done in phase 3.
- Compaction: an editor sends a snapshot after N updates (`YjsProvider._maybeCompact`). Done in phase 3; in phase 5 it was made safe for several servers (it now claims only the number it has *everything* up to).
- HTML copy: one editor (the one with the lowest awareness id) writes the page's HTML into the old store every 2 s, so search, word count, print, the document list and version history still read it. Done in phase 3.
- Version restore (new): the server restores its own copy and saves "Before restore" as before; the restoring editor then writes the restored text into the Yjs page as one change (`RichEditor.restoreHtml`, called from `VersionsPanel` through `onRestored`), so every editor gets it live. Saving a named version first sends the editor's pending HTML copy (`onBeforeVersion`).
- Limits: ~~the "Before restore" and named versions are cut from the HTML copy, which can be about 2 s behind~~ (fixed in phase 7: `RichEditor.copyNow` sends a fresh copy from the editor you are using first). If two editors open an old document at the very same moment with different old text, both build the seed with the same Yjs ids, so Yjs keeps only one of them, and the two editors can show different text until one reloads. This needs two people opening the same never-edited old document in the same second with different stored text, which is unlikely because the stored text is the same for both.

## Phase 5: several servers and limits (DONE on the server in plain Java and tested there; Spring/Redis/Postgres parts not yet run)
- Different from the first plan: no lease owner. Postgres gives out per-document, gap-free update numbers (`V8__yjs_per_document_seq.sql`, `JdbcYjsStore`); the servers only pass frames on to each other over Redis (`RedisYjsBus`, one channel per document). See docs/CLUSTER.md.
- `YjsRelayCore` holds all logic with no Spring in it (join and replay, update, cursor frames, snapshot, access change, delete, token expiry, rate limit). `YjsRelayHandler` is the thin socket layer. 19 tests in `YjsRelayCoreTest` run two servers on one store and one bus.
- Rate limit per connection (`collab.ws.yjs.*`): a cursor frame over the limit is dropped; an update over the limit closes the connection (4429) because dropping it would silently lose it, and the client resends its state after reconnecting.
- Access removed (4403), document deleted (4404), token expired (4401), downgrade to viewer: all handled on every server.
- Browser: `seqTracker.js` notices a missing update number and reconnects; unconfirmed updates are resent after a reconnect.
- Not done: no limit on bytes per second (only frames per second and frame size); the replay of a very large document is one SELECT held under a per-document lock on the server.

## Phase 6: cut over (DONE in code; the week of running side by side is yours to do)
- Yjs was switched on by default and both channels kept running (the `VITE_YJS` switch no longer exists). The server logs one line a minute with sockets, stored updates, store errors and close codes (`YjsRelayCore.statsLine`).
- Steps to switch on, what to watch, and how to roll back safely (including clearing the Yjs tables before switching on again): docs/YJS-ROLLOUT.md.

## Phase 7: remove the old OT code (DONE in code; the Java parts and the real-Yjs tests have not run here)
Done, in the order planned:
1. **Presence, role, title, identity** moved onto the Yjs socket: awareness for who is here and who is typing, a server `INFO` frame (`hello`, `role`, `title`) for the rest (`rich/frames.js`, `YjsRelayCore`).
2. **The HTML copy** is a `COPY` frame the server writes to `documents.content` (`DocumentCopyService`); version create and restore use it. Old documents are seeded from `GET /api/documents/{id}`.
3. The editor no longer opens any other socket; the OT socket was removed from the server.
4. **Deleted:** server (`DocumentWebSocketHandler`, `LiveDocuments`, `OtDocument`, the lease code, tests), client (`ot/`, `merge`, `durable`, `history`, `find`, `CursorLayer`, `MouseLayer`, `FindBar`, `FindLayer`, `Toolbar`), the plain-text editor, `VITE_YJS`, `CURSOR-PROTOCOL.md`. `Editor.jsx` and `RichEditor.jsx` were rewritten around the Yjs provider.
5. k6 load test rewritten for `/ws/yjs` (`loadtest/k6-collab.js`); CI now also runs `npm ci`, `npm test` and `npm run build`.
6. **Three problems found at the end of phase 7, fixed:**
   - *Anyone could suppress the HTML copy* by claiming to be the leader in awareness. The leader is now only an optimisation: every other editor also writes the copy, at most every 30 s (`BACKUP_COPY_MS` in `RichEditor.jsx`).
   - *A viewer could not open a never-edited old document.* A viewer now builds the seed locally and sends nothing; the provider keeps it as `localOnly` and sends the whole state if the viewer is later made an editor (`YjsProvider.setCanEdit`).
   - *Unsent changes were lost if the tab closed or crashed.* While changes stay unconfirmed for 1.5 s the whole page state is kept in IndexedDB (`rich/localBackup.js`, no new npm package), removed once the server confirms, merged back when the same person reopens the document, and removed for every document on an explicit sign-out.

Known limit: restore only replaces the stored HTML copy; the editor that clicked "restore" writes it into the live page. Calling the restore endpoint without an editor open leaves the Yjs page unchanged, and the next editor's copy overwrites the restore.

Behaviour changes: the footer no longer shows "Revision N" or "Last edit by"; the old text-draft recovery is replaced by the backup above (and old `collab.draft.*` keys are deleted on load).

What was and was not run: see `docs/YJS-ROLLOUT.md` ("Before the first deploy"). Not run: `mvn` (nothing Java was compiled or tested after phase 5 besides the plain-Java relay tests), `npm run build`, `yjs.test.mjs` against real Yjs, the k6 script, anything in a real browser.
