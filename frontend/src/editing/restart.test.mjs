// Randomized test: the server crashes and comes back with only what it had saved.
// Nothing a person typed may be lost, and everyone must end with the same text.
// Mirrors Editor.jsx: DurableTracker + chooseBase + rebaseLocal on every join.
// Run: node src/editing/restart.test.mjs
import assert from 'node:assert/strict';
import { xform, applyOps, ins } from '../ot/ot.js';
import { OtClient } from '../ot/client.js';
import { chooseBase, rebaseLocal, rebaseAfterRestart, unionInsert } from './merge.js';
import { DurableTracker } from './durable.js';

let seed = 4242;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ri = (n) => Math.floor(rnd() * n);

class Server {
  constructor() { this.text = ''; this.history = []; this.clients = []; this.db = ''; this.crashes = 0; this.epoch = 1; }
  receive(from, base, ops) {
    let o = ops;
    for (let i = base; i < this.history.length; i++) o = xform(this.history[i], o)[1];
    this.text = applyOps(this.text, o);
    this.history.push(o);
    const rev = this.history.length;
    from.toClient.push({ type: 'ack', revision: rev });
    for (const c of this.clients) if (c !== from && c.online) c.toClient.push({ type: 'op', revision: rev, ops: o });
  }
  save() {
    this.db = this.text;
    const revision = this.history.length;
    if (revision > 0) for (const c of this.clients) if (c.online) c.toClient.push({ type: 'saved', revision });
  }
  crash() { // process dies: memory gone, database stays, revision counter starts again
    this.crashes++; this.epoch++;
    this.text = this.db; this.history = [];
    for (const c of this.clients) c.drop(false);
  }
}

class Peer {
  constructor(server) {
    this.server = server; this.online = false; this.toClient = []; this.toServer = [];
    this.text = ''; this.base = ''; this.client = null; this.tracker = null; this.recovered = 0;
    server.clients.push(this);
  }
  join() {
    const snap = { text: this.server.text, revision: this.server.history.length, epoch: this.server.epoch };
    const local = this.text;
    const restoreOps = this.client && this.tracker ? this.tracker.restartOps({ serverEpoch: snap.epoch, serverRevision: snap.revision, myRevision: this.client.revision, serverText: snap.text, local }) : null;
    const lastBase = this.client ? chooseBase(this.base, this.client.inflight, snap.text) : snap.text;
    const hadUnsynced = !!this.client && (local !== this.base || restoreOps !== null);
    if (restoreOps !== null) this.recovered++;
    this.text = snap.text; this.base = snap.text;
    this.toClient = []; this.toServer = [];
    this.online = true;
    if (this.tracker && snap.epoch != null && this.tracker.epoch === snap.epoch && !this.tracker.off) this.tracker.resync(snap.text, snap.revision);
    else this.tracker = new DurableTracker(snap.text, snap.revision, snap.epoch);
    this.client = new OtClient({
      revision: snap.revision,
      send: (b, ops) => { if (this.online) this.toServer.push({ b, ops }); },
      applyRemote: (ops) => { this.text = applyOps(this.text, ops); },
    });
    if (hadUnsynced) {
      const ops = restoreOps !== null ? restoreOps : rebaseLocal(lastBase, local, snap.text);
      if (ops.length) { this.text = applyOps(this.text, ops); this.client.localEdit(ops); }
    }
  }
  drop(acksOnly) {
    this.online = false;
    if (!acksOnly) this.toServer = [];
    this.toClient = [];
  }
  type(tag) {
    if (!this.client) return;
    const starts = [0];
    for (let i = 0; i < this.text.length; i++) if (this.text[i] === '\n') starts.push(i + 1);
    const ops = [ins(starts[ri(starts.length)], tag)];
    this.text = applyOps(this.text, ops);
    this.client.localEdit(ops);
  }
  step() {
    if (this.toServer.length && ri(2) && this.online) { const m = this.toServer.shift(); this.server.receive(this, m.b, m.ops); }
    if (this.toClient.length && ri(2) && this.online) {
      const m = this.toClient.shift();
      if (m.type === 'ack') {
        if (this.client.inflight) { this.base = applyOps(this.base, this.client.inflight); this.tracker.onOp(m.revision, this.client.inflight); }
        this.client.onAck(m.revision);
      } else if (m.type === 'saved') this.tracker.onSaved(m.revision);
      else { this.client.onRemote(m.revision, m.ops); this.base = applyOps(this.base, m.ops); this.tracker.onOp(m.revision, m.ops); }
    }
  }
}

