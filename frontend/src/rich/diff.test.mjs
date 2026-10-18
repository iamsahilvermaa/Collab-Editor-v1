// Run: node src/rich/diff.test.mjs
import assert from 'node:assert/strict';
import { changeCount, diffWords } from './diff.js';

const flat = (parts) => parts.map((p) => `${p.type[0]}:${p.text}`);

assert.deepEqual(flat(diffWords('a b c', 'a b c')), ['s:a b c']);
assert.deepEqual(flat(diffWords('a b c', 'a x c')), ['s:a', 'd:b', 'a:x', 's:c']);
assert.deepEqual(flat(diffWords('one two', 'one two three')), ['s:one two', 'a:three']);
assert.deepEqual(flat(diffWords('one two three', 'one three')), ['s:one', 'd:two', 's:three']);
assert.deepEqual(flat(diffWords('', 'new')), ['a:new']);
assert.deepEqual(flat(diffWords('gone', '')), ['d:gone']);
assert.equal(changeCount(diffWords('same', 'same')), 0);
// line breaks survive
assert.ok(diffWords('a\nb', 'a\nc').some((p) => p.text === '\n'));

// Rebuilding either side from the parts gives back the original words (randomised)
const words = ['alpha', 'beta', 'gamma', 'delta', 'eps', '\n'];
let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const make = () => Array.from({ length: rnd(25) }, () => words[rnd(words.length)]).join(' ');
for (let k = 0; k < 600; k++) {
  const x = make();
  const y = make();
  const parts = diffWords(x, y);
  const tok = (t) => t.match(/\S+|\n/g) || [];
  const oldSide = parts.filter((p) => p.type !== 'add').flatMap((p) => tok(p.text));
  const newSide = parts.filter((p) => p.type !== 'del').flatMap((p) => tok(p.text));
  assert.deepEqual(oldSide, tok(x));
  assert.deepEqual(newSide, tok(y));
}
console.log('diff OK');
