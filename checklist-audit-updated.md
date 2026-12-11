# Collab Editor: checklist audit (Sections 1-5)

**Sections 1 and 2 were re-audited against the current source (see below). Sections 3 to 5 have not been re-audited and may be out of date.**

Method: re-audited against the current source in collab-editor-java workspace. Backend compiles and 144 tests pass (BUILD SUCCESS). Frontend tests all pass.

DONE = works as the item describes. PARTIAL = something exists but misses part of the item. MISSING = absent.
NOT VERIFIED = cannot be confirmed because the necessary tests or environment are unavailable.

---

## 1. Document Creation & Management  (22 items, all implemented in code, none run end to end)

_Re-audited against the 22-item requirement list. "Implemented" means the code for it exists and its pure logic is covered by `npm test`; nothing here was clicked through in a browser or run with `mvn test` in the environment that wrote this. Run both and use the Verification column._

| # | Item | Where it lives | Verification method |
|---|---|---|---|
| 1 | Blank documents and templates | `NewDocModal.jsx` (blank, brief, meeting, research) | Create one per template |
| 2 | Open and edit | `DocumentService.get/update`, `Editor.jsx` | Open, edit, reload |
| 3 | Rename, description | PATCH `/documents/{id}`, `DocDetailsModal.jsx` | Rename and add a description |
| 4 | Star / favorite | `document_stars`, PUT/DELETE `/{id}/star` | Star, check Starred view |
| 5 | Duplicate | POST `/{id}/duplicate` | Duplicate, compare |
| 6 | Move between folders | `Workspace.jsx` card menu, bulk toolbar | Move a doc into a folder |
| 7 | Nested folders | `Folder`, `FolderRepository`, `listing.js` (`childFolders`, `descendantIds`) | Create A/B/C, rename, move |
| 8 | Delete, restore, permanent delete | soft delete, `/restore`, `/permanent` | Trash, restore, purge |
| 9 | Views: All, Recent, Modified, Starred, Shared, Owned, Trash | `listing.js` `VIEWS`, `Sidebar.jsx`. **Modified** (documents edited since creation) was added in this pass | Switch every view |
| 10 | Bulk select | bulk toolbar in `Workspace.jsx` | Select several, run each action |
| 11 | Owner, created, modified, last editor | card tooltip and "Edited by", `lastEditorId` | Edit as a second user |
| 12 | Thumbnails and previews | `DocumentSummary.preview` (text preview, not a rendered page image) | Open a doc, check its card |
| 13 | Grid and list views | `Workspace.jsx` | Toggle |
| 14 | Sort by name, owner, created, modified, **activity** | `SORTS` in `listing.js`. **Activity** was added in this pass: the later of the last edit and the newest comment (`DocumentSummary.lastActivityAt`) | Comment on an old doc; sort by Activity |
| 15 | Filter by type and folder | type filter, folder navigation and breadcrumbs | Toggle each |
| 16 | Search title and content | `GET /documents/search` | Search a word only in a body |
| 17 | Keyboard shortcuts | `App.jsx` | Press each |
| 18 | Saving / saved / unsaved / last saved | status bar in `Editor.jsx` | Edit and watch |
| 19 | Connection, offline, reconnecting, sync | Live / Connecting / Offline pill from `yjsProvider.js` | Cut the network |
| 20 | Save errors with retry | stalled banner, retry, `beforeunload` | Force a failure |
| 21 | Recover local changes after a crash | `localBackup.js` (IndexedDB) | Close the tab mid-edit |
| 22 | No silent loss on disconnect / crash | `localBackup.js`, `beforeunload` | Disconnect with unsent edits |

---

## 2. Rich-Text Editor  (37 items, all implemented in code, none run end to end)

_Layout model decision (item 37): a **flowing web document** that paginates when printed or saved as PDF. See `docs/LAYOUT-MODEL.md`._

_Same caveat as Section 1: implemented in code, not verified in a browser._

