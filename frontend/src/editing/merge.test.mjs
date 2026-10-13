// Run: node src/editing/merge.test.mjs
import assert from 'node:assert/strict';
import { applyOps } from '../ot/ot.js';
import {
  diffHunks, rebaseLocal, chooseBase, mergedText, draftKey, writeDraft, beatDraft, releaseDraft, clearDraft,
  findOrphanDrafts, hasAnyDraft, clearUserDrafts, MAX_DRAFT_CHARS,
} from './merge.js';

// 1. diffHunks round-trips, including emoji
for (const [a, b] of [['', 'x'], ['abc', ''], ['a\nb\nc\n', 'a\nB\nc\nd\n'], ['😀 hi', '😀 ho'], ['same', 'same'], ['😀', '😁']]) {
  assert.equal(applyOps(a, diffHunks(a, b)), b);
}

// 2. merge basics
assert.equal(mergedText('a\nb\nc\n', 'a\nb\nc\n', 'a\nb\nc\nS\n'), 'a\nb\nc\nS\n');          // nothing of mine
assert.equal(mergedText('a\nb\n', 'M\na\nb\n', 'a\nb\n'), 'M\na\nb\n');                       // server unchanged
assert.equal(mergedText('a\nb\nc\n', 'M\na\nb\nc\n', 'a\nb\nc\nS\n'), 'M\na\nb\nc\nS\n');     // different places
assert.equal(mergedText('one two three', 'one TWO three', 'one two THREE'), 'one TWO THREE'); // same line, different words

// 3. same spot: both kept
{
  const t = mergedText('a\nb\n', 'a\nMINE\nb\n', 'a\nTHEIRS\nb\n');
  assert.ok(t.includes('MINE') && t.includes('THEIRS'));
}

// 4. ack lost: the server already has my edit; it must not be doubled
assert.equal(mergedText('hello', 'hello world', 'hello world'), 'hello world');
assert.equal(mergedText('a\nb\n', 'a\nNEW\nb\n', 'a\nNEW\nb\nS\n'), 'a\nNEW\nb\nS\n');
{
  // exact case: inflight 'X' reached the server (ack lost), buffer 'Z' typed afterwards
  const inflight = [{ type: 'insert', pos: 1, text: 'X' }];
  const base = chooseBase('ab', inflight, 'aXb');
  assert.equal(base, 'aXb');
  assert.equal(mergedText(base, 'aXbZ', 'aXb'), 'aXbZ');
  // inflight did NOT reach the server: base stays, my edit is re-applied once
  assert.equal(chooseBase('ab', inflight, 'ab'), 'ab');
  assert.equal(mergedText('ab', 'aXb', 'ab'), 'aXb');
  // someone else also edited: ambiguous, base stays
  assert.equal(chooseBase('ab', inflight, 'abQ'), 'ab');
  // someone else also edited, and my longer insert is clearly in the server text: applied
  const long = [{ type: 'insert', pos: 4, text: 'NEWLINE\n' }];
  const assumed = 'a\nb\nNEWLINE\n';
  const srv = 'a\nb\nNEWLINE\nOTHER\n';
  assert.equal(chooseBase('a\nb\n', long, srv), assumed);
  assert.equal(mergedText(assumed, assumed + 'Z\n', srv), srv + 'Z\n');
}

// 5. random: nothing either side typed is lost
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
for (let n = 0; n < 300; n++) {
  const lines = Array.from({ length: 6 }, (_, i) => `line${i}\n`);
  const base = lines.join('');
  const edit = (tag) => {
    const l = [...lines];
    const k = Math.floor(rnd() * 3);
    for (let e = 0; e <= k; e++) {
      const i = Math.floor(rnd() * l.length);
      if (rnd() < 0.5) l.splice(i, 0, `<${tag}${e}>\n`); else l.splice(i, 1);
    }
    return l.join('');
  };
  const mine = edit('m');
  const theirs = edit('s');
  const merged = mergedText(base, mine, theirs);
  for (const tag of new Set([...(mine.match(/<m\d>/g) || []), ...(theirs.match(/<s\d>/g) || [])])) {
    assert.ok(merged.includes(tag), `case ${n}: lost ${tag}`);
  }
}

// 6. drafts, with a fake localStorage
class Mem {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
{
  const s = new Mem();
  const own = draftKey('u1', 'd1', 'tabA');
  const other = draftKey('u1', 'd1', 'tabB');
  assert.ok(writeDraft(own, { base: 'a', text: 'ab' }, s));
  assert.ok(writeDraft(other, { base: 'a', text: 'ac' }, s));
  const now = Date.now();
  assert.equal(findOrphanDrafts('u1', 'd1', 'tabA', now, s).length, 0);          // tabB still beating
  assert.equal(findOrphanDrafts('u1', 'd1', 'tabA', now + 30_000, s).length, 1); // tabB went quiet
  assert.equal(findOrphanDrafts('u1', 'd1', 'tabB', now + 30_000, s)[0].key, own);
  beatDraft(other, s);
  releaseDraft(other, s);                                                        // tab closed cleanly
  assert.equal(findOrphanDrafts('u1', 'd1', 'tabA', now, s).length, 1);
  assert.equal(findOrphanDrafts('u2', 'd1', 'tabA', now + 30_000, s).length, 0);  // another user
  assert.equal(findOrphanDrafts('u1', 'd2', 'tabA', now + 30_000, s).length, 0);  // another document
  assert.equal(findOrphanDrafts('u1', 'd1', 'tabA', now + 15 * 24 * 3600 * 1000, s).length, 0); // expired, and removed
  assert.equal(s.getItem(other), null);
  s.setItem(draftKey('u1', 'd1', 'bad'), '{not json');
  assert.equal(findOrphanDrafts('u1', 'd1', 'tabA', now + 30_000, s).length, 0);
  assert.equal(s.getItem(draftKey('u1', 'd1', 'bad')), null);
  assert.ok(hasAnyDraft('u1', s));
  clearUserDrafts('u1', s);
  assert.ok(!hasAnyDraft('u1', s));
  assert.equal(s.length, 0);
  clearDraft(own, s);
  assert.ok(!writeDraft(own, { base: 'x'.repeat(MAX_DRAFT_CHARS), text: 'y' }, s)); // too big: reports failure
  assert.equal(writeDraft(own, { base: '', text: '' }, null), false);                // no storage
}

console.log('merge tests passed');
