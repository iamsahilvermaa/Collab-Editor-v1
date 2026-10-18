# Yjs: deploying, watching, rolling back

Yjs is the only live-editing channel. The old OT channel (`/ws/documents/*`), its Redis lease code and
the plain-text editor were removed in phase 7. Everything the editor needs (the page, who is here,
roles, renames, the HTML copy for search/versions/print) goes over `/ws/yjs/{documentId}`
(see `docs/WS-PROTOCOL.md`).

## Before the first deploy
1. `mvn spotless:apply`, then `mvn -q compile` and `mvn verify` pass. (The Spring parts of phases 5 and 7
   were written without being compiled; `DocumentCopyServiceTest` and `DocumentVersionServiceTest` have
   never run.)
2. `cd frontend && npm ci && npm test && npm run build` pass. `npm test` includes `yjs.test.mjs` against
   the real Yjs packages; CI runs the same.
3. Flyway runs V7 and V8 on a copy of the production database.
4. Try it with two browsers on one document, and with two servers (`CLUSTER_ENABLED=true`) with one
   browser on each:
   - type in both at the same moment (nothing may be lost);
   - rename the document, change one person's role, remove one person (they are sent back to the list);
   - restore a version, then save a named version;
   - open an old document that was written before the Yjs move (it fills in from its stored text), once
     as an editor and once as a viewer;
   - stop the network in one browser, type, close the tab, open the document again: the text comes back
     ("Recovered changes from your last session").
5. Search for a word you just typed (the HTML copy reaches `documents.content` within a few seconds).

## Deploy
Deploy the new build and ask people to reload. A tab opened before the deploy still runs the old
JavaScript, which opens a socket that no longer exists and cannot edit.

## Watch for a week
The server logs one line a minute:

    [yjs] yjs sockets=12 documents=4 joined=240 updatesStored=18311 storeErrors=0 closedByCode={4401=3, 4403=1}

| What you see | Meaning | Do |
|---|---|---|
| `storeErrors` above 0 and growing | Postgres refused updates | Check the database; clients resend after reconnecting, so nothing is lost while it is fixed |
| many `1011` | same | same |
| many `4429` | someone is over the rate limit | A normal typist never gets near 100 frames/s. Look for a looping client |
| many `4401` | tokens expire while people edit | Usual, the app reconnects with a new token |
| `4403` / `4404` | access removed / document deleted | Expected after sharing changes |

Also watch the size of `document_yjs_updates`: editors compact it after 300 updates, so a document with
tens of thousands of rows means compaction is not happening. And check that `documents.content` and
`updated_at` move while people type: if they do not, the HTML copy is not being written (search and
versions go stale).

## Rolling back
The OT code is gone from this build, so a rollback means deploying the previous (phase 6) image.
- Phase 6 runs Yjs by default and reads the same tables, so nothing needs to be cleared. The HTML copy in
  `documents.content` keeps being written by this build, so the old image finds current text.
- Only if you want the phase-6 image in its old OT mode (`VITE_YJS=0`): clear the Yjs state first, or the
  Yjs rows will bring back text from before the rollback. Nothing is lost, every document is rebuilt from
  its HTML copy the next time an editor opens it:

      DELETE FROM document_yjs_updates;
      DELETE FROM document_yjs_head;

## What changed for people (compared with the OT editor)
- The "Revision N" and "Last edit by" items in the footer are gone (Yjs has no single revision number).
- The old "unsaved work kept on this device" draft is replaced by a better one: while the server has not
  confirmed your changes for 1.5 s they are stored on the device (IndexedDB) and come back, merged, the
  next time you open the document. An explicit sign-out asks first, then removes them.
- Undo and redo are per person and come from Yjs; they are not cleared when the connection drops.
- If the browser cannot store them (no IndexedDB, private mode), closing the tab with unconfirmed changes
  shows the browser's "leave site?" question instead.

## Known limits
- Awareness (names, who is typing, who writes the HTML copy) is not verified by the server; see the last
  section of `docs/WS-PROTOCOL.md`. It cannot give anyone write access.
- The HTML copy is written by one editor about 2 s after typing stops (30 s at the slowest, if that
  editor's claim to lead is false or it crashed). Saving a named version or restoring one first sends a
  fresh copy from the editor you are using.
- A viewer who opens a never-edited old document builds the page locally; it is not stored until an
  editor opens it (or the viewer is made an editor, which sends it).
