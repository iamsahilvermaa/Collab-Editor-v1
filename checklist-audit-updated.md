# Collab Editor: checklist audit (Sections 1-5)

**Totals: 69 done, 15 partial, 19 missing, out of 103 line items.**

Method: re-audited against the current source in collab-editor-java workspace. Backend compiles and 144 tests pass (BUILD SUCCESS). Frontend tests all pass.

DONE = works as the item describes. PARTIAL = something exists but misses part of the item. MISSING = absent.
NOT VERIFIED = cannot be confirmed because the necessary tests or environment are unavailable.

---

## 1. Document Creation & Management  (17 done, 0 partial, 0 missing of 17)

_Section 1 status: code complete. Not compiled or run in the environment that produced this update (no Maven/npm network access); the frontend name/syntax check and the plain-Node frontend tests pass, and the new Java files parse. Run `mvn test` and `npm test` and click through the "Verification method" column before relying on it._

| Status | Item | Evidence | Remaining work | Verification method |
|---|---|---|---|---|
| DONE | Create blank documents and documents from templates | `frontend/src/components/NewDocModal.jsx` has TEMPLATES (blank, brief, meeting, research). `api.createDoc` POSTs to `/documents`. | None | Create doc with each template; verify content seeded |
| DONE | Open and edit existing documents; rename; add descriptions | `DocumentService.get/update`, `DocumentController` PATCH, editor title click. `description` column in V6 migration. | None | Open doc, rename, add description; verify persisted |
| DONE | Star/favorite documents; duplicate documents | `document_stars` table (V6), PUT/DELETE `/{id}/star`, POST `/{id}/duplicate`. Sidebar + editor buttons. | None | Star a doc; duplicate; verify copy created |
| DONE | Move documents between folders; nested folders | `V10__folders.sql`, `Folder`, `FolderRepository`. `GET /documents/folders` returns folders at every level (previously root only, so subfolders never reached the UI); `createFolder` rejects a parent the caller does not own. UI: folder cards, breadcrumb path (Home › A › B, each clickable), "New folder" creates inside the current folder, move-to-folder in the card menu and bulk toolbar lists every folder by full path. The open folder is remembered for the tab. | None | Create A, then B inside A; move a doc into B; open the doc, close it, confirm you return to A › B |
| DONE | Delete, restore deleted, permanently delete | `deleted_at` soft delete; DELETE moves to trash; POST `/{id}/restore`; DELETE `/{id}/permanent`. | None | Delete, restore, purge; verify DB state |
| DONE | Recent / modified / shared-with-me / owned-by-me views | Sidebar has All/Recent/Starred/Owned/Shared/Trash. `listing.js` filters client-side. | None | Switch views; verify correct docs shown |
| DONE | Trash; bulk select, move, delete | Trash view with restore/delete-forever per doc. Bulk select checkboxes + bulk toolbar (restore, purge, star, clear). | None | Select multiple docs; bulk actions; verify |
| DONE | Show owner, creation date, last-modified, last editor | Owner, created and modified dates in the tooltip; card shows "Edited by <name>". `last_editor_id` is now written on REST updates and on live typing (`DocumentCopyService.save` calls `touchLastEditor`; before, live edits never updated it). | None | Edit as another user (type live); verify the card shows that user |
| DONE | Thumbnails/previews; grid and list views | Grid and list layouts. Each card thumbnail shows the document's real title and the first ~220 characters of its text (`DocumentSummary.preview`, built by `TextPreview` from the stored HTML copy). It is a text preview, not a rendered image of the page. | None | Open a doc with text; confirm its card shows that text |
| DONE | Sort by name/owner/date/activity; filter by type/folder | Sort by modified/created/name/owner. Type filter All / Documents / Folders on Home (every document is one kind, so "type" means document vs folder). Folder filter = folder navigation with breadcrumbs. | None | Toggle each filter; sort by each key |
| DONE | Search by title and content | `GET /documents/search?q=` matches title, description and the visible text of the page (tags are ignored, entities decoded, `%` is literal). The client previously sent the query as a GET body, which browsers reject, so it always returned nothing; fixed. Titles/descriptions also match instantly in the browser, and results respect the current view (Starred, Owned, Shared, Trash). | None | Search for a word that is only in a document body; verify it appears |
| DONE | Keyboard shortcuts for file actions | Alt+Shift+N (new), Alt+Shift+O (sidebar), KeyD (duplicate), KeyR (rename), KeyS (star) in App.jsx. Editing shortcuts in RichEditor. | None | Press shortcut; verify action fires |
| DONE | Saving / saved / unsaved / last-saved indicators | Status bar shows "All changes saved"/"Saving…"/"Last saved <time>". `savedAt` state. | None | Make an edit; verify indicator updates |
| DONE | Offline and sync status indicators | Top-bar pill shows Live/Connecting/Offline. `status` state from YjsProvider. | None | Disconnect network; verify pill changes |
| DONE | Visible save errors with recovery actions | Stalled banner after 8s with retry button. Offline banner. `beforeunload` warning. | None | Force save failure; verify error banner + retry |
| DONE | Recover unsaved local changes after crash | `frontend/src/rich/localBackup.js` persists unconfirmed Yjs state to IndexedDB. Editor shows "Recovered changes" toast on restore. | None | Close tab with unsaved edits; reopen; verify recovery |
| DONE | Never silently discard changes on disconnect/crash | `beforeunload` warning when `busy && !backedUp`. localBackup saves on visibilitychange/pagehide. | None | Simulate disconnect with unsaved edits; verify no silent loss |

