# Version history API (Step 6)

Sab endpoints ke liye `Authorization: Bearer <JWT>` chahiye. Document par access nahi to `404`
(document ke hone ka pata hi nahi chalta).

Base: `/api/documents/{documentId}/versions`

| Method | Path | Kaun | Kya karta hai |
| ------ | ---- | ---- | ------------- |
| GET    | `/`                       | koi bhi member (VIEWER bhi) | Versions ki list, naya pehle, **content ke bina** |
| GET    | `/{versionId}`            | koi bhi member | Ek version poore text ke saath |
| POST   | `/`                       | OWNER, EDITOR | Abhi ke text ka naam wala (MANUAL) version. Body optional: `{"label":"Client ko bheja"}` |
| POST   | `/{versionId}/restore`    | OWNER, EDITOR | Document ko us version par le jao. `204 No Content` |

`kind`: `AUTO` (khud bana), `MANUAL` (user ne banaya), `PRE_RESTORE` (restore se theek pehle ka text, taaki
restore undo ho sake).

## Versions kab ban-te hain
- Har 5 minute mein, agar khule document ka text pichhle version se alag ho (`AUTO`).
- Aakhri user document se jaye to (`AUTO`).
- Restore se pehle (`PRE_RESTORE`).
- User maange to (`MANUAL`).
- Pichhle version jaisa hi text ho to naya version nahi banta.

## Safai (database bada na ho)
`AUTO` aur `PRE_RESTORE` ke sirf pichhle **30** versions rakhe jaate hain (`collab.persistence.max-auto-versions`).
`MANUAL` versions kabhi apne aap nahi hat'te. Document delete karne par uske saare versions bhi hat jaate hain.

## Restore kaise kaam karta hai
- Document khula hai (koi connected hai): restore ek normal OT edit ban jata hai (sirf badla hua hissa),
  aur sab connected users ko live `op` message milta hai. Unke cursor aur chalte hue edits nahi tootte.
- Document khula nahi hai: seedha DB mein text badalta hai.

## Config (`application.yml`, `collab.persistence.*`)
`save-debounce` (2s), `save-max-wait` (10s), `auto-snapshot-interval` (5m), `max-auto-versions` (30),
`max-ot-history` (1000).

## Abhi ki limitations
- `PATCH /api/documents/{id}` se `content` badalna live editing ke saath mat milao: koi connected ho to
  uska text agle save mein REST wale change ko overwrite kar dega. Editor ko hamesha WebSocket se edit karna hai.
- `GET /api/documents/{id}` ka `content` live editing ke dauran DB wala hota hai, yaani ~2-10 second purana
  ho sakta hai. Live text ke liye WebSocket `joined` use karo.
