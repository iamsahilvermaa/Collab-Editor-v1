// Two (and then three) editors type at the same moment through an in-memory copy of the server relay
// (same frame layout as YjsRelayHandler.java). They must all end with the same text, a late joiner
// must get it too, and a snapshot must not lose anything.
import assert from 'node:assert/strict';
import { YjsProvider } from './yjsProvider.js';

const UPDATE = 0, AWARENESS = 1, SYNCED = 2, SNAPSHOT = 3, ACK = 4, INFO = 6, COPY = 7;
const utf8 = (o) => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o));
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 8; i += 1) await tick(); };

const u64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
const cat = (tag, ...p) => { const o = new Uint8Array(1 + p.reduce((n, x) => n + x.length, 0)); o[0] = tag; let a = 1; for (const x of p) { o.set(x, a); a += x.length; } return o; };

class Hub {
  // Same rules as the real server: numbers are per document and gap-free, a snapshot takes the number
  // it covers, a snapshot beyond the last number is refused.
  constructor() { this.rows = []; this.head = 0; this.socks = new Set(); this.skip = new Set(); this.swallow = false; this.copies = []; this.hello = null; }
  info(sock, obj) { sock.push(cat(INFO, utf8(obj))); }
  get WebSocket() {
    const hub = this;
    return class FakeSocket {
      constructor() {
        this.readyState = 0; this.canEdit = true; hub.socks.add(this);
        setTimeout(() => {
          this.readyState = 1; this.onopen?.();
          if (hub.hello) this.push(cat(INFO, utf8({ t: 'hello', ...hub.hello })));
          for (const r of hub.rows) this.push(cat(UPDATE, u64(r.id), r.data));
          this.push(new Uint8Array([SYNCED]));
        }, 0);
      }
      push(bytes) { const copy = bytes.slice().buffer; setTimeout(() => this.readyState === 1 && this.onmessage?.({ data: copy }), 0); }
      send(data) {
        const f = new Uint8Array(data);
        setTimeout(() => {
          if (f[0] === UPDATE) {
            if (hub.swallow) return; // the server never saw it: no row, no ACK
            const id = ++hub.head; const d = f.slice(1);
            hub.rows.push({ id, data: d });
            for (const s of hub.socks) if (s !== this && !hub.skip.has(s)) s.push(cat(UPDATE, u64(id), d));
            hub.skip.clear();
            this.push(cat(ACK, u64(id)));
          } else if (f[0] === COPY) {
            hub.copies.push(new TextDecoder().decode(f.slice(1)));
          } else if (f[0] === AWARENESS) {
            for (const s of hub.socks) if (s !== this) s.push(f);
          } else if (f[0] === SNAPSHOT) {
            const upTo = Number(new DataView(f.buffer, f.byteOffset).getBigUint64(1));
            if (upTo < 1 || upTo > hub.head) return;
            hub.rows = hub.rows.filter((r) => r.id > upTo); hub.rows.push({ id: upTo, data: f.slice(9) });
            hub.rows.sort((x, y) => x.id - y.id);
          }
        }, 0);
      }
      close() { this.readyState = 3; hub.socks.delete(this); this.onclose?.({ code: 1000 }); }
    };
  }
}

const make = (hub, canEdit = true, compactAfter = 1e9) => new YjsProvider({ url: () => 'ws://test', canEdit, compactAfter, batchMs: 0, WebSocketImpl: hub.WebSocket });
const text = (p) => p.doc.getText('t').toString();

const hub = new Hub();
const a = make(hub); const b = make(hub);
await settle();
assert.ok(a.synced && b.synced, 'both connected and synced');

// 1. Concurrent typing at the same position, before either hears the other.
a.doc.getText('t').insert(0, 'hello ');
b.doc.getText('t').insert(0, 'world ');
await settle();
assert.equal(text(a), text(b), 'A and B converge');
assert.ok(text(a).includes('hello ') && text(a).includes('world '), 'nothing was overwritten');

// 2. Many random concurrent edits from three people.
const c = make(hub); await settle();
const ps = [a, b, c];
for (let i = 0; i < 300; i += 1) {
  const p = ps[i % 3]; const t = p.doc.getText('t');
  if (t.length > 20 && i % 7 === 0) t.delete(i % t.length, 2); else t.insert(i % (t.length + 1), String.fromCharCode(97 + (i % 26)));
  if (i % 11 === 0) await tick();
}
await settle();
assert.equal(text(a), text(b)); assert.equal(text(b), text(c));

