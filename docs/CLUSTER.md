# Running more than one server

Yjs updates can be applied in any order and any number of times, so no server has to be "the one" that
orders them. There is no document owner and no lease. Users of one document can be on different servers,
and a load balancer needs no sticky sessions.

```
Raj ──ws──> Server 1 ──┐                            ┌── Server 2 <──ws── Priya
                       ├── Postgres (the order) ────┤
                       └── Redis pub/sub (the news) ┘
```

## How it works

- Postgres gives out the order. Each document has a counter (`document_yjs_head`); storing an update
  bumps it inside the same transaction as the insert, so two servers storing for one document take
  turns and the numbers are 1, 2, 3 ... with no holes.
- After the commit, the server publishes the update on the Redis channel `collab:yjs:<documentId>`
  and sends it to its own sockets. Every other server that has a socket on that document passes it
  on. A server subscribes to a document only while it has a socket on it.
- Redis pub/sub can lose a message. A client that sees number 7 after 5 waits a few seconds for 6;
  if it never comes, the client reconnects and the server replays everything from Postgres. A
  client also resends its whole state after a reconnect if the server had not confirmed its last
  updates, so a server crash between "received" and "stored" loses nothing.
- Share changes, unshare and delete arrive over REST on one server; that server applies them to its
  own sockets and publishes a control frame so the others do the same (close 4403 / 4404, or
  viewer-only).
- Token expiry is swept on every server (`SessionExpiryWatcher`). Per-connection rate limit:
  `collab.ws.yjs.*` in application.yml.



## What happens when things fail
| Event | Result |
| --- | --- |
| A server crashes | Its users reconnect (to any server) and get everything replayed from Postgres. A client resends its whole state if the server had not confirmed its last updates, so nothing is lost. |
| A Redis message is lost (pub/sub is at-most-once) | The client sees a gap in the update numbers, waits a few seconds, reconnects and gets the replay. |
| Redis is down | A failed publish is only logged: the update is already in Postgres and goes to sockets on the same server. Users on other servers do not see it live; their client notices the gap in the update numbers on the next update it receives, reconnects, and gets the replay. |
| Postgres refuses an update | The socket closes with 1011; the client reconnects and resends. |
| REST share / unshare / delete / rename on any server | That server applies it to its own sockets and publishes a control frame so the others do the same. |

## Turn it on
Off by default (`CLUSTER_ENABLED=false`: the same code runs with a bus that does nothing). Needs Redis
(`docker compose up -d` already starts one).

```bash
# terminal 1
CLUSTER_ENABLED=true SERVER_PORT=8080 mvn -pl backend spring-boot:run
# terminal 2
CLUSTER_ENABLED=true SERVER_PORT=8081 mvn -pl backend spring-boot:run
```
Open `http://localhost:8080/app/index.html` as Raj and `http://localhost:8081/app/index.html` as Priya
(same document). Full stack with nginx: `docker compose -f docker-compose.prod.yml up --build`.

## Known limits
- No limit on bytes per second (only frames per second and frame size).
- The replay of a very large document is one SELECT held under a per-document lock on the server;
  editors compact the stored updates after 300 changes to keep that short.
