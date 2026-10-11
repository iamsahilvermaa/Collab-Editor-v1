// Randomized convergence test: server model + N OtClients with random delays.
// Run: node src/ot/simulation.test.mjs
import { xform, applyOps, ins, del, transformIndex, diffToOps } from './ot.js';
import { OtClient } from './client.js';

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ri = (n) => Math.floor(rnd() * n);
const ALPHA = Array.from('abcdef😀é');

// Server: same rule as the Java OtDocument. Incoming op transformed against
// history after baseRevision, history ops are "first", incoming is "second".
class Server {
  constructor() { this.text = ''; this.history = []; }
  receive(base, ops) {
    let o = ops;
    for (let i = base; i < this.history.length; i++) {
      o = xform(this.history[i], o)[1];
    }
    this.text = applyOps(this.text, o);
    this.history.push(o);
    return { revision: this.history.length, ops: o };
  }
}

function randomOps(text) {
  const ops = [];
  let t = text;
  const n = 1 + ri(2);
  for (let k = 0; k < n; k++) {
    if (t.length > 0 && rnd() < 0.4) {
      const pos = ri(t.length);
      const len = 1 + ri(Math.min(4, t.length - pos));
      // keep surrogate pairs intact (server positions are UTF-16 too)
      const op = del(pos, len);
      t = applyOps(t, [op]); ops.push(op);
    } else {
      const pos = ri(t.length + 1);
      const op = ins(pos, ALPHA[ri(ALPHA.length)] + (rnd() < 0.3 ? 'xy' : ''));
      t = applyOps(t, [op]); ops.push(op);
    }
  }
  return ops;
}

function run(runNo) {
  const nClients = 2 + ri(4);
  const server = new Server();
  const queue = []; // in-flight network events: {at, fn}
  let clock = 0;
  const push = (delay, fn) => queue.push({ at: clock + delay, seq: queue.length, fn });
  const clients = [];
  // per-link FIFO: keep ordering per direction by monotonic arrival times
  const lastUp = new Array(nClients).fill(0);
  const lastDown = new Array(nClients).fill(0);

  const broadcastTo = (i, msg) => {
    lastDown[i] = Math.max(lastDown[i], clock + 1 + ri(8)) + 0.001;
    queue.push({ at: lastDown[i], seq: queue.length, fn: msg });
  };

  for (let i = 0; i < nClients; i++) {
    const c = { text: '', cl: null };
    c.cl = new OtClient({
      revision: 0,
      send: (base, ops) => {
        lastUp[i] = Math.max(lastUp[i], clock + 1 + ri(8)) + 0.001;
        queue.push({
          at: lastUp[i], seq: queue.length,
          fn: () => {
            const r = server.receive(base, ops);
            for (let j = 0; j < nClients; j++) {
              if (j === i) broadcastTo(j, () => clients[j].cl.onAck(r.revision));
              else broadcastTo(j, () => clients[j].cl.onRemote(r.revision, r.ops));
            }
          },
        });
      },
      applyRemote: (ops) => { c.text = applyOps(c.text, ops); },
    });
    clients.push(c);
  }

  let edits = 0;
  const maxEdits = 15 + ri(20);
  for (let step = 0; step < 1000; step++) {
    clock += 1;
    if (edits < maxEdits && rnd() < 0.6) {
      const c = clients[ri(nClients)];
      const ops = randomOps(c.text);
      c.text = applyOps(c.text, ops);
      c.cl.localEdit(ops);
      edits++;
    }
    queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
    while (queue.length && queue[0].at <= clock) queue.shift().fn();
  }
  queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
  while (queue.length) { clock = Math.max(clock, queue[0].at); queue.shift().fn(); }

  for (const [i, c] of clients.entries()) {
    if (c.text !== server.text || c.cl.pending) {
      throw new Error(`run ${runNo}: client ${i} "${c.text}" != server "${server.text}"`);
    }
  }
}

const RUNS = 5000;
for (let r = 0; r < RUNS; r++) run(r);
console.log(`convergence: ${RUNS} runs OK`);

// diffToOps round trips + never splits surrogate pairs
for (let k = 0; k < 20000; k++) {
  const a = Array.from({ length: ri(8) }, () => ALPHA[ri(ALPHA.length)]).join('');
  const b = Array.from({ length: ri(8) }, () => ALPHA[ri(ALPHA.length)]).join('');
  const ops = diffToOps(a, b);
  if (applyOps(a, ops) !== b) throw new Error(`diff ${a} -> ${b}`);
  for (const op of ops) {
    const t = op.type === 'insert' ? op.text : a.slice(op.pos, op.pos + op.len);
    if (/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(t)) throw new Error('split surrogate');
  }
}
console.log('diffToOps: 20000 round trips OK');

if (transformIndex(5, [ins(2, 'ab')]) !== 7) throw new Error('index ins');
if (transformIndex(5, [del(2, 10)]) !== 2) throw new Error('index del');
console.log('transformIndex OK');

console.log('done');