// 3. A viewer receives everything but never sends.
const v = make(hub, false); await settle();
assert.equal(text(v), text(a), 'viewer sees the document');
const rowsBefore = hub.rows.length;
v.doc.getText('t').insert(0, 'VIEWER');
await settle();
assert.equal(hub.rows.length, rowsBefore, 'viewer edits are not sent');

// 4. Offline edits are sent after reconnecting.
a.ws.close(); await settle();
a.doc.getText('t').insert(0, 'offline ');
assert.equal(a.pending, true);
await new Promise((r) => setTimeout(r, 1200)); await settle();
assert.ok(a.synced, 'A reconnected');
for (const peer of [b, c, v]) {
  assert.equal(a.awareness.getStates().get(peer.doc.clientID)?.canEdit, peer.canEdit,
    'a reconnect restores peer roles before any further typing');
}
assert.equal(ps.filter(p => p.isLeader()).length, 1, 'one writer immediately after reconnect');
assert.ok(text(b).includes('offline '), 'offline edit reached B');
assert.equal(text(a), text(b));

// 5. Snapshot compaction loses nothing and a late joiner still gets the whole text.
const before = text(b);
const rowsNow = hub.rows.length;
b.sinceSnapshot = 1e9; b.compactAfter = 1; b._maybeCompact();
await settle();
assert.ok(hub.rows.length < rowsNow, `rows were compacted (${rowsNow} -> ${hub.rows.length})`);
const late = make(hub); await settle();
assert.equal(text(late), before, 'late joiner gets the full text after compaction');
assert.ok(late.replayed > 0, 'late joiner saw stored rows (so it must not seed)');

// 6. Only one leader among editors.
await settle();
const leaders = [a, b, c, late].filter((p) => p.isLeader()).length;
assert.equal(leaders, 1, 'exactly one editor writes the HTML copy');
assert.equal(v.isLeader(), false, 'a viewer is never the leader');

// 7. A frame lost between servers: B sees the later number, notices the hole and reconnects.
{
  const x = make(hub); const y = make(hub); await settle();
  hub.skip.add(y.ws);                       // the next update never reaches Y
  x.doc.getText('t').insert(0, 'LOST ');
  await settle();
  x.doc.getText('t').insert(0, 'SEEN ');
  await settle();
  assert.ok(!text(y).includes('LOST '), 'Y really missed an update');
  assert.ok(y.seqs.ahead.size > 0, 'Y noticed the hole');
  y.seqs.waitingSince -= 10_000;            // pretend it has waited long enough
  y._checkGap();
  await new Promise((r) => setTimeout(r, 1200)); await settle();
  assert.equal(text(y), text(x), 'after reconnecting Y has everything');
  assert.equal(y.seqs.ahead.size, 0);
  x.destroy(); y.destroy();
}

// 8. An update the server never confirmed is sent again after the connection drops.
{
  const x = make(hub); const y = make(hub); await settle();
  hub.swallow = true;                       // the server receives it and dies before storing
  x.doc.getText('t').insert(0, 'UNSTORED ');
  await settle();
  hub.swallow = false;
  assert.equal(x.unacked, 1);
  x.ws.close();
  assert.equal(x.pending, true, 'the unconfirmed update is queued for resending');
  await new Promise((r) => setTimeout(r, 1200)); await settle();
  assert.ok(text(y).includes('UNSTORED '), 'it reached the other editor after reconnecting');
  assert.equal(x.unacked, 0);
  x.destroy(); y.destroy();
}

// 9. A snapshot only claims numbers I have everything up to.
{
  const x = make(hub); await settle();
  x.doc.getText('t').insert(0, 'a');
  await settle();
  const claimed = x.seqs.contig;
  assert.ok(claimed > 0);
  x.seqs.see(claimed + 5);                  // a later number is waiting, with a hole before it
  x.sinceSnapshot = 1e9; x.compactAfter = 1; x._maybeCompact();
  await settle();
  assert.ok(hub.rows.some((r) => r.id === claimed), 'the snapshot is numbered with what I really have');
  assert.equal(hub.rows.filter((r) => r.id <= claimed).length, 1, 'everything up to it is one row');
  x.destroy();
}

