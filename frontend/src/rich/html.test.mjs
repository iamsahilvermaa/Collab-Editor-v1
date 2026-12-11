// Tests for the parts of rich/html.js that need no browser.
// Run: node src/rich/html.test.mjs
import assert from 'node:assert/strict';
import { cleanHtml, filterStyle, headingsFromHtml, looksLikeHtml, toEditorHtml } from './html.js';

// Editor output is recognised, old Markdown is not
for (const html of ['<p>hi</p>', '<h1>T</h1><p>x</p>', '<ul><li><p>a</p></li></ul>', '<table><tbody></tbody></table>', '<blockquote><p>q</p></blockquote>', '<hr>', '<img src="a.png" alt="">', '\n<p></p>']) {
  assert.ok(looksLikeHtml(html), html);
}
for (const md of ['# Title', 'plain **bold** text', '- a\n- b', '| a | b |\n| - | - |', '<img src="a.png" alt="" />\ntext', '<u>underlined</u> start', '', 'text <p>']) {
  assert.ok(!looksLikeHtml(md), md);
}

// Markdown converts to editor-shaped HTML
assert.equal(toEditorHtml(''), '<p></p>');
assert.equal(toEditorHtml('<p>keep</p>'), '<p>keep</p>');
const h = toEditorHtml('# Title\n\n**bold** and _it_\n\n- [x] done\n- [ ] todo\n\n1. one\n2. two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
assert.ok(h.includes('<h1 id="title">Title</h1>'));
assert.ok(h.includes('<strong>bold</strong>') && h.includes('<em>it</em>'));
assert.ok(h.includes('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done</p></li><li data-type="taskItem" data-checked="false"><p>todo</p></li></ul>'));
assert.ok(h.includes('<ol><li><p>one</p></li><li><p>two</p></li></ol>'));
assert.ok(h.includes('<table>') && h.includes('<th>A</th>'));
// mixed task / plain items are split into separate lists
const mixed = toEditorHtml('- [ ] a\n- plain');
assert.ok(mixed.includes('<ul data-type="taskList">') && mixed.includes('<ul><li><p>plain</p></li></ul>'));
// toolbar images keep their size and alignment as data attributes
const img = toEditorHtml('<img src="https://e.com/p.png" alt="cat" style="max-width:100%;width:50%;float:left;margin:0 1em 0.6em 0;" />');
assert.ok(img.includes('data-width="50%"') && img.includes('data-align="wrapLeft"'), img);

// Inline style allow-list
assert.equal(filterStyle('color:red;font-size:18px'), 'color:red;font-size:18px');
assert.equal(filterStyle('position:fixed;inset:0;color:red'), 'color:red');
assert.equal(filterStyle('background-color:url(javascript:alert(1))'), '');
assert.equal(filterStyle('width:expression(alert(1));margin-left:2em'), 'margin-left:2em');
assert.equal(filterStyle('color:red;;nonsense;float:left'), 'color:red;float:left');

// The cleaner and heading extractor use DOMParser, so they only run where a DOM exists (a browser).
if (typeof DOMParser !== 'undefined' && typeof document !== 'undefined') {
  // HTML cleaner preserves id and data-bookmark on bookmark anchors
  const bookmarkHtml = '<a id="section1" data-bookmark="section1"></a>';
  assert.equal(cleanHtml(bookmarkHtml), bookmarkHtml);

  // Headings use real IDs from the document, not empty slugs
  const headingHtml = '<h2 id="section-title">Section Title</h2>';
  const headings = headingsFromHtml(headingHtml);
  assert.deepEqual(headings, [{ level: 2, title: 'Section Title', pos: 0, line: 0, slug: 'section-title' }]);
}

console.log('rich html helpers OK');
