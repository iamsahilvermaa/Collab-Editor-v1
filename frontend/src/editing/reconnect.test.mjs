// Randomized test of "never lose typed text" across disconnects.
// Mirrors Editor.jsx: base tracking (confirmed text), offline typing, rejoin with chooseBase + rebaseLocal.
// Run: node src/editing/reconnect.test.mjs
import assert from 'node:assert/strict';
import { xform, applyOps, ins } from '../ot/ot.js';
import { OtClient } from '../ot/client.js';
import { chooseBase, rebaseLocal } from './merge.js';

let seed = 99;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ri = (n) => Math.floor(rnd() * n);

class Server {
  constructor() { this.text = ''; this.history = []; this.clients = []; }
  receive(from, base, ops) {
    let o = ops;
    for (let i = base; i < this.history.length; i++) o = xform(this.history[i], o)[1];
    this.text = applyOps(this.text, o);
    this.history.push(o);
    const rev = this.history.length;
    from.toClient.push({ type: 'ack', revision: rev });
    for (const c of this.clients) if (c !== from && c.online) c.toClient.push({ type: 'op', revision: rev, ops: o });
  }
}

class Peer {
  constructor(server) {
    this.server = server; this.online = false; this.toClient = []; this.toServer = [];
    this.text = ''; this.base = ''; this.client = null; this.rejoined = 0;
    server.clients.push(this);
  }
  join(dropAcksOnly = false) {
    const snap = { text: this.server.text, revision: this.server.history.length };
    const local = this.text;
    const hadUnsynced = !!this.client && local !== this.base;
    const lastBase = this.client ? chooseBase(this.base, this.client.inflight, snap.text) : snap.text;
    this.text = snap.text; this.base = snap.text;
    this.toClient = []; this.toServer = [];
    this.online = true;
    this.client = new OtClient({
      revision: snap.revision,
      send: (b, ops) => { if (this.online) this.toServer.push({ b, ops }); },
      applyRemote: (ops) => { this.text = applyOps(this.text, ops); },
    });
    if (hadUnsynced) {
      const ops = rebaseLocal(lastBase, local, snap.text);
      if (ops.length) { this.text = applyOps(this.text, ops); this.client.localEdit(ops); }
    }
  }
  drop(acksOnly) {
    this.online = false;
    if (!acksOnly) this.toServer = []; // edits in the air are lost; otherwise the server still gets them
    this.toClient = [];
  }
  type(tag) {
    if (!this.client) return;
    const starts = [0];
    for (let i = 0; i < this.text.length; i++) if (this.text[i] === '\n') starts.push(i + 1);
    const pos = starts[ri(starts.length)];
    const ops = [ins(pos, tag)];
    this.text = applyOps(this.text, ops);
    this.client.localEdit(ops);
  }
  step() {
    if (this.toServer.length && ri(2)) { const m = this.toServer.shift(); this.server.receive(this, m.b, m.ops); }
    if (this.toClient.length && ri(2) && this.online) {
      const m = this.toClient.shift();
      if (m.type === 'ack') { if (this.client.inflight) this.base = applyOps(this.base, this.client.inflight); this.client.onAck(m.revision); }
      else { this.client.onRemote(m.revision, m.ops); this.base = applyOps(this.base, m.ops); }
    }
  }
}

let dupes = 0; let runs = 0;
for (let run = 0; run < 400; run++) {
  const server = new Server();
  const peers = [new Peer(server), new Peer(server), new Peer(server)];
  peers.forEach((p) => p.join());
  const tags = [];
  for (let step = 0; step < 60; step++) {
    const p = peers[ri(peers.length)];
    const r = rnd();
    if (r < 0.35) { const t = `<typed-${tags.length}>\n`; tags.push(t); p.type(t); }
    else if (r < 0.45 && p.online) p.drop(rnd() < 0.5);
    else if (r < 0.6 && !p.online) p.join();
    else peers.forEach((q) => q.step());
  }
  // settle: everyone back online, drain the channels
  peers.forEach((p) => { if (!p.online) p.join(); });
  for (let i = 0; i < 400; i++) peers.forEach((p) => { p.toServer.length && p.step(); });
  for (let i = 0; i < 400; i++) peers.forEach((p) => p.step());
  for (let i = 0; i < 50; i++) peers.forEach((p) => { p.step(); });
  runs++;
  const all = [server.text, ...peers.map((p) => p.text)];
  assert.ok(all.every((t) => t === all[0]), `run ${run}: clients diverged`);
  for (const t of tags) {
    const n = server.text.split(t).length - 1;
    assert.ok(n >= 1, `run ${run}: LOST ${t}`);
    if (n > 1) dupes++;
  }
}
console.log(`reconnect tests passed (${runs} runs, nothing lost, ${dupes} doubled insert(s))`);