for (const p of [a, b, c, v, late]) p.destroy();
// 10. INFO frames: hello on join, then a role change and a rename. Unknown or broken ones are ignored.
{
  const h = new Hub(); h.hello = { userId: 'u-1', name: 'Asha', role: 'EDITOR' };
  const p = make(h, false);
  const seen = [];
  p.on('info', (m) => seen.push(m));
  await settle();
  assert.deepEqual(p.me, { userId: 'u-1', name: 'Asha', role: 'EDITOR' }, 'hello is remembered');
  assert.deepEqual(seen[0], { t: 'hello', userId: 'u-1', name: 'Asha', role: 'EDITOR' });
  const sock = [...h.socks][0];
  h.info(sock, { t: 'role', role: 'VIEWER' });
  h.info(sock, { t: 'title', title: 'Plan "B"' });
  h.info(sock, { t: 'future-kind', x: 1 });
  sock.push(cat(INFO, utf8('not json')));
  h.info(sock, { t: 'role', role: 'ROOT' });
  await settle();
  assert.deepEqual(seen.slice(1), [{ t: 'role', role: 'VIEWER' }, { t: 'title', title: 'Plan "B"' }], 'only valid frames reach listeners');
  assert.equal(p.me.role, 'VIEWER', 'role change is remembered');
  p.destroy();
}

// 11. The HTML copy: only a synced editor sends it, and it arrives intact (UTF-8).
{
  const h = new Hub();
  const e = make(h, true); const w = make(h, false);
  assert.equal(e.sendCopy('<p>too early</p>'), false, 'not synced yet: nothing sent');
  await settle();
  assert.equal(e.sendCopy('<p>héllo – 你好 🎉</p>'), true);
  assert.equal(w.sendCopy('<p>viewer</p>'), false, 'a viewer never sends a copy');
  assert.equal(e.sendCopy('x'.repeat(2 * 1024 * 1024 + 1)), false, 'a copy over the server limit is not sent');
  await settle();
  assert.deepEqual(h.copies, ['<p>héllo – 你好 🎉</p>']);
  e.ws.close(); await settle();
  assert.equal(e.sendCopy('<p>offline</p>'), false, 'offline: the caller must try again later');
  e.destroy(); w.destroy();
}

// 12. busy: true from my change until the server confirms it; it also covers offline edits.
{
  const h = new Hub();
  const e = make(h, true); await settle();
  const flips = []; e.on('busy', () => flips.push(e.busy));
  assert.equal(e.busy, false);
  e.doc.getText('t').insert(0, 'x');
  assert.equal(e.busy, true, 'sent but not confirmed yet');
  await settle();
  assert.equal(e.busy, false, 'confirmed by the ACK');
  assert.deepEqual(flips, [true, false], 'one event per change of state');
  e.ws.close(); await settle();
  e.doc.getText('t').insert(0, 'y');
  assert.equal(e.busy, true, 'offline edit is unconfirmed');
  e.retryNow(); await settle(); await settle();
  assert.ok(e.synced, 'retryNow reconnects without waiting for the backoff');
  assert.equal(e.busy, false, 'offline edit was sent and confirmed');
  e.destroy();
}

// 13. A viewer builds the page locally (the seed of an old document): nothing is sent, but when the viewer
//     becomes an editor the whole state goes out, so later edits never refer to something the server lacks.
{
  const h = new Hub();
  const v = make(h, false); const other = make(h, false); await settle();
  v.doc.getText('t').insert(0, 'seed');
  await settle();
  assert.equal(h.rows.length, 0, 'a viewer sends nothing');
  assert.equal(v.busy, false, 'a local viewer change is not "unsaved"');
  v.setCanEdit(true); await settle();
  assert.equal(h.rows.length, 1, 'promoted: the full state is sent once');
  assert.equal(text(other), 'seed', 'and other people receive it');
  v.setCanEdit(false); v.setCanEdit(true); await settle();
  assert.equal(h.rows.length, 1, 'nothing new to send the next time');
  v.destroy(); other.destroy();
}