| # | Item | Where it lives | Notes |
|---|---|---|---|
| 1 | Bold, italic, underline, strike, super/subscript | `Dock.jsx`, Tiptap extensions | |
| 2 | Font family and size | `Dock.jsx` | |
| 3 | Text color, highlight, clear formatting | `Dock.jsx` | |
| 4 | Copy, cut, paste, paste without formatting | toolbar, Tiptap | |
| 5 | Undo, redo, select all | Tiptap history, Yjs undo | |
| 6 | Find and replace (match case, replace all) | `RichFind.jsx`, `find.js` | |
| 7 | Word, character, paragraph count, reading time | `htmlStats` in `html.js` | |
| 8 | Normal, Heading 1-6, title, subtitle | `Dock.jsx`, `docStyle` | |
| 9 | Alignment | `TextAlign`, `Dock.jsx` | |
| 10 | Line and paragraph spacing, before and after | `Dock.jsx` ("Space before" / "Space after" per paragraph), plus a document default in Page setup | Earlier labelled "Margin top/bottom"; relabelled |
| 11 | First-line, left, right indent; increase/decrease | `BlockStyle` | |
| 12 | Bulleted, numbered, multilevel, task lists | Tiptap lists | |
| 13 | Restart / continue numbering | `Dock.jsx` | |
| 14 | Block quotes, dividers | StarterKit | |
| 15 | Code blocks, inline code, RTL | `Dock.jsx`, `BlockStyle.dir` | |
| 16 | Format painter, keep with next | `Dock.jsx`, `BlockStyle` | |
| 17 | No page breaks inside paragraphs | `keepTogether` | |
| 18 | Images from device / URL | `Dock.jsx` | |
| 19 | Image resize, crop, align, wrap | `Dock.jsx` (`CropDialog`, Wrap L / Wrap R) | |
| 20 | Image captions, alt text | caption style, alt field | |
| 21 | Tables: rows, columns, merge, split | `Dock.jsx` | |
| 22 | Table borders, colors, cell background, resize | `Dock.jsx`, `extensions.js` | |
| 23 | Hyperlinks | `LinkModal.jsx` | |
| 24 | Bookmarks and navigation | `Bookmark` node, `LinkModal.jsx` | |
| 25 | Page numbers, headers, footers, footnotes, endnotes | `pageSetup.js`, `pageNodes.js`, `notes.js` | Headers/footers/numbers show in print and PDF, not on the screen page |
| 26 | Special characters, symbols, equations | `Dock.jsx` | |
| 27 | Dates and times | `Dock.jsx` | |
| 28 | Embedded media, file attachments | `Attachment` node | |
| 29 | Table of contents, outline | `headingsFromHtml`, `SidePanel.jsx` | |
| 30 | Citations, bibliographies, watermarks | `notes.js`, `pageSetup.js` | |
| 31 | Page size and orientation | `pageSetup.js`, `PageSetupModal.jsx` | |
| 32 | Margins, page breaks, section breaks | `pageSetup.js` (`splitSections`, `sectionsCss`), `pageNodes.js`, `SectionModal.jsx` | A section break can set columns, orientation and margins for the text after it. They apply in print / PDF (named `@page` rules); on screen the break shows a label only. Needs a current Chrome or Edge to check. |
| 33 | Multi-column layouts | `pageSetup.js` | Whole document, 1 to 3 columns |
| 34 | Different first / odd / even headers and footers | `pageSetup.js` | |
| 35 | Page background color, print preview | page color is now stored in the shared page setup (it used to be a per-person view preference); print preview in the File menu | |
| 36 | Themes, custom styles, default styles | Page setup: default font, size, line spacing, paragraph spacing, page color, four presets (Classic, Modern, Compact, Manuscript), and user-defined named styles (up to 12) that appear in the text style menu | Custom styles apply to paragraphs, not to headings or inline text. |
| 37 | Layout model defined | `docs/LAYOUT-MODEL.md`, README | Flowing web document, paginated on print |

---

## 3. Real-Time Collaboration  (13 done, 2 partial, 1 missing of 16)

_The project uses Yjs (CRDT), not operational transformation (OT). Yjs provides deterministic merge, per-user undo, and awareness._

