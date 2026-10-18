// Run: node src/rich/find.test.mjs   (the plain-string part; the ProseMirror plugin needs the browser build)
import assert from 'node:assert/strict';

import { matchesInString } from './findcore.js';
assert.deepEqual(matchesInString('Aa aA', 'aa'), [{ index: 0, length: 2 }, { index: 3, length: 2 }]);
assert.deepEqual(matchesInString('Aa aA', 'aa', true), []);
assert.deepEqual(matchesInString('aaaa', 'aa'), [{ index: 0, length: 2 }, { index: 2, length: 2 }]);
assert.deepEqual(matchesInString('abc', ''), []);
console.log('rich find OK');
