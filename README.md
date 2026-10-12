# Collab Editor

A real-time collaborative text editor built from scratch in Java: many people edit one document
at the same time and everyone ends up with the same text. The hard part is two people typing at
the same spot at once. This project solves it with **Operational Transformation (OT)** written
by hand, verified by randomized simulation, and scaled across servers with Redis.

**Stack:** Java 25, Spring Boot 3.5, WebSocket, PostgreSQL, Redis, React + Vite.

<!-- Add the demo GIF here: two windows editing live -->
![demo](docs/demo.gif)

## Features
- Sign in, create/share/delete documents with roles (OWNER, EDITOR, VIEWER)
- Live editing with OT: concurrent inserts and deletes converge
- Presence, live text carets and mouse pointers of other people
- Autosave (debounced) and version history: list, save, preview, restore
- Security: token expiry closes sockets, role changes apply live, per-connection rate limit
- Scales to multiple servers (document owner + Redis pub/sub), no sticky sessions

## Architecture
```mermaid
flowchart LR
  B1[Browser: Raj] -- WebSocket --> S1[Server 1<br/>owner of doc]
  B2[Browser: Priya] -- WebSocket --> S2[Server 2<br/>follower]
  S1 <-- pub/sub --> R[(Redis<br/>lease + messages)]
  S2 <-- pub/sub --> R
  S1 --> P[(PostgreSQL)]
```
- `ot/` pure OT code (`Ot`, `OtDocument`): transform, apply, revision history
- `ws/` WebSocket handler, rooms, presence, rate limit, cluster routing
- `live/` documents in memory: load, debounced save, versions
- `document/`, `auth/` REST API, JWT, sharing
- `frontend/` React editor with a JS port of the client OT (in-flight + buffer)

## How OT works here
The server gives every edit a revision number. A client sends `baseRevision`: "I wrote this after
seeing revision N". The server transforms the edit against everything after N, applies it, then
sends an ack to the writer and the transformed op to everyone else. Rules (same position insert:
earlier arrival goes left; overlapping deletes shrink; an insert inside a delete splits it) are in
`docs/WS-PROTOCOL.md`.

**Why OT and not CRDT?** One server already orders edits, so OT is smaller on the wire and keeps
plain text with no per-character IDs. The cost is that the server must be the single authority per
document, which is exactly what the cluster design provides. A CRDT (Yjs, Automerge) removes that
need and suits offline-first editing, but stores more metadata per character.

**How it is verified:** a randomized simulation (2-5 clients, random edits, random network delay,
5000 runs) checks every client matches the server. A deliberately broken transform is caught, so
the test is trustworthy.

## Scaling (Step 9)
Each document has one owner server (a Redis lease). Users on other servers are routed to it over
Redis pub/sub. Failure behaviour is in [`docs/CLUSTER.md`](docs/CLUSTER.md).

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
500 connections on one document; every 10th connection types about once every 2 s, the rest
watch (like a real document). Run it on a different machine than the server for honest numbers.

| Setup | Connections | Edits/s | Ack p95 | Ack p99 | Errors |
| --- | --- | --- | --- | --- | --- |
| 1 server | 500 | _fill in_ | _fill in_ | _fill in_ | _fill in_ |
| 2 servers (cluster) | 500 | _fill in_ | _fill in_ | _fill in_ | _fill in_ |

Machine: _CPU / RAM / where k6 ran_

## Tradeoffs and limits
- One document is one OT stream on one server: documents scale out, a single huge document does not.
- If an owner crashes, edits from the last save window (2 s, up to 10 s) are lost.
- Shared text is a flowing web document (Markdown/HTML marks, images as `<img>` tags). Not a paginated Word layout.

## Project steps
1 setup · 2 auth · 3 documents · 4 WebSocket rooms · 5 OT · 6 persistence + versions · 7 security ·
8 React frontend · 9 Redis scaling · 10 load test, deploy, docs
