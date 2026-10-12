// Tests for undo/redo with concurrent edits.
// Run: node src/editing/history.test.mjs
import assert from 'node:assert/strict';
import { applyOps, diffToOps, ins, del } from '../ot/ot.js';
import { UndoHistory, invert } from './history.js';

function makeDoc(start) {
  const h = new UndoHistory();
  const d = {
    h, t: start,
    edit(next, group = null, now = 0) { const ops = diffToOps(d.t, next); h.record(invert(d.t, ops), group, now); d.t = applyOps(d.t, ops); },
    remote(ops) { h.onRemote(ops); d.t = applyOps(d.t, ops); },
    undo() { const e = h.popUndo(); if (!e) return false; const inv = invert(d.t, e.ops); d.t = applyOps(d.t, e.ops); h.pushRedo(inv); return true; },
    redo() { const e = h.popRedo(); if (!e) return false; const inv = invert(d.t, e.ops); d.t = applyOps(d.t, e.ops); h.pushUndo(inv); return true; },
  };
  return d;
}

// 1. plain undo / redo
{
  const d = makeDoc('hello');
  d.edit('hello world');
  d.edit('Hello world');
  assert.ok(d.undo()); assert.equal(d.t, 'hello world');
  assert.ok(d.undo()); assert.equal(d.t, 'hello');
  assert.ok(!d.undo());
  assert.ok(d.redo()); assert.equal(d.t, 'hello world');
  assert.ok(d.redo()); assert.equal(d.t, 'Hello world');
  assert.ok(!d.redo());
}

// 2. a new edit clears redo
{
  const d = makeDoc('a');
  d.edit('ab'); d.undo();
  d.edit('ac');
  assert.equal(d.h.redoCount, 0);
}

// 3. undo only reverts MY change and keeps what someone else wrote
{
  const d = makeDoc('hello world');
  d.edit('Xhello world');           // I insert at the start
  d.remote([ins(12, ' !')]);        // someone appends
  d.undo();
  assert.equal(d.t, 'hello world !');
}
{
  const d = makeDoc('hello world');
  d.edit('Xhello world');
  d.remote([ins(0, 'A')]);          // someone types before my text
  d.undo();
  assert.equal(d.t, 'Ahello world');
}

// 4. typing is merged into one step inside the time window
{
  const d = makeDoc('');
  d.edit('a', 'type', 0); d.edit('ab', 'type', 100); d.edit('abc', 'type', 200);
  assert.equal(d.h.undoCount, 1);
  d.undo();
  assert.equal(d.t, '');
  d.edit('x', 'type', 5000); d.edit('xy', 'type', 6500);   // 1.5 s gap -> new step
  assert.equal(d.h.undoCount, 2);
  d.redo();
}
{
  const d = makeDoc('');
  d.edit('a', 'type', 0); d.edit('', 'type', 100); d.edit('b', null, 150);
  assert.equal(d.h.undoCount, 2);                           // toolbar edits (group null) never merge
}

// 5. my change was fully removed by someone else -> nothing left to undo
{
  const d = makeDoc('abc');
  d.edit('abXc');
  d.remote([del(0, 4)]);
  assert.equal(d.h.undoCount, 0);
}

// 6. random: others only append; I edit inside. Undo everything -> original + appends. Redo everything -> same as before.
let seed = 99;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ri = (n) => Math.floor(rnd() * n);
for (let run = 0; run < 2000; run++) {
  const base = 'abcdefghij';
  const d = makeDoc(base);
  let appended = '';
  for (let step = 0; step < 25; step++) {
    if (rnd() < 0.35) {
      const add = String.fromCharCode(65 + ri(26));
      d.remote([ins(d.t.length, add)]);
      appended += add;
    } else if (rnd() < 0.5 && d.t.length >= 2) {
      const pos = ri(d.t.length - 1);
      const len = 1 + ri(d.t.length - 1 - pos);
      d.edit(d.t.slice(0, pos) + d.t.slice(pos + len));
    } else {
      const pos = ri(d.t.length);                            // 0..len-1, never the very end
      d.edit(d.t.slice(0, pos) + 'xyz'.slice(0, 1 + ri(3)) + d.t.slice(pos));
    }
  }
  const final = d.t;
  while (d.undo());
  assert.equal(d.t, base + appended, `undo-all run ${run}`);
  while (d.redo());
  assert.equal(d.t, final, `redo-all run ${run}`);
}

console.log('undo/redo OK');
