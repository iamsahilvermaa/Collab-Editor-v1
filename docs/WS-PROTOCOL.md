# WebSocket Protocol (Step 5: OT, Step 6: persistence, Step 7: security)

**URL:** `ws://localhost:8080/ws/documents/{documentId}?token=<JWT>`

Handshake fail hone par HTTP status: `400` (documentId galat), `401` (token missing/invalid),
`404` (document nahi mila ya access nahi).

Har message: `{"type": "...", "data": ...}`

## Edit kaise bhejna hai

Client apna edit **baseRevision** ke saath bhejta hai: "maine server ka revision N dekhne ke baad ye
likha". Server N ke baad ke edits ke against use transform karke apply karta hai.

```json
{"type":"op","data":{"baseRevision":3,"ops":[
  {"type":"insert","pos":5,"text":"hello"},
  {"type":"delete","pos":0,"len":2}
]}}
```

- `pos` 0-based, UTF-16 index (JavaScript string index ke barabar).
- Ek message mein 1..100 ops, insert text max 10,000 chars.
- Ops list ke andar order se apply hote hain (har op pichhle ke baad ke document par).

## Client -> Server
| type   | data                              | Kaun bhej sakta hai |
| ------ | --------------------------------- | ------------------- |
| `op`   | `{baseRevision: int, ops: [Op]}`  | OWNER, EDITOR       |
| `ping` | -                                 | sab                 |
| `typing` | `{typing: bool}`                | OWNER, EDITOR (VIEWER ka chupchap drop) |

## Server -> Client
| type            | data                                                                    |
| --------------- | ----------------------------------------------------------------------- |
| `joined`        | `{you, peers: [PeerInfo], text, revision, epoch}` (sirf apne ko). `epoch` har baar badalta hai jab server document ko DB se dobara load kare (restart, ya sab user chale gaye the) |
| `saved`         | `{revision}` (room ke sabko: is revision tak ka text DB mein likha ja chuka hai). Client ise yaad rakhta hai, taaki server crash ke baad jo edits DB tak nahi pahunche the wo wapas bhej sake |
| `ack`           | `{revision}` (sirf bhejne wale ko: tera edit revision N ban gaya)       |
| `op`            | `{from: userId, revision, ops: [Op]}` (baaki sabko, **transformed** ops) |
| `presence_join` | `PeerInfo` (baaki sabko)                                                |
| `presence_leave`| `PeerInfo` (baaki sabko)                                                |
| `presence_update`| `PeerInfo` (baaki sabko: kisi ka role badla, Step 7)                   |
| `access_changed`| `{access}` (sirf us user ko jiska role badla, Step 7)                   |
| `typing`        | `{from: userId, typing: bool}` (baaki sabko; client 3s mein refresh karta hai, receiver 5s baad khud bhool jata hai) |
| `title_changed` | `{title}` (room ke sabko, badalne wale ko bhi; REST rename ke baad) |
| `pong`          | -                                                                       |
| `error`         | `{code, message}`                                                       |

`PeerInfo = {userId, displayName, access}`

Error codes: `BAD_JSON`, `BAD_MESSAGE`, `BAD_OP`, `UNKNOWN_TYPE`, `FORBIDDEN`, `RATE_LIMITED`.

## Persistence (Step 6)

- Pehla user connect kare to document DB se load hota hai. `joined` mein `text` wahi hota hai, aur
  `revision` hamesha **0 se shuru** hota hai (revision sirf ek session-cycle ke liye hai, DB mein
  store nahi hota).
- Edits ke 2 second baad (lagataar typing mein max 10 second) text DB mein save hota hai. Aakhri
  user jaye to turant save.
- Server ek document ki sirf pichhli ~1000 edits yaad rakhta hai. Isse bahut purani `baseRevision`
  wala edit `BAD_OP` ("bahut purana") deta hai. Client ko dobara connect karna chahiye (normal
  chalte client ke liye ye kabhi nahi hota, wo har ack ke saath revision aage badhata hai).
- **Version restore** REST se hota hai (`docs/VERSIONS-API.md`). Connected sabko ek normal `op`
  message milta hai (`from` = restore karne wala). Restore karne wale ka apna browser bhi ise
  normal remote edit ki tarah apply kare, uske liye alag handling nahi chahiye.
- Naya error code: `INTERNAL` (document memory mein nahi mila, dobara connect karo).

## Security (Step 7)

**Live access badalna.** Owner REST se (`/api/documents/{id}/members`) kisi ka role badle ya hataye
to ye connected sessions par turant lagu hota hai (reconnect ki zaroorat nahi):

| Owner ne kya kiya      | Us user ke SAB sessions (sab tabs) ke saath kya hota hai                           |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Member hata diya       | Close code `4403`. Band hone se pehle room se hat jata hai, to koi edit use nahi pahunchta |
| EDITOR se VIEWER       | Connection chalu, par ab edit par `FORBIDDEN`. Use `access_changed`, baaki ko `presence_update` |
| VIEWER se EDITOR       | Connection chalu, ab edit chalega. Use `access_changed`, baaki ko `presence_update` |
| Document delete        | Sab sessions close code `4404`. Document memory se bina save kiye hat jata hai     |

Owner ka apna access share/unshare se kabhi nahi badalta.

**Token expiry.** JWT ki expiry handshake ke waqt yaad rakhi jati hai. Expire hote hi (max ~5 second
mein, ya agle message par jo pehle ho) session close code `4401` se band hota hai.

**Rate limit.** Har connection par token bucket: lagataar `30` messages/second, achanak `60` tak.
Zyada bheja to message chhod diya jata hai (document nahi badalta) aur streak mein **ek** `error`
`RATE_LIMITED` milta hai. Lagataar `100` messages reject hue to close code `4429`.
(`collab.ws.rate-limit.*` mein badal sakte ho.)

**Close codes (client ke liye):**

| Code   | Matlab                    | Client ko kya karna hai                                  |
| ------ | ------------------------- | -------------------------------------------------------- |
| `4401` | Token expire              | Naya token lo (login) aur dobara connect karo            |
| `4403` | Access hata diya gaya     | Dobara connect mat karo. User ko batao                   |
| `4404` | Document delete hua       | Dobara connect mat karo. Document list par bhejo         |
| `4429` | Bahut zyada messages      | Kuch der ruko (backoff), phir connect karo               |

Frontend (Step 8) cursor jaise bar-bar hone wale messages ko throttle kare (jaise 10/second), warna
rate limit lag sakta hai.

## Client ko kya karna hai (Step 8 mein frontend yahi karega)

Client ek waqt mein sirf **ek** op-batch "inflight" rakhta hai (jisne ack nahi paya), baaki local
edits `buffer` mein.

1. Local edit: document par turant apply. Agar inflight khali hai to `baseRevision = lastRevision`
   ke saath bhej do aur inflight bana do, warna buffer mein daalo.
2. Server ka `op` aaya: use pehle `inflight` ke against transform karo, phir `buffer` ke against
   (server ka op tie mein **jeetta** hai, `aWins = true`), phir document par apply, `lastRevision`
   = message ka revision.
3. `ack` aaya: `lastRevision = revision`, inflight khali. Buffer mein kuch hai to wo bhej do.

Ye exact algorithm `backend/src/test/java/com/collab/ot/OtSimulation.java` mein hai, jo random
clients + random network delay ke saath hazaaron baar chalkar sabka document match hone ki jaanch
karta hai. Frontend mein isi ko JavaScript mein port karna hai.
