# Live cursors (WebSocket message `cursor`)

Client -> server (sent at most ~12/s, only when the sender has no unconfirmed edit):
{"type":"cursor","data":{"anchor":3,"head":8,"revision":12}}

Server -> every OTHER client in the same document room:
{"type":"cursor","data":{"from":"<userId>","anchor":3,"head":8}}

Rules for the server
- Positions are UTF-16 indexes, same as ops. anchor = where the selection started, head = the caret.
- Validate: both are integers >= 0 (reject otherwise with BAD_MESSAGE). Do not touch the OT document.
- VIEWERs may send cursors. Rate limit applies as for any message.
- Do not echo the message back to the sender. Do not persist it.
- `revision` is sent by the client but the server ignores it and does not relay it.