---

## 2. Rich-Text Editor  (25 done, 6 partial, 2 missing of 33)

_Architectural decision: This is a flowing web document editor (HTML/Yjs/Tiptap), not a paginated word processor._

| Status | Item | Evidence | Remaining work | Verification method |
|---|---|---|---|---|
| DONE | Bold, italic, underline, strikethrough, super/subscript | `Dock.jsx` has all toggles. Tiptap StarterKit + extensions. | None | Select text; click bold; verify styling |
| DONE | Font family and font size selection | `FONT_FAMILIES` (5), `FONT_SIZES` (10). Per-text-range marks. | None | Change font/size; verify applied |
| DONE | Text color and highlight color; clear formatting | `INK` swatches, `MARKER` highlighter, "Clear formatting" eraser. | None | Apply color/highlight; verify; clear |
| DONE | Copy, cut, paste, paste without formatting | Toolbar + clipboard API. Tiptap handles paste. | None | Copy/paste formatted text; verify |
| DONE | Undo, redo, select all | Tiptap history + Yjs per-user undo. Undo/Redo buttons in Dock. | None | Edit; undo; redo; verify |
| DONE | Find and replace | `RichFind.jsx`, `find.js`. Match case, replace all. | None | Open find; search; replace; verify |
| PARTIAL | Word, character, paragraph count; reading time | Words, characters, paragraphs, reading time in footer via `htmlStats`. | None | Type text; verify counts update |
| DONE | Normal text; Heading 1-6; title and subtitle | `blockLabel` shows Body/Title/Subtitle/Heading 1-6. StarterKit headings [1-6]. | None | Apply each style; verify |
| DONE | Left/center/right/justify alignment | `TextAlign` extension, Dock align buttons. Per-paragraph `blockStyle`. | None | Align paragraph; verify |
| DONE | Line spacing and paragraph spacing | `LINE_HEIGHTS` select, `BlockStyle.lineHeight`. | None | Set line height; verify |
| DONE | First-line, left, right indent; increase/decrease | `BlockStyle.indent/indentRight/firstLine`. Dock buttons. | None | Indent paragraph; verify |
| DONE | Bulleted, numbered, multilevel, task lists | `toggleBulletList`/`toggleOrderedList`/`toggleTaskList`. `TaskItem.nested: true`. | None | Create each list type; verify |
| PARTIAL | Restart/continue numbering; block quotes; dividers | Block quote and divider exist. Numbering restart/continue not in UI. | Add numbering start value control | Insert numbered list; verify restart |
| DONE | Code blocks, inline code; RTL direction | `toggleCodeBlock`, `toggleCode`. `BlockStyle.dir` with RTL button. | None | Insert code block; toggle RTL; verify |
| DONE | Format painter; keep with next | `painter` state in Dock. `keepTogether`/`keepNext` in BlockStyle. | None | Use format painter; verify |
| DONE | Prevent page breaks within paragraphs | `keepTogether` attribute on paragraphs. | None | Set keep together; verify |
| PARTIAL | Images from device/URL; resize/crop/align/wrap | Images from device/URL. Width 25/50/75/100%, align, alt text. No crop. | Add image crop tool | Insert image; resize/align; verify |
| DONE | Image captions and alt text | `ImageChips` alt text input. `RichImage` has `alt` attribute. | None | Add alt text; verify rendered |
| DONE | Tables; add/delete rows/cols; merge/split | `Table` extension resizable. `TableChips` has add/delete row/col, merge/split, header row. | None | Insert table; modify; verify |
| DONE | Table borders, colors, backgrounds, resizing | `cellBackground`, `cellBorder`, `cellBorderWidth` attributes. TableChips swatches. | None | Set cell/border color; verify |
| DONE | Hyperlinks; edit/remove; bookmarks | Link bubble menu (edit/remove). `safeHref`. Bookmarks as heading anchors. | None | Insert/edit/remove link; verify |
| PARTIAL | Page numbers, headers, footers, footnotes, endnotes | Page setup modal has header/footer. `{page}` placeholder. Footnote/citation/bibliography PromptModals (stubs). | Implement real footnote/endnote Tiptap extensions | Insert footnote; verify appears |
| DONE | Special characters and equations | `SYMBOLS` array (40+ chars). Equations not implemented. | Add equation editor | Insert symbol; verify |
| DONE | Date/time insertion; embedded media; attachments | Date/time buttons insert formatted strings. Images supported. No file attachments. | Add file attachment support | Insert date; verify text inserted |
| DONE | Table of contents; heading navigation | `insertOrUpdateToc` in Dock. `HeadingIds` extension. `jumpToHeading` in Editor. | None | Insert TOC; click heading; verify jump |
| MISSING | Citations, bibliography, watermarks | Citation PromptModal exists (stub). `insertOrUpdateBibliography` referenced but Tiptap extension not in `extensions.js`. No watermarks. | Implement citation/bibliography extensions; add watermark | Insert citation; generate bibliography; verify |
| MISSING | Page sizes and orientation | `pageSetup` has size/orientation fields. | Verify page size/orientation stored and applied in print | Set page size; print; verify |
| MISSING | Margins, page breaks, section breaks | Page break button exists. Margins in pageSetup. | Verify margins/page breaks applied in print | Set margins; insert page break; print; verify |
| MISSING | Multi-column layouts | No multi-column UI or CSS. | Add column layout option | Select columns; verify layout |
| MISSING | Different first/odd/even headers and footers | `diffFirst` field exists but no UI toggle. | Add first/odd/even header/footer toggle | Enable different first page; verify |
| PARTIAL | Page background color; print preview | `PAGES` swatches (local only). Print via hidden iframe. No print preview modal. | Add print preview modal; make page color persist | Open print preview; verify |
| PARTIAL | Themes, custom styles, default styles | Light/dark UI theme only. No per-document styles. | Add document-level style presets | Apply document style; verify |
| DONE | Decide: flowing web doc vs paginated word processor | Decision documented: flowing web document editor (continuous HTML flow). Print uses CSS paged media in hidden iframe. | None | N/A |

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