let runs = 0; let crashes = 0; let recovered = 0; let dupes = 0;
for (let run = 0; run < 600; run++) {
  const server = new Server();
  const peers = [new Peer(server), new Peer(server), new Peer(server)];
  peers.forEach((p) => p.join());
  const tags = [];
  for (let step = 0; step < 80; step++) {
    const p = peers[ri(peers.length)];
    const r = rnd();
    if (r < 0.32) { const t = `<typed-${tags.length}>\n`; tags.push(t); p.type(t); }
    else if (r < 0.36) server.save();
    else if (r < 0.39) server.crash();
    else if (r < 0.46 && p.online) p.drop(rnd() < 0.5);
    else if (r < 0.62 && !p.online) p.join();
    else peers.forEach((q) => q.step());
  }
  peers.forEach((p) => { if (!p.online) p.join(); });
  for (let i = 0; i < 400; i++) peers.forEach((p) => { p.toServer.length && p.step(); });
  for (let i = 0; i < 400; i++) peers.forEach((p) => p.step());
  for (let i = 0; i < 50; i++) peers.forEach((p) => { p.step(); });
  runs++; crashes += server.crashes; recovered += peers.reduce((n, p) => n + p.recovered, 0);
  const all = [server.text, ...peers.map((p) => p.text)];
  assert.ok(all.every((t) => t === all[0]), `run ${run}: clients diverged`);
  for (const t of tags) {
    const n = server.text.split(t).length - 1;
    assert.ok(n >= 1, `run ${run}: LOST ${t}`);
    if (n > 1) dupes++;
  }
}
assert.ok(crashes > 100 && recovered > 20, `test did not exercise recovery (crashes ${crashes}, recoveries ${recovered})`);

// A rejoin that is NOT a restart must never be treated as one.
{
  const args = (o) => ({ serverEpoch: 'e1', serverRevision: 2, myRevision: 2, serverText: '', local: 'ab', ...o });
  const t = new DurableTracker('', 0, 'e1');
  assert.equal(t.restartOps(args({ serverEpoch: 'e2' })), null);   // nothing newer than the last save: nothing to lose
  t.onOp(1, [ins(0, 'a')]); t.onOp(2, [ins(1, 'b')]);
  assert.equal(t.restartOps(args({})), null);                       // same epoch: just a dropped connection
  assert.notEqual(t.restartOps(args({ serverEpoch: 'e2' })), null); // new epoch: restart
  t.onSaved(2);
  assert.equal(t.restartOps(args({ serverEpoch: 'e2' })), null);   // everything was saved
  t.onSaved(1); t.onSaved(99);                                      // stale / unknown notices are ignored
  assert.equal(t.revision, 2);
  const old = new DurableTracker('', 0); old.onOp(1, [ins(0, 'a')]); // server without epochs
  assert.notEqual(old.restartOps({ serverRevision: 0, myRevision: 1, serverText: '', local: 'a' }), null);
  assert.equal(old.restartOps({ serverRevision: 1, myRevision: 1, serverText: 'a', local: 'a' }), null);
  // joined at revision > 0: the text is not known to be saved, until a `saved` notice says so
  const late = new DurableTracker('xy', 5, 'e1');
  assert.equal(late.known, false);
  late.onSaved(3); assert.equal(late.known, false);                 // older than what I joined at
  late.onOp(6, [ins(2, 'z')]); late.onSaved(6);
  assert.equal(late.known, true); assert.equal(late.text, 'xyz'); assert.equal(late.revision, 6);
  // dropped connection inside one epoch: edits seen before the drop still count as maybe-unsaved
  const back = new DurableTracker('', 0, 'e1'); back.onOp(1, [ins(0, 'a')]);
  back.resync('ab', 3);
  assert.notEqual(back.restartOps({ serverEpoch: 'e2', serverRevision: 0, myRevision: 3, serverText: '', local: 'ab' }), null);
  back.onSaved(2);                                   // inside the hole: ignored, text unknown
  assert.equal(back.revision, 0);
  back.onSaved(3);
  assert.equal(back.text, 'ab'); assert.equal(back.log.length, 0);
}
// Last resort (saved text unknown): add what the server lacks, never delete.
assert.equal(applyOps('a\nc\n', unionInsert('a\nb\nc\n', 'a\nc\n')), 'a\nb\nc\n');
assert.equal(applyOps('a\nb\nc\nd\n', unionInsert('a\nc\n', 'a\nb\nc\nd\n')), 'a\nb\nc\nd\n'); // server's extra lines survive
// Two browsers restore the same lost lines: the second must not add them again.
{
  const durable = 'one\n';
  const a = 'one\nalpha-line\nbeta-line\n';       // A saw both lost edits
  const b = 'one\nalpha-line\nbeta-line\ngamma-line\n'; // B also has one that A never saw
  const afterA = applyOps(durable, rebaseAfterRestart(durable, a, durable));
  assert.equal(afterA, a);
  const afterB = applyOps(afterA, rebaseAfterRestart(durable, b, afterA));
  assert.equal(afterB, b);
  assert.equal(afterB.split('alpha-line').length - 1, 1);
}
console.log(`restart tests passed (${runs} runs, ${crashes} crashes, ${recovered} recoveries, nothing lost, ${dupes} doubled insert(s))`);
