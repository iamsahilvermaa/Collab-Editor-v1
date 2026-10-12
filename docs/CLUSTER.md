# Step 9: running more than one server

## The problem
OT needs ONE place that decides the order of edits (the revision numbers). If Raj is on server 1
and Priya is on server 2 and each server numbers edits on its own, their documents diverge.

## The design: one owner per document
- Redis key `collab:owner:<docId>` = id of the server that owns the document (a lease with a
  15 s expiry, renewed every 5 s).
- First user on a document claims the lease. That server loads the document, runs OT, saves to
  Postgres. Nothing about Steps 5-8 changes for it.
- A user connecting to a different server becomes a **follower**: their WebSocket stays on that
  server, but every message goes over Redis pub/sub to the owner, and the owner's replies come
  back the same way. On the owner they are a `RemoteWebSocketSession`, so join, OT, presence,
  roles and rate limits run through the existing handler unchanged.
- Fan-out cost is one Redis message per *server*, not per user.
- No sticky sessions needed at the load balancer.

```
Raj ──ws──> Server 1 (owner, OT, DB) <── Redis pub/sub ──> Server 2 <──ws── Priya
```

## What happens when things fail
| Event | Result |
| --- | --- |
| Owner server crashes | Lease expires (<= 15 s). Followers close their users with code 1012, browsers reconnect, a new owner loads the last saved text from Postgres. Edits from the last save window (2 s, max 10 s) are lost. |
| Owner loses its lease (long pause, Redis trouble) | It drops its in-memory copy WITHOUT saving (so it cannot overwrite the new owner) and closes everyone with 1012. |
| Follower server crashes | Owner notices the missing heartbeat within ~15 s and removes its users (presence_leave). |
| A Redis message is lost (pub/sub is at-most-once) | Every server-to-server stream has a sequence number. A gap closes the affected sessions with 1012 so they rejoin, instead of silently diverging. |
| Redis is down | New connections are refused (1013). Existing users on the owner keep working locally until the lease can't be renewed. |
| REST share/unshare/delete/restore on any server | Broadcast (or forwarded) to the owner, which applies it to live connections. |

Close codes: `1012` = reconnect (owner changed / sync lost), `1013` = try again shortly.
The browser's existing auto-reconnect handles both.

## Turn it on
Off by default. Needs Redis (`docker compose up -d` already starts one).

```bash
# terminal 1
CLUSTER_ENABLED=true NODE_ID=a SERVER_PORT=8080 mvn -pl backend spring-boot:run
# terminal 2
CLUSTER_ENABLED=true NODE_ID=b SERVER_PORT=8081 mvn -pl backend spring-boot:run
```
Open `http://localhost:8080/app/index.html` as Raj and `http://localhost:8081/app/index.html` as
Priya (same document). `NODE_ID` must differ per server (leave empty for a random one).

Full stack with nginx: `docker compose -f docker-compose.prod.yml up --build`.

## Known limits
- Owner is a single point per document (fine: one document is one OT stream). Documents spread
  across servers; a single document does not scale past one server's CPU.
- Mouse/cursor messages also go through the owner. Simple and correct, not the cheapest.
- Server shutdown saves and releases leases; a hard kill relies on the 15 s expiry.
