// localBackup.js against a small in-memory IndexedDB (just the calls the module makes).
import assert from 'node:assert/strict';
import { MAX_BACKUP_BYTES, clearAllBackups, hasAnyBackup, openBackup } from './localBackup.js';

function fakeIdb() {
  const stores = new Map(); // db name -> Map(key -> value)
  const later = (fn) => setTimeout(fn, 0);
  const request = (fn) => { const r = {}; later(() => { try { r.result = fn(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); } }); return r; };
  return {
    open(name) {
      const r = {};
      later(() => {
        const fresh = !stores.has(name);
        if (fresh) stores.set(name, new Map());
        const data = stores.get(name);
        r.result = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {};
            tx.objectStore = () => ({
              get: (k) => request(() => data.get(k)),
              put: (v, k) => request(() => { data.set(k, structuredClone(v)); return k; }),
              delete: (k) => request(() => { data.delete(k); }),
              clear: () => request(() => { data.clear(); }),
              count: () => request(() => data.size),
            });
            later(() => later(() => tx.oncomplete?.()));
            return tx;
          },
        };
        if (fresh) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
}

const idb = fakeIdb();
let clock = 1_000_000;
const b = openBackup('doc-1', idb, () => clock);
const bytes = Uint8Array.of(1, 2, 3);

assert.equal(await b.load('u1'), null, 'nothing saved yet');
assert.equal(await hasAnyBackup(idb), false);
assert.equal(await b.save('u1', bytes), true);
assert.equal(await hasAnyBackup(idb), true);
assert.deepEqual([...await b.load('u1')], [1, 2, 3], 'the same person gets it back');

// somebody else on the same browser must not get it, and it is dropped
assert.equal(await b.load('u2'), null);
assert.equal(await b.load('u1'), null, 'a record for another person was removed');

// too old
await b.save('u1', bytes);
clock += 15 * 24 * 3600 * 1000;
assert.equal(await b.load('u1'), null, 'older than 14 days is forgotten');

// clear and clearAll
await b.save('u1', bytes);
await openBackup('doc-2', idb).save('u1', bytes);
await b.clear();
assert.equal(await b.load('u1'), null);
assert.equal(await hasAnyBackup(idb), true, 'the other document is still there');
await clearAllBackups(idb);
assert.equal(await hasAnyBackup(idb), false, 'sign-out removes everything');

// too big is refused, never throws
assert.equal(await b.save('u1', new Uint8Array(MAX_BACKUP_BYTES + 1)), false);

// no IndexedDB (old or locked-down browser): everything is a quiet no-op
assert.equal(openBackup('x', null), null);
assert.equal(await hasAnyBackup(null), false);
await clearAllBackups(null);
// a storage that throws is a quiet failure
const broken = { open() { throw new Error('denied'); } };
const bb = openBackup('x', broken);
assert.equal(await bb.save('u', bytes), false);
assert.equal(await bb.load('u'), null);

console.log('local backup tests passed');
