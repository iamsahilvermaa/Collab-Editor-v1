import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { prosemirrorToYXmlFragment, yXmlFragmentToProsemirrorJSON } from 'y-prosemirror';
import * as Y from 'yjs';
import { buildExtensions } from './extensions.js';
import { appendPage } from './pageNodes.js';

const schema = getSchema(buildExtensions());
const paragraph = (text) => schema.nodes.paragraph.create(null, text ? schema.text(text) : null);
const first = paragraph('Keep this text intact.');
let state = EditorState.create({ schema, doc: schema.topNodeType.create(null, first) });
state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 6, 10)));
const after = state.apply(appendPage(state.tr));
assert.ok(after.doc.firstChild.eq(first));
assert.equal(after.doc.child(1).type.name, 'pageBreak');
assert.equal(after.doc.child(1).attrs.kind, 'page');
assert.ok(after.doc.lastChild.eq(paragraph()));
assert.equal(after.selection.from, after.doc.content.size - 1);
assert.equal(after.selection.$from.parent.type.name, 'paragraph');
state = after.apply(after.tr.insertText('Page two'));
state = state.apply(appendPage(state.tr));
assert.equal(state.doc.childCount, 5);
assert.equal(state.doc.child(2).textContent, 'Page two');

const origin = new Y.Doc();
const copy = new Y.Doc();
prosemirrorToYXmlFragment(state.doc, origin.getXmlFragment('default'));
Y.applyUpdate(copy, Y.encodeStateAsUpdate(origin));
const shared = schema.nodeFromJSON(yXmlFragmentToProsemirrorJSON(copy.getXmlFragment('default')));
assert.ok(shared.eq(state.doc), 'the same break and page text reach another Yjs document');
origin.destroy();
copy.destroy();

const trailingBreak = EditorState.create({
  schema, doc: schema.topNodeType.create(null, [first, schema.nodes.pageBreak.create()]),
});
const reopened = trailingBreak.apply(appendPage(trailingBreak.tr));
assert.deepEqual(reopened.doc.content.content.map(n => n.type.name),
  ['paragraph', 'pageBreak', 'paragraph', 'pageBreak', 'paragraph']);
console.log('manual page tests passed');

import {manualSheets,removeSheet} from './pageRanges.js';
const labels=doc=>manualSheets(doc).map(row=>row.label);
assert.deepEqual(labels(state.apply(removeSheet(state.tr,0)).doc),['Page two','']);
assert.deepEqual(labels(state.apply(removeSheet(state.tr,1)).doc),[first.textContent,'']);
assert.deepEqual(labels(state.apply(removeSheet(state.tr,2)).doc),[first.textContent,'Page two']);
assert.equal(removeSheet(state.tr,3),null);
assert.equal(removeSheet(after.apply(removeSheet(after.tr,1)).tr,0),null);
const mixed=EditorState.create({schema,doc:schema.topNodeType.create(null,[first,schema.nodes.pageBreak.create(),paragraph('delete me'),schema.nodes.pageBreak.create({kind:'section'}),paragraph('Keep')])});
const remaining=mixed.apply(removeSheet(mixed.tr,1));
assert.equal(remaining.doc.child(1).attrs.kind,'section');
assert.deepEqual(labels(remaining.doc),[first.textContent,'Keep']);
console.log('page removal tests passed');
