All endpoints require `Authorization: Bearer <JWT>`. If there is no access to the document, `404` (the document's existence is not even revealed).

| Method | Path | Who | What it does |
| GET    | `/`                       | any member (VIEWER too) | List of versions, newest first, **without content** |
| GET    | `/{versionId}`            | any member | One version with full text |
| POST   | `/{versionId}/restore`    | OWNER, EDITOR | Take the document to that version. `204 No Content` |

`kind`: `AUTO` (created automatically), `MANUAL` (user requested), `PRE_RESTORE` (text just before a restore, so the restore can be undone).

## When versions are created
- Every 5 minutes, if the open document's text differs from the previous version (`AUTO`).
- Before a restore (`PRE_RESTORE`).
- If the text is the same as the previous version, no new version is created.

## Cleanup (so the database does not grow large)
Only the most recent **30** `AUTO` and `PRE_RESTORE` versions per document are kept (`collab.persistence.max-auto-versions`).
`MANUAL` versions are never removed automatically. When a document is deleted, all its versions are also removed.

## How restore works
- The server first creates a "Before restore" (`PRE_RESTORE`) version, then replaces `documents.content` (the HTML copy) with the old version's text.
- When the editor presses restore, it writes the restored text into the Yjs page as **one change** (`RichEditor.restoreHtml`), so all connected users see it live, and can use Yjs per-user undo to bring it back.
- Before saving/restoring a version, the editor sends its HTML copy to the server (`copyNow`), so the version takes the text that the person is seeing.
- The server only changes `documents.content` (the HTML copy); changing the live page is the editor's job. So always run restore from the editor.
- If the restore API is called directly (without the editor), the Yjs page is not changed, and the next editor will overwrite the restore with its old page copy.
- Do not confuse changing `content` via `PATCH /api/documents/{id}` with live editing: `content` is now the Yjs page's HTML copy, and the copy the editor writes will overwrite the REST change next time. Always change text from the editor (Yjs).
