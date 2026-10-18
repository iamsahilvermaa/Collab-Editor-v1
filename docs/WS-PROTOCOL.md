# WebSocket protocol: the Yjs relay

One socket per open document: `ws://localhost:8080/ws/yjs/{documentId}?token=<JWT>`.
It carries the page itself (Yjs updates), who is here (Yjs awareness), and a few messages between the
editor and the server. The server never reads an update: it stores the bytes, numbers them, and passes
them on. Code: `YjsRelayCore` (all logic, no Spring), `YjsRelayHandler` (the socket layer).
Browser side: `frontend/src/rich/yjsProvider.js` and `frames.js`.

## Handshake
Plain HTTP status when the upgrade is refused: `400` bad document id, `401` token missing or invalid,
`404` document not found or no access. Origins are checked against `APP_WS_ALLOWED_ORIGINS`.

## Frames
Every message is one binary frame: one tag byte, then the payload.

| Tag | Name | Direction | Payload |
|---|---|---|---|
| 0 | UPDATE | client -> server | `[0][yjs update]`. Stored, sent to everyone else, the sender gets an ACK. Ignored from a viewer. |
| 0 | UPDATE | server -> client | `[0][seq: 8 bytes][yjs update]`. `seq` is the per-document number, 1, 2, 3 ... with no holes. |
| 1 | AWARENESS | both | `[1][y-protocols awareness bytes]`. Not stored, relayed to everyone else. Max 64 KB. |
| 2 | SYNCED | server -> client | `[2]`. Every stored update has been sent; what follows is live. |
| 3 | SNAPSHOT | client -> server | `[3][upTo: 8 bytes][full state]`. Replaces stored updates numbered `<= upTo` (compaction). Editors only. |
| 4 | ACK | server -> client | `[4][seq: 8 bytes]`. Your update was stored under `seq`. Acks come back in the order sent. |
| 6 | INFO | server -> client | `[6][JSON, UTF-8]`, see below. |
| 7 | COPY | client -> server | `[7][HTML, UTF-8]`. The page as HTML, stored in `documents.content` for search, versions, print and the document list. Editors only, max 2 MB. |

Frames over 4 MB close the socket with 1009.

### INFO messages
- `{"t":"hello","userId":"...","name":"...","role":"OWNER|EDITOR|VIEWER"}`: sent first, before the replay.
- `{"t":"role","role":"..."}`: my access changed while connected (viewer-only takes effect at once).
- `{"t":"title","title":"..."}`: the document was renamed.

A client ignores kinds it does not know, so new ones can be added.

## Joining
1. Server sends `hello`.
2. Server sends every stored update (`UPDATE` with seq), then `SYNCED`.
3. Client sends its own awareness state. If it has changes the server may not have (made offline, or
   restored from the device backup), it sends its whole state as one `UPDATE`.

`replayed == 0` at `SYNCED` means a document nobody has edited since the Yjs move: the first editor
builds the Yjs page from the HTML copy (see `yjsSeed.js`); a viewer builds the same page locally and
sends nothing.

## Close codes
| Code | Meaning | Client does |
|---|---|---|
| 4401 | token expired (checked on every frame and every 5 s) | reconnect with the new token, or sign in again |
| 4403 | access removed | leave the document, do not reconnect |
| 4404 | document deleted | leave the document, do not reconnect |
| 4429 | over the rate limit | reconnect after a back-off, resend |
| 1009 | frame too big | |
| 1011 | server error (e.g. the database refused) | reconnect; unconfirmed changes are resent |

An idle socket is closed after 5 minutes without traffic; awareness renewals (every ~15 s) keep a real
tab alive.

## Limits
`collab.ws.yjs.messages-per-second` (100) and `burst` (200) per connection. Over the limit: an awareness
frame is dropped (the socket closes after `max-violations` in a row); an UPDATE or SNAPSHOT closes the
socket with 4429, because dropping it would leave the sender believing it was stored. The client resends
its state after reconnecting, so nothing is lost.

## Reliability rules the client follows
- It counts ACKs; unconfirmed updates after a reconnect are sent again in full (merging is idempotent).
- It tracks `seq`; a gap that does not fill within a few seconds makes it reconnect and replay.
- While something is unconfirmed for 1.5 s it keeps the whole page state in IndexedDB
  (`localBackup.js`), removes it when the server confirms, and merges it back when the same person opens
  the document again.

## What the server does NOT check
Awareness is relayed as-is. A client can claim any name, role or `canEdit` in it. That only affects what
other people see: permissions are enforced by the server from the token and the document's sharing (a
viewer's UPDATE/COPY is dropped). The editors pick one "leader" to write the HTML copy from the awareness
claims; because the claim can be false, every other editor also writes it at least every 30 s, so a liar
can delay the copy but not stop it.
