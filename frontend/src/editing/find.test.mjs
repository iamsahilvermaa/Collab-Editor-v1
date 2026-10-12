// Run: node src/editing/find.test.mjs
import assert from 'node:assert/strict';
import { applyOps } from '../ot/ot.js';
import { findMatches, nextIndex, replaceOps } from './find.js';

assert.deepEqual(findMatches('a A a', 'a'), [{ start: 0, end: 1 }, { start: 2, end: 3 }, { start: 4, end: 5 }]);
assert.equal(findMatches('a A a', 'a', true).length, 2);                // match case
assert.equal(findMatches('abc', '').length, 0);
assert.equal(findMatches('a.b a*b', 'a.b').length, 1);                   // "." is not a wildcard
assert.equal(findMatches('(x) (x)', '(x)').length, 2);
assert.equal(findMatches('😀 😀', '😀').length, 2);
assert.equal(findMatches('aaaa', 'a', false, 2).length, 2);              // cap

const m = findMatches('one two one', 'one');
assert.equal(nextIndex(m, 0), 0);
assert.equal(nextIndex(m, 1), 1);
assert.equal(nextIndex(m, 9), 0);                                        // wraps

assert.equal(applyOps('one two one', replaceOps(m, 'ONE!')), 'ONE! two ONE!');
assert.equal(applyOps('one two one', replaceOps(m, '')), ' two ');
assert.equal(applyOps('aaa', replaceOps(findMatches('aaa', 'a'), 'bb')), 'bbbbbb');

console.log('find helpers OK');