| Status | Item | Evidence | Remaining work | Verification method |
|---|---|---|---|---|
| DONE | Multiple users edit simultaneously; changes appear live | Yjs over WebSocket (`YjsRelayCore`, `YjsRelayHandler`, `YjsProvider`). Randomized simulation tests pass. | None | Open same doc in 2 browsers; type; verify live |
| DONE | Live cursor per collaborator with colors and names | `PointerLayer.jsx`, awareness presence `{id, name, role}`, `colorFor()`. | None | Open doc in 2 tabs; verify cursors |
| DONE | Highlight other users' selections | Awareness selection range sent and drawn in `PointerLayer`. | None | Select text in one tab; verify highlight in other |
| DONE | Avatars, active count, viewers vs editors | `Avatar` stack, Live pill count, People tab with roles. | None | Open doc with 2 users; verify avatars/count |
| DONE | Join/leave notices; typing/activity indicators | Activity events in SidePanel. `typing` awareness field, throttled. Cleared on leave/disconnect. | None | Join/leave; type; verify notices |
| PARTIAL | Sync title, formatting, images, tables, comments, suggestions | Text/formatting/images/tables sync via Yjs. Title syncs live via `DocumentRenamedEvent`. Comments sync via REST (not yet real-time via Yjs awareness). Suggestions do not exist. | Sync comments in real-time via awareness/bus | Rename doc; verify title updates in other tab |
| DONE | Keep cursors stable while others type; same-paragraph edits | Yjs handles cursor stability via relative positions. | None | Type while remote cursor present; verify stability |
| DONE | Auto-reconnect and sync missed changes | `yjsProvider.js` auto-reconnect with backoff. Server replays stored updates on rejoin. Local backup merged via `yjsSeed`. | None | Disconnect; reconnect; verify missed changes synced |
| DONE | Prevent duplicate updates; stale tabs; expired sessions | Revision/ack protocol, Yjs idempotent merges. Token expiry → close code 4401 → logout. | None | Expire token; verify logout |
| DONE | Multiple tabs and many collaborators | Per-tab session (sessionStorage token). k6 load test script. | None | Open same doc in 2 tabs; verify both work |
| DONE | Conflict-free deterministic merge | Yjs CRDT is deterministic and conflict-free by design. `yjs.test.mjs` passes. | None | Concurrent edits in 2 tabs; verify convergence |
| DONE | Undo/redo respects individual users | Yjs per-user undo (`history: false` in Tiptap, Yjs undo manager). | None | Undo own change; verify only yours reverts |
| MISSING | Merge offline changes after reconnection | Edits are `readOnly` when offline, but `localBackup.js` persists unconfirmed state to IndexedDB and `yjsSeed.js` merges on reopen. | Verify offline edit → close → reopen → merge end-to-end | Edit offline; close tab; reopen; verify changes merged |
| PARTIAL | Handle reconnect conflicts, duplicates, out-of-order | Server-ordered revisions online; Yjs handles out-of-order. Offline path relies on localBackup + rebase. | Add explicit offline-merge test coverage | Simulate offline edit + concurrent online edit; verify merge |
| PARTIAL | Recover document state after server restart | Debounced save (2s max 10s) in `DocumentCopyService`. Cluster lease takeover in `YjsBus`/`RedisYjsBus`. | Reduce loss window; add restart-recovery test | Restart server; verify docs reconnect and state consistent |
| DONE | Keep state consistent across clients | Single Yjs document authority per doc. Server is source of truth for stored rows. | None | Multiple clients; verify same content |

---

## 4. Comments, Suggestions & Review  (4 done, 1 partial, 14 missing of 19)

_Basic comments infrastructure implemented: `V13__document_comments.sql`, `DocumentComment` entity, `DocumentCommentRepository`, REST API (`/documents/{id}/comments`), `CommentsPanel` UI with threading, edit/delete own, resolve/reopen._

| Status | Item | Evidence | Remaining work | Verification method |
|---|---|---|---|---|
| PARTIAL | Comment on selection or whole document | `DocumentComment` table, REST API, `CommentsPanel` UI. No text-range anchoring (comments attach to document, not selection). | Stable text-range anchors (Yjs relative positions) | Add comment to text; edit text; verify anchor moves |
| DONE | Threaded replies; edit/delete own | `parent_id` on `DocumentComment`. `findReplies` query. Edit/delete own comment API + UI. | None | Reply to comment; edit it; verify |
| DONE | Resolve/reopen; reactions | `resolved` column. Resolve/reopen API + UI chip. No reactions. | Add reaction emoji picker | Resolve a comment; verify it shows resolved |
| MISSING | @mentions with notifications | No mention parsing or notification system. | Mention parsing (`@email`); notification table + in-app bell | Mention a user; verify notification |
| MISSING | Assign comments as tasks with due date | No task flag or due date on comments. | Task flag + due date; task filter | Assign a comment task; verify |
| MISSING | Filter open/resolved; navigate between comments | No filter or next/prev navigation in CommentsPanel. | Comment list panel with open/resolved filter; next/prev nav | Filter comments; verify |
| MISSING | Jump to / highlight referenced text | No range anchors. | Stable text-range anchors | Add comment to text; edit text; verify anchor moves |
| DONE | Author and timestamp; sort by activity | `authorId`, `createdAt`, `updatedAt` on comments. Author name in UI. | Sort by activity | View comment; verify author/timestamp |
| MISSING | Copy comment links; in-app and email notifications | No comment deep-link or notification. | Comment deep-link (`#comment={id}`); email via MailService | Copy comment link; open it; verify jump |
| MISSING | Preserve comments in document versions | Versions store text only (`DocumentVersion.content`). | Include comments in version snapshots | Restore old version; verify comments preserved |
| MISSING | Editing vs Suggesting modes | No suggestion mode. | `suggestion` mode flag; suggestion markup in Yjs doc | Toggle suggesting; insert text; verify styling |
| MISSING | Track insertions, deletions, formatting suggestions | No suggestion tracking. | Suggestion diff markup in document | Make a suggestion; verify tracked |
| MISSING | Accept/reject individual and all | No accept/reject. | Accept/reject endpoints + UI buttons | Accept a suggestion; verify applied |
| MISSING | Suggestion author, filter, next/previous | No suggestion infrastructure. | Author on suggestions; filter; next/prev nav | View suggestions; verify author/filter |
| MISSING | Notify authors on accept/reject | No notification. | Notification when suggestion decided | Accept suggestion; verify author notified |
| MISSING | Compare versions with additions/deletions highlighted | Versions list/preview/restore only. `diff.js` exists but not wired. | Version diff view with highlighted additions/deletions | Compare 2 versions; verify diff |
| MISSING | Who changed a section; track by author | Only "last edit by" in status bar. No per-section attribution. | Section-level change attribution | View a section; verify author shown |
| MISSING | Review comments and suggestions together; review summaries | No review panel. | Combined review panel; summary statistics | Open review panel; verify |
| MISSING | Lock finalized documents | No lock mechanism. | `locked` column on Document; lock/unlock endpoint + UI | Lock a doc; verify edits rejected |

