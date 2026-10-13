// Run: node src/editing/typing.test.mjs
import assert from 'node:assert/strict';
import { TypingSender, activeTypers, pruneTypers, typingLabel, IDLE_MS, REFRESH_MS, TTL_MS } from './typing.js';

// A fake clock with timers, so the test needs no real waiting.
function clock() {
  let t = 1000;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => t,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, { at: t + ms, fn }); return id; },
    clearTimer: (id) => timers.delete(id),
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        t = due[1].at; timers.delete(due[0]); due[1].fn();
      }
      t = end;
    },
    pending: () => timers.size,
  };
}
const make = () => { const c = clock(); const sent = []; const s = new TypingSender({ send: (b) => sent.push(b), ...c }); return { c, sent, s }; };

// first keystroke sends "typing" once, not once per key
{
  const { c, sent, s } = make();
  for (let i = 0; i < 10; i++) { s.touch(); c.advance(100); }
  assert.deepEqual(sent, [true]);
}
// idle -> "stopped" exactly once
{
  const { c, sent, s } = make();
  s.touch();
  c.advance(IDLE_MS + 1);
  assert.deepEqual(sent, [true, false]);
  c.advance(10_000);
  assert.deepEqual(sent, [true, false]);
  assert.equal(c.pending(), 0);
}
// long typing refreshes the signal so receivers' timers do not run out
{
  const { c, sent, s } = make();
  for (let i = 0; i < 40; i++) { s.touch(); c.advance(250); } // 10 s of steady typing
  assert.ok(sent.every((x) => x === true));
  assert.ok(sent.length >= 3 && sent.length <= 5, `refreshes: ${sent.length}`);
  for (let i = 1; i < sent.length; i++) assert.ok(REFRESH_MS < TTL_MS);
}
// typing again after "stopped" sends "typing" again
{
  const { c, sent, s } = make();
  s.touch(); c.advance(IDLE_MS + 1); s.touch();
  assert.deepEqual(sent, [true, false, true]);
}
// explicit stop() sends "stopped" only if "typing" went out, and cancels the timer
{
  const { c, sent, s } = make();
  s.stop();
  assert.deepEqual(sent, []);
  s.touch(); s.stop();
  assert.deepEqual(sent, [true, false]);
  assert.equal(c.pending(), 0);
}
// reset() (connection lost) sends nothing and a later keystroke starts fresh
{
  const { c, sent, s } = make();
  s.touch(); s.reset();
  assert.deepEqual(sent, [true]);
  assert.equal(c.pending(), 0);
  s.touch();
  assert.deepEqual(sent, [true, true]);
}

// receiving side
{
  const m = { a: 1000, b: 2000, c: 100 };
  assert.deepEqual(activeTypers(m, 1500, 1000), ['a', 'b']); // c (100) expired
  assert.deepEqual(activeTypers(m, 2500, 1000), ['b']);
  assert.deepEqual(activeTypers(m, 2100, 5000), ['c', 'a', 'b']); // oldest first
  const same = { a: 1000 };
  assert.equal(pruneTypers(same, 1500, 1000), same); // nothing expired: same object
  assert.deepEqual(pruneTypers(m, 2500, 1000), { b: 2000 });
}

// wording
assert.equal(typingLabel([]), '');
assert.equal(typingLabel(['Priya']), 'Priya is typing…');
assert.equal(typingLabel(['Priya', 'Raj']), 'Priya and Raj are typing…');
assert.equal(typingLabel(['Priya', 'Raj', 'Mo']), 'Priya, Raj and 1 other are typing…');
assert.equal(typingLabel(['A', 'B', 'C', 'D']), 'A, B and 2 others are typing…');

console.log('typing tests passed');
