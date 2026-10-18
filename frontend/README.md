# Collab Editor frontend (React + Vite + Tiptap + Yjs)

## Run
```bash
cd frontend
npm install
npm test            # unit tests (plain node); yjs.test.mjs needs the installed packages
npm run dev         # http://localhost:5173, proxies /api and /ws to :8080
npm run build       # writes into backend/src/main/resources/static/app
```
After `npm run build`, open http://localhost:8080/app/index.html. The built bundle is not kept in the
repo; Docker builds it. Test with two people: one normal window and one private window, signed in as
raj@test.com and priya@test.com (the token is kept per tab in sessionStorage).

## How the editor works
The page is a Tiptap editor whose content is a shared Yjs document. One WebSocket
(`/ws/yjs/{documentId}`, protocol in `docs/WS-PROTOCOL.md`) carries everything:
- the page (Yjs updates) and who is here (Yjs awareness: name, role, typing, cursor),
- from the server: my identity and role, role changes and renames (INFO frames),
- to the server: the page as HTML (COPY frame), which search, versions, print and the document list read.

`Editor.jsx` is the screen (top bar, page, status bar, banners); `rich/RichEditor.jsx` is the Tiptap page.

## Layout
- `src/rich/yjsProvider.js`  the socket client: replay, send, ACKs, reconnect, INFO, COPY, `busy`, device backup (+ `yjs.test.mjs`, two clients converge)
- `src/rich/frames.js`  frame tags and the pure encode/parse helpers (+ `frames.test.mjs`)
- `src/rich/localBackup.js`  unsent changes kept in IndexedDB until the server confirms them (+ `localBackup.test.mjs`)
- `src/rich/seqTracker.js`  notices a missing update number (+ test)
- `src/rich/yjsSeed.js`  builds the Yjs page from stored HTML, the first time an old document is opened
- `src/rich/RichEditor.jsx`, `collab.js`, `extensions.js`  the Tiptap editor and its Yjs extensions
- `src/rich/Dock.jsx`, `RichFind.jsx`  floating toolbar; find and replace (+ `find.js`, `findcore.js`, tests)
- `src/rich/html.js`, `diff.js`  HTML cleaning and conversion of old Markdown documents, outline and counts; version compare (+ tests)
- `src/editing/`  `format.js` (helpers and Markdown conversion for old documents), `render.js` (print), `viewPrefs.js` (font, zoom, spacing; saved per browser), `typing.js` ("X is typing"), `legacyDrafts.js` (removes text drafts left by older versions)
- `src/components/`  Login, Sidebar, Workspace (document list), Editor, SidePanel (History / Outline / People / Activity), ShareModal, NewDocModal, DocDetailsModal, ProfileModal, ShortcutsModal, Modal, Toasts and small pieces
- `src/protocol.js`  close codes and the user colour
- `src/styles.css`  the whole design (light and dark); `src/rich/rich.css` for the page

## Behaviour worth knowing
- **Offline / flaky network:** typing continues and merges when the connection returns. While the server has not confirmed changes for 1.5 s, the whole page state is stored on the device and comes back (merged) the next time the same person opens the document. An explicit sign-out asks first, then removes it; a session that merely expires keeps it. Without IndexedDB, closing the tab with unconfirmed changes shows the browser's "leave site?" question.
- **Old documents:** a document written before the Yjs move is seeded from its stored HTML (or Markdown, converted) by the first editor who opens it. A viewer builds the same page locally and sends nothing until made an editor.
- **Roles:** the server enforces them. The page is read-only until the first full load (page, identity and stored copy), then follows the role the server reports, including live changes.
- **HTML copy:** one editor writes it about 2 s after typing stops; the others write it at most every 30 s as a safety net. Saving or restoring a version sends a fresh copy first.
- **Sanitising:** HTML from other people and from old versions passes through an allow-list (`rich/html.js: cleanHtml`) and then the editor's schema.
- Undo and redo are per person (Yjs) and are not cleared by a reconnect.

## Not in this app
Comments, folders, storage quotas, Google sign-in, link-sharing options, pages/headers/footers (the page is one flowing canvas), picture cropping.