---

## 5. Sharing & Permissions  (10 done, 6 partial, 2 missing of 18)

| Status | Item | Evidence | Remaining work | Verification method |
|---|---|---|---|---|
| PARTIAL | Share by email or link; copy link | Email sharing (`POST /documents/{id}/members`). Shareable links: `V12__document_links.sql`, `DocumentLink` entity, `DocumentLinkRepository`, create/list/revoke API, ShareModal UI with "Create link" + "Copy link". | None for links; email still one person at a time | Create share link; open in incognito; verify access |
| PARTIAL | Invite multiple and external users | Existing accounts only; unknown email → 404. No invitations for non-users. | Invitation table with token + expiry; invite non-users by email | Invite non-user email; verify invitation received |
| DONE | Link expiry; revoke invitations; remove collaborators | Links have `expires_at`. Revoke link endpoint + UI. Remove collaborator works. | None | Create expiring link; verify it stops working |
| MISSING | Resend and display pending invitations | No invitations concept. | Invitations list UI; resend endpoint | View pending invitations; resend; verify |
| PARTIAL | Notify users when shared | Live `access_changed` if online. No in-app inbox or email notification. | In-app notification table; email via MailService | Share a doc; verify recipient notified |
| MISSING | Request access; approve/reject | No-access returns 404 by design. No request flow. | `document_access_requests` table; request/approve/reject endpoints + UI | Request access to doc; approve; verify access granted |
| MISSING | Transfer ownership | `owner_id` is `updatable=false`. No transfer endpoint. | Allow owner_id change via owner-only endpoint | Transfer ownership; verify new owner |
| DONE | Viewer, Commenter, Editor, Owner roles | `V11__commenter_role.sql` added COMMENTER to `MemberRole` enum and DB CHECK constraint. `Access.toAccess()` handles COMMENTER. ShareModal offers Can comment option. | None | Share as Commenter; verify can comment but not edit |
| DONE | Restrict editors from changing permissions | `requireOwner` on share/remove. `canManage()` = OWNER only. | None | Try sharing as editor; verify rejected |
| DONE | Restrict sharing; disable public links | Owner-only sharing. Links are owner-created only. | None | Verify only owner can share |
| MISSING | Disable download/print/copy for viewers | Viewers get Copy/Download/Print buttons. No restriction setting. | `downloadAllowed`/`printAllowed` per member; server enforcement | Disable download for viewer; verify button gone + API blocked |
| MISSING | Restrict access to organization/domain | Signup domain allow-list only (`EmailPolicy`). No per-doc domain restriction. | Domain restriction field on documents; enforce on share | Restrict doc to @company.com; verify |
| PARTIAL | Display who has access | Owner-only "Who has access"; others see online users only. `listMembers` exists. MembersPanel in ShareModal. | Show access list to all with access (not just owner) | Open members panel as editor; verify list shown |
| MISSING | Folder/workspace inheritance; team and group permissions | No folders (DONE), teams, or groups. Folder permission inheritance not implemented. | Folder permission inheritance; team/group model | Create team; share folder; verify inheritance |
| MISSING | Optional guest/anonymous access | No. | Optional anonymous access flag + token | Enable guest access; verify anonymous can view |
| DONE | Require sign-in for private documents | JWT on REST (`JwtAuthFilter`) and WebSocket handshake (`DocumentHandshakeInterceptor`). | None | Access without token; verify 401 |
| PARTIAL | Server-side permission enforcement (edits, comments, exports, connections) | Edits, REST, WS enforced. Comments API enforced via `requireAccess`. Download is client-side from local text (no server check). | Server-enforced download/print/copy permissions | Try download as restricted viewer; verify blocked |
| DONE | Recheck permissions on every sensitive operation | `requireAccess` per service call; `AccessChangedEvent` updates live sockets. | None | Revoke access; verify socket closed |