// A backup kept in memory with the shape of localBackup.js
const memBackup = (init = null) => {
  const m = { rec: init, saves: 0, clears: 0 };
  m.load = async (uid) => (m.rec && m.rec.userId === uid ? m.rec.data : null);
  m.save = async (uid, data) => { m.saves += 1; m.rec = { userId: uid, data }; return true; };
  m.clear = async () => { m.clears += 1; m.rec = null; };
  return m;
};
const makeB = (hub, backup, canEdit = true) => new YjsProvider({ url: () => 'ws://test', canEdit, compactAfter: 1e9, backup, backupAfterMs: 30, batchMs: 0, WebSocketImpl: hub.WebSocket });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 14. Unconfirmed changes are written to the device, quick confirmed ones are not, and the copy goes once confirmed.
{
  const h = new Hub(); h.hello = { userId: 'u-1', name: 'Asha', role: 'EDITOR' };
  const bk = memBackup();
  const e = makeB(h, bk); await settle();
  e.doc.getText('t').insert(0, 'quick'); await settle(); await sleep(60);
  assert.equal(bk.saves, 0, 'confirmed within milliseconds: the disk is never touched');
  h.swallow = true;                       // the server stops answering: changes stay unconfirmed
  e.doc.getText('t').insert(0, 'stuck-');
  await sleep(80);
  assert.ok(bk.saves >= 1, 'unconfirmed for a while: written to the device');
  assert.ok(e.backedUp, 'and the provider knows it is safe');
  assert.equal(bk.rec.userId, 'u-1');
  h.swallow = false;
  e.ws.close(); await settle(); e.retryNow(); await settle(); await settle();
  assert.equal(e.busy, false, 'sent and confirmed after reconnecting');
  await sleep(10);
  assert.equal(bk.rec, null, 'the backup is removed once the server has everything');
  assert.equal(e.backedUp, false);
  e.destroy();
}

// 15. Opening the document again after a crash: the saved changes come back and are sent.
{
  const h = new Hub(); h.hello = { userId: 'u-1', name: 'Asha', role: 'EDITOR' };
  // the "crashed" session's state: a page with some text
  const old = make(new Hub(), true); old.doc.getText('t').insert(0, 'unsent words');
  const saved = (await import('yjs')).encodeStateAsUpdate(old.doc); old.destroy();
  const bk = memBackup({ userId: 'u-1', data: saved });
  const e = makeB(h, bk, false);
  let restored = 0; e.on('restored', () => { restored += 1; });
  await settle();
  assert.equal(restored, 1);
  assert.equal(text(e), 'unsent words', 'the text is back');
  assert.equal(e.busy, true, 'and counts as not saved yet');
  assert.equal(h.rows.length, 0, 'not sent while I may not edit (the page is still loading)');
  e.setCanEdit(true); await settle();
  assert.equal(h.rows.length, 1, 'sent as soon as I may edit');
  assert.equal(e.busy, false);
  await sleep(10);
  assert.equal(bk.rec, null, 'and the backup is removed');
  const o = make(h, false); await settle();
  assert.equal(text(o), 'unsent words', 'another person sees the recovered text');
  e.destroy(); o.destroy();

  // somebody else's record, or a viewer's, is never restored
  const other = memBackup({ userId: 'u-2', data: saved });
  const x = makeB(new Hub(), other); x.destroy();
  const h2 = new Hub(); h2.hello = { userId: 'u-1', name: 'Asha', role: 'VIEWER' };
  const bk2 = memBackup({ userId: 'u-1', data: saved });
  const y = makeB(h2, bk2, false); await settle();
  assert.equal(text(y), '', 'a viewer cannot send it, so it is not restored');
  assert.equal(bk2.rec, null, 'and the record is dropped');
  y.destroy();
}

console.log('yjs provider tests passed');

// Production batching: a burst is persisted as a single convergent update.
{
 const hub=new Hub();const a=new YjsProvider({url:()=>'ws://test',canEdit:true,WebSocketImpl:hub.WebSocket});const b=make(hub);
 await settle();for(let i=0;i<25;i++)a.doc.getText('t').insert(i,'x');
 assert.ok(a.busy,'queued edits count as unsaved');
 await new Promise(r=>setTimeout(r,90));await settle();assert.equal(hub.rows.length,1);assert.equal(text(b),'x'.repeat(25));assert.equal(a.busy,false);
 a.doc.getText('t').insert(25,'y');a.ws.close();assert.ok(a.pending);await new Promise(r=>setTimeout(r,1200));await settle();assert.equal(text(b),'x'.repeat(25)+'y');
 a.destroy();b.destroy();
 console.log('batched updates and reconnect passed');
}
