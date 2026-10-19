// Run: node src/docs/listing.test.mjs
import assert from 'node:assert/strict';
import { normalizeDoc, sortDocs, visibleDocs, fmtWhen, docMatches, childFolders, folderPath, folderLabel } from './listing.js';

const docs = [
  { id: 'a', title: 'Budget', description: 'Q3 numbers', role: 'OWNER', ownerName: 'Zed', starred: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-03-01T00:00:00Z' },
  { id: 'b', title: 'agenda', role: 'EDITOR', ownerName: 'Amy', starred: false, createdAt: '2026-02-01T00:00:00Z', updatedAt: '2026-04-01T00:00:00Z' },
  { id: 'c', title: '', role: 'VIEWER', ownerName: 'Bob', starred: true, createdAt: '2026-03-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z' },
];
const ids = (l) => l.map((d) => d.id).join('');

assert.equal(ids(visibleDocs(docs, { view: 'all' })), 'bac');                 // modified, newest first
assert.equal(ids(visibleDocs(docs, { sort: 'created' })), 'cba');
assert.equal(ids(visibleDocs(docs, { sort: 'name' })), 'bac');                // agenda, Budget, Untitled
assert.equal(ids(visibleDocs(docs, { sort: 'owner' })), 'bca');               // Amy, Bob, Zed
assert.equal(ids(visibleDocs(docs, { view: 'starred' })), 'ac');
assert.equal(ids(visibleDocs(docs, { view: 'mine' })), 'a');
assert.equal(ids(visibleDocs(docs, { view: 'shared' })), 'bc');
assert.equal(ids(visibleDocs(docs, { query: 'Q3' })), 'a');                   // matches description
assert.equal(ids(visibleDocs(docs, { query: 'UNTITLED' })), 'c');             // empty title shows as Untitled
assert.equal(visibleDocs(null).length, 0);

const many = Array.from({ length: 15 }, (_, i) => ({ id: String(i), title: 't', role: 'OWNER', updatedAt: new Date(2026, 0, i + 1).toISOString() }));
assert.equal(visibleDocs(many, { view: 'recent' }).length, 10);
assert.equal(visibleDocs(many, { view: 'recent' })[0].id, '14');

const before = ids(docs);
sortDocs(docs, 'name');
assert.equal(ids(docs), before);                                              // input not mutated

assert.equal(normalizeDoc({ id: 'x', access: 'EDITOR' }).role, 'EDITOR');
assert.equal(normalizeDoc({ id: 'x', role: 'OWNER', access: 'VIEWER' }).role, 'OWNER');

const now = new Date(2026, 9, 12, 20, 0);
assert.match(fmtWhen(new Date(2026, 9, 12, 15, 5).toISOString(), now), /3:05/);
assert.match(fmtWhen(new Date(2026, 8, 1).toISOString(), now), /2026/);
assert.equal(fmtWhen(null, now), '');

console.log('listing tests passed');

// Search text and folders
assert.equal(docMatches(docs[0], 'q3'), true);
assert.equal(docMatches(docs[1], 'q3'), false);
assert.equal(docMatches(docs[1], '   '), true);

const tree = [
  { id: 'f1', name: 'Work', parentId: null },
  { id: 'f2', name: 'archive', parentId: 'f1' },
  { id: 'f3', name: '2026', parentId: 'f2' },
  { id: 'f4', name: 'Personal' },
];
assert.deepEqual(childFolders(tree).map((f) => f.id), ['f4', 'f1']);          // Personal, Work (by name)
assert.deepEqual(childFolders(tree, 'f1').map((f) => f.id), ['f2']);
assert.deepEqual(childFolders(tree, 'f3'), []);
assert.deepEqual(folderPath(tree, 'f3').map((f) => f.id), ['f1', 'f2', 'f3']);
assert.equal(folderLabel(tree, 'f3'), 'Work / archive / 2026');
assert.deepEqual(folderPath(tree, null), []);
assert.deepEqual(folderPath(tree, 'missing'), []);
const loop = [{ id: 'a', name: 'A', parentId: 'b' }, { id: 'b', name: 'B', parentId: 'a' }];
assert.equal(folderPath(loop, 'a').length, 2);                                 // a cycle must not hang
console.log('listing helpers ok');
