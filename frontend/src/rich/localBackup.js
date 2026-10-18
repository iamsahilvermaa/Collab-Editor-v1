// Unsent changes survive a crash or a closed tab: while the server has not confirmed my changes, the
// whole Yjs state of the page is kept in IndexedDB (one record per document). When the document is
// opened again by the same person, it is merged back in and sent. Yjs merges are idempotent, so
// restoring something the server already has changes nothing.
//
// The record is removed as soon as the server confirms everything, and for every document on an
// explicit sign-out (App.jsx), so document text does not stay on a shared computer.
const DB_NAME = 'collab-backup';
const STORE = 'unsent';
const MAX_AGE_MS = 14 * 24 * 3600 * 1000; // an older record is forgotten
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024; // a bigger page is not backed up (the tab warning still applies)

const asPromise = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
const done = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });

function openDb(idb) {
  return new Promise((resolve, reject) => {
    let req;
    try { req = idb.open(DB_NAME, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}

async function withStore(idb, mode, fn) {
  const db = await openDb(idb);
  try {
    const tx = db.transaction(STORE, mode);
    const out = await fn(tx.objectStore(STORE));
    if (mode === 'readwrite') await done(tx);
    return out;
  } finally { try { db.close(); } catch { /* ignore */ } }
}

/** A backup bound to one document, or null when this browser has no IndexedDB. */
export function openBackup(docId, idb = globalThis.indexedDB, now = Date.now) {
  if (!idb) return null;
  const key = String(docId);
  return {
    /** The saved state if it belongs to this person and is not too old, else null (and the record is dropped). */
    async load(userId) {
      try {
        const rec = await withStore(idb, 'readonly', (s) => asPromise(s.get(key)));
        if (!rec || !rec.data) return null;
        if (rec.userId !== userId || now() - (rec.at || 0) > MAX_AGE_MS) { await this.clear(); return null; }
        return rec.data instanceof Uint8Array ? rec.data : new Uint8Array(rec.data);
      } catch { return null; }
    },
    /** Returns true when the state is on disk. */
    async save(userId, bytes) {
      if (bytes.length > MAX_BACKUP_BYTES) return false;
      try {
        await withStore(idb, 'readwrite', (s) => asPromise(s.put({ userId, at: now(), data: bytes }, key)));
        return true;
      } catch { return false; }
    },
    async clear() {
      try { await withStore(idb, 'readwrite', (s) => asPromise(s.delete(key))); } catch { /* ignore */ }
    },
  };
}

/** Is any unsent state stored on this device? (the "sign out and discard?" question) */
export async function hasAnyBackup(idb = globalThis.indexedDB) {
  if (!idb) return false;
  try { return (await withStore(idb, 'readonly', (s) => asPromise(s.count()))) > 0; } catch { return false; }
}

/** Explicit sign-out: remove every unsent state from this device. */
export async function clearAllBackups(idb = globalThis.indexedDB) {
  if (!idb) return;
  try { await withStore(idb, 'readwrite', (s) => asPromise(s.clear())); } catch { /* ignore */ }
}
