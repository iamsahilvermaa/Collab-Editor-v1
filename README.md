# Collab Editor

A real-time collaborative editor: many people edit one document at the same time and everyone ends up
with the same page, with formatting (bold, tables, images) intact. The hard part is two people typing
at the same spot at once. This project solves it with **Yjs (a CRDT)** behind a small Java relay,
verified by randomized tests, and scaled across servers with Postgres and Redis.

**Stack:** Java 25, Spring Boot 3.5, WebSocket, PostgreSQL, Redis, React + Vite + Tiptap + Yjs.

<!-- Add the demo GIF here: two windows editing live -->
![demo](docs/demo.gif)

## Features
- Sign in, create/share/delete documents with roles (OWNER, EDITOR, VIEWER)
- Live editing of a rich page: concurrent typing converges, per-person undo, remote cursors with names
- Presence and "who is typing"; role changes, renames and access removal apply live
- Offline typing merges when the connection returns; unsent changes survive a closed tab (kept on the device)
- Version history: list, save, preview, compare, restore
- Security: token expiry closes sockets, per-connection rate limit
- Scales to multiple servers (Postgres orders updates, Redis passes them on), no sticky sessions

## Architecture
```mermaid
flowchart LR
  B1[Browser: Raj] -- WebSocket --> S1[Server 1]
  B2[Browser: Priya] -- WebSocket --> S2[Server 2]
  S1 <-- pub/sub --> R[(Redis<br/>passes updates on)]
  S2 <-- pub/sub --> R
  S1 --> P[(PostgreSQL<br/>orders and stores updates)]
  S2 --> P
```
- `ws/` the Yjs relay (`YjsRelayCore`: join and replay, update, awareness, snapshot, copy, access changes, rate limit), its Postgres store and Redis bus
- `document/`, `auth/` REST API, JWT, sharing, versions, the HTML copy of each page
- `frontend/` React + Tiptap editor; `rich/yjsProvider.js` is the socket client

## How it works
The page lives in a shared Yjs document. Every keystroke becomes a small update that is applied locally
at once, stored by the server (numbered 1, 2, 3 ... per document) and passed to everyone else. Yjs
updates can be applied in any order and any number of times and always give the same page, so the
server does not transform or order anything itself: it stores and relays bytes. One editor also sends
the page as HTML (a `COPY` frame) a couple of seconds after typing stops; search, versions, print and
the document list read that copy. Protocol: [`docs/WS-PROTOCOL.md`](docs/WS-PROTOCOL.md).

**How it is verified:** a randomized test (several clients, random edits, random delays) checks that all
clients converge; frame, reconnect, backup and recovery logic have their own tests (`npm test`,
`YjsRelayCoreTest`). The Spring, Redis and Postgres parts are covered by `mvn verify`.

## Scaling
No document owner and no lease: Postgres gives out the order, Redis only passes news between servers.
Failure behaviour is in [`docs/CLUSTER.md`](docs/CLUSTER.md). Deploying, watching and rolling back:
[`docs/YJS-ROLLOUT.md`](docs/YJS-ROLLOUT.md).

## Run it
```bash
docker compose up -d                     # Postgres + Redis (dev)
mvn -pl backend spring-boot:run          # http://localhost:8080/app/index.html
cd frontend && npm install && npm run build   # rebuild UI into the Spring static folder
mvn verify                               # tests + format check
```
Two servers (cluster demo) and the full Docker stack: see `docs/CLUSTER.md`.

## Load test
```bash
k6 run -e BASE=localhost:8080 -e EMAIL=raj@test.com -e PASSWORD=raj12345 loadtest/k6-collab.js
```
500 connections on one document over the Yjs socket; every 10th connection types about once a second
and sends the page copy every 5 s, the rest watch (like a real document). It sends random bytes instead of
real updates, so use a throwaway document (the script creates one) and never open it in a browser. Run it
on a different machine than the server for honest numbers.

| Setup | Connections | Updates/s | Ack p95 | Ack p99 | Sync p95 | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| 1 server | 500 | _fill in_ | _fill in_ | _fill in_ | _fill in_ | _fill in_ |
| 2 servers (cluster) | 500 | _fill in_ | _fill in_ | _fill in_ | _fill in_ | _fill in_ |

Machine: _CPU / RAM / where k6 ran_

## Tradeoffs and limits
- A Yjs document keeps metadata for every edit, so a heavily edited page grows; editors compact the stored updates after 300 changes. Opening a very large document replays it in one query.
- The server does not read updates, so it cannot validate them, and awareness (names, roles, who writes the HTML copy) is not verified; permissions come from the token and sharing only.
- The HTML copy that search and versions read is written by an editor about 2 s after typing stops, not by the server.
- Shared text is a flowing web document (Markdown/HTML marks, images as `<img>` tags). Not a paginated Word layout; pages appear when printing or saving as PDF (see [`docs/LAYOUT-MODEL.md`](docs/LAYOUT-MODEL.md)).

## Project steps
1 setup · 2 auth · 3 documents · 4 WebSocket rooms · 5 OT · 6 persistence + versions · 7 security ·
8 React frontend · 9 Redis scaling · 10 load test, deploy, docs
