import assert from 'node:assert/strict';
import { clearLegacyDrafts } from './legacyDrafts.js';

const fake = (init) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => m.delete(k), has: (k) => m.has(k) };
};

const s = fake({
  'collab.draft.u1.d1.tab': '{}', 'collab.draft.u1.d1.tab.beat': '1', 'collab.draft.u2.d9.x': '{}',
  'collab.token': 'keep', 'collab.sidebar': 'collapsed', 'other': 'keep',
});
assert.equal(clearLegacyDrafts(s), 3, 'drafts and their beat keys are removed');
assert.ok(s.has('collab.token') && s.has('collab.sidebar') && s.has('other'), 'nothing else is touched');
assert.equal(clearLegacyDrafts(s), 0, 'second run finds nothing');
assert.equal(clearLegacyDrafts(null), 0, 'no storage (private mode) is fine');
console.log('legacy drafts tests passed');
