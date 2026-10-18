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
- Server pehle "Before restore" (`PRE_RESTORE`) version banata hai, phir documents.content (HTML copy) ko purane version se badalta hai.
- Jo editor restore dabata hai, wo restored text ko Yjs page mein **ek change** ki tarah likhta hai (`RichEditor.restoreHtml`),
  isliye sab connected users ko wo live milta hai, aur Yjs ka per-user undo use wapas la sakta hai.
- Version save/restore se pehle editor apni HTML copy server ko bhejta hai (`copyNow`), taaki version wahi text le jo us person ko dikh raha hai.
- Server sirf documents.content (HTML copy) badalta hai; live page ko badalna editor ka kaam hai. Isliye restore hamesha editor se chalao.

## Config (`application.yml`, `collab.persistence.*`)
`auto-snapshot-interval` (5m), `max-auto-versions` (30).

## Abhi ki limitations
- Agar restore API ko seedha (editor ke bina) bulaya jaye, to Yjs page nahi badalta, aur agla editor apni purani page ki copy se restore ko overwrite kar dega.
- `PATCH /api/documents/{id}` se `content` badalna live editing ke saath mat milao: content ab Yjs page ki HTML copy hai,
  aur jo editor copy likhta hai wo agli baar REST wale change ko overwrite kar dega. Text hamesha editor (Yjs) se badlo.
