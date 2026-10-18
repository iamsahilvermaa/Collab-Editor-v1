// Unit tests for the toolbar formatting helpers.
// Run: node src/editing/format.test.mjs
import assert from 'node:assert/strict';
import {
  ACTIONS, applyFormat, bookmark, bookmarksIn, counts, hasToc, headingAt, headingsIn, insertImage, linkAt, linkInfoAt,
  safeHref, sampleFormat, setLink, unlink, updateToc,
} from './format.js';

const run = (name, text, s, e) => ACTIONS[name](text, s, e);
const eq = (got, text, start, end = start) => assert.deepEqual(got, { text, start, end });

// Bold / italic
eq(run('bold', 'hello world', 0, 5), '**hello** world', 2, 7);
eq(run('bold', '**hello** world', 2, 7), 'hello world', 0, 5);          // toggle off (markers outside)
eq(run('bold', '**hello** world', 0, 9), 'hello world', 0, 5);          // toggle off (markers inside)
eq(run('bold', 'ab', 1, 1), 'a**text**b', 3, 7);                         // empty selection -> placeholder
eq(run('italic', 'hi', 0, 2), '_hi_', 1, 3);
eq(run('strike', 'hi', 0, 2), '~~hi~~', 2, 4);
eq(run('code', 'x', 0, 1), '`x`', 1, 2);

// Lists and quote work on whole lines
eq(run('bullets', 'a\nb\nc', 0, 5), '- a\n- b\n- c', 0, 11);
eq(run('bullets', '- a\n- b', 0, 7), 'a\nb', 0, 3);                      // toggle off
eq(run('numbers', 'a\nb', 0, 3), '1. a\n2. b', 0, 9);
eq(run('numbers', '1. a\n2. b', 0, 9), 'a\nb', 0, 3);
eq(run('numbers', 'a\n\nb', 0, 4), '1. a\n\n2. b', 0, 10);               // blank line is skipped
eq(run('quote', 'a\nb', 2, 3), 'a\n> b', 2, 5);                          // only the touched line
eq(run('bullets', 'one\ntwo\n', 0, 4), '- one\ntwo\n', 0, 5);            // selection ending after newline

// Headings
eq(run('h1', 'Title', 2, 2), '# Title', 0, 7);
eq(run('h2', '# Title', 0, 0), '## Title', 0, 8);
eq(run('h0', '### Title', 0, 0), 'Title', 0, 5);
assert.equal(headingAt('a\n## b', 4), 2);
assert.equal(headingAt('plain', 2), 0);
assert.equal(headingAt('###### six', 0), 6);
eq(run('h6', 'Title', 0, 0), '###### Title', 0, 12);
eq(run('docTitle', 'Hello', 0, 0), '# Hello', 0, 7);
eq(run('subtitle', 'Hello', 0, 0), '## Hello', 0, 8);

// Case
eq(run('upper', 'hello world', 0, 5), 'HELLO world', 0, 5);
eq(run('upper', 'hello world', 8, 8), 'hello WORLD', 6, 11);            // caret in a word
eq(run('title', 'hELLO wORLD', 0, 11), 'Hello World', 0, 11);
eq(run('lower', 'ABC', 0, 3), 'abc', 0, 3);
eq(run('upper', 'a  b', 2, 2), 'a  b', 2, 2);                          // caret between spaces: nothing to do
eq(run('upper', 'straße', 0, 6), 'STRASSE', 0, 7);                       // length can change

// Insert helpers
eq(run('link', 'see docs', 4, 8), 'see [docs](https://)', 11, 19);
eq(run('link', '', 0, 0), '[link text](https://)', 12, 20);
eq(run('rule', 'ab', 1, 1), 'a\n---\nb', 6);
eq(run('rule', 'ab\n', 3, 3), 'ab\n---\n', 7);
const d = run('date', 'on ', 3, 3);
assert.ok(d.text.length > 3 && d.start === d.text.length);

// Clear formatting
eq(run('clear', '## **Hi** _there_', 0, 17), 'Hi there', 0, 8);
eq(run('clear', '- item', 2, 2), 'item', 0, 4);                          // caret only -> current line

// Emoji (surrogate pairs) stay intact
eq(run('bold', '😀 x', 0, 2), '**😀** x', 2, 4);

// --- new helpers ---
eq(run('underline', 'hi', 0, 2), '<u>hi</u>', 3, 5);
eq(run('underline', '<u>hi</u>', 3, 5), 'hi', 0, 2);
eq(run('highlight', 'hi', 0, 2), '==hi==', 2, 4);
eq(run('superscript', '2', 0, 1), '<sup>2</sup>', 5, 6);
eq(run('subscript', '2', 0, 1), '<sub>2</sub>', 5, 6);

// checklist, and switching list types instead of stacking marks
eq(run('checklist', 'a\nb', 0, 3), '- [ ] a\n- [ ] b', 0, 15);
eq(run('checklist', '- [ ] a', 0, 7), 'a', 0, 1);
eq(run('bullets', '- [ ] a', 0, 7), '- a', 0, 3);                      // checklist -> bullet
eq(run('numbers', '- a\n- b', 0, 7), '1. a\n2. b', 0, 9);               // bullet -> numbers
eq(run('bullets', '  a', 0, 3), '  - a', 0, 5);                         // indentation is kept

// indent / outdent
eq(run('indent', 'a\n\nb', 0, 4), '    a\n\n    b', 0, 12);
eq(run('outdent', '    a\n  b\nc', 0, 12), 'a\nb\nc', 0, 5);

// case: sentence / toggle
eq(run('sentence', 'hELLO wORLD. tHIS IS IT', 0, 23), 'Hello world. This is it', 0, 23);
eq(run('sentence', 'abc. def', 2, 2), 'Abc. Def', 0, 8);               // caret only -> current line
eq(run('toggleCase', 'aBc', 0, 3), 'AbC', 0, 3);

// sort / spaces (nothing selected = whole document)
eq(run('sortAsc', 'b\nc\na', 0, 0), 'a\nb\nc', 0, 5);
eq(run('sortDesc', 'b\nc\na', 0, 5), 'c\nb\na', 0, 5);
eq(run('sortAsc', 'x\nb\na\ny', 2, 5), 'x\na\nb\ny', 2, 5);          // only the selected lines
eq(run('sortAsc', 'item 10\nitem 2', 0, 0), 'item 2\nitem 10', 0, 14);  // natural number order
eq(run('spaces', 'a   b  c  ', 0, 0), 'a b c', 0, 5);

// table, time, symbol
const tb = run('table', 'x', 1, 1);
assert.ok(tb.text.startsWith('x\n| Column 1 |') && tb.text.slice(tb.start, tb.end) === 'Column 1');
assert.ok(run('time', '', 0, 0).text.length > 0);
eq(ACTIONS.symbol('ab', 1, 1, '©'), 'a©b', 2);

// clear formatting also handles the new marks
eq(run('clear', '- [ ] <u>a</u> ==b==', 0, 20), 'a b', 0, 3);

// Format painter
const sampled = sampleFormat('**hello** world', 2, 7);
assert.deepEqual(sampled.marks, ['bold']);
eq(applyFormat('plain word', 0, 5, sampled), '**plain** word', 2, 7);
eq(run('codeblock', 'a', 0, 1), '```\na\n```\n', 4, 5);
eq(run('toc', '# One\n\n## Two\n', 0, 0), '## Contents\n- [One](#one)\n  - [Two](#two)\n# One\n\n## Two\n', 42);
assert.deepEqual(headingsIn('# A\ntext\n## B').map((h) => h.title), ['A', 'B']);

const img = insertImage('x', 1, 1, { url: 'https://example.com/p.png', alt: 'cat', caption: 'A cat', width: '50%', align: 'center' });
assert.ok(img.text.includes('alt="cat"') && img.text.includes('width:50%') && img.text.includes('*A cat*'));
assert.equal(insertImage('x', 1, 1, { url: 'javascript:alert(1)' }).text, 'x');

assert.deepEqual(linkAt('[docs](https://a)', 3), { from: 0, to: 17, label: 'docs', url: 'https://a' });
eq(unlink('see [docs](https://a) now', 6, 6), 'see docs now', 4, 8);

assert.deepEqual(counts('Hello world.\n\nNext paragraph here.'), { words: 5, chars: 32, paragraphs: 2, minutes: 1 });
assert.deepEqual(counts(''), { words: 0, chars: 0, paragraphs: 0, minutes: 0 });


// ---- Word count ignores markup ----
assert.deepEqual(counts('# Title\n\n- one two\n- three **four**\n'), { words: 5, chars: 22, paragraphs: 2, minutes: 1 });
assert.equal(counts('![x](http://a/b.png) <u>hi</u> [site](https://a.com)').words, 2);
assert.equal(counts('```\n```\n---\n').words, 0);
assert.equal(counts('word '.repeat(450)).minutes, 2);

// ---- Table of contents: links, update, no duplicates ----
const doc = '# Intro\n\n## Intro\n\n### Deep **dive**\n';
const withToc = ACTIONS.toc(doc, 0, 0).text;
assert.ok(withToc.startsWith('## Contents\n- [Intro](#intro)\n  - [Intro](#intro-2)\n    - [Deep dive](#deep-dive)\n'));
assert.ok(hasToc(withToc) && !hasToc(doc));
assert.equal(ACTIONS.toc(withToc, 0, 0).text, withToc);                       // inserting again refreshes, never duplicates
const edited = withToc.replace('### Deep **dive**', '### Deeper\n## Added');
const refreshed = updateToc(edited, 0).text;
assert.ok(refreshed.includes('[Deeper](#deeper)') && refreshed.includes('[Added](#added)') && !refreshed.includes('deep-dive'));
assert.equal((refreshed.match(/## Contents/g) || []).length, 1);
assert.equal(updateToc('# A\n', 0).text, '# A\n');                          // no TOC -> unchanged
assert.ok(ACTIONS.toc('no headings', 0, 0).text.includes('_No headings yet._'));
// a bullet list right under the TOC is not swallowed by an update
const keep = updateToc('## Contents\n- [A](#a)\n- my own bullet\n# A\n', 0).text;
assert.ok(keep.includes('- my own bullet'));
// headings inside code blocks are ignored
assert.deepEqual(headingsIn('```\n# no\n```\n# yes').map((h) => h.title), ['yes']);
// caret survives a refresh
const stale = '## Contents\n- [A](#a)\n# A\n## B\nend';
const moved = updateToc(stale, stale.indexOf('end'), stale.indexOf('end'));
assert.equal(moved.text.slice(moved.start), 'end');

// ---- Restart / continue numbering ----
const nums = (t, s = 0, e = s) => ACTIONS.restartNumbering(t, s, e).text;
assert.equal(nums('1. a\n2. b\n3. c\n4. d\n', 8), '1. a\n1. b\n2. c\n3. d\n');       // restart from the item under the caret
assert.equal(nums('5. a\n6. b\n', 0), '1. a\n2. b\n');
assert.equal(nums('plain\n', 0), 'plain\n');                                      // not a list: unchanged
assert.equal(nums('3. a\n4. b\n   9. x\n   9. y\n5. c\n', 0), '1. a\n2. b\n   1. x\n   2. y\n3. c\n');   // nested levels renumber too
assert.equal(nums('1. a\n- bullet\n2. b\n', 0), '1. a\n- bullet\n2. b\n');
const cont = (t, s) => ACTIONS.continueNumbering(t, s, s).text;
assert.equal(cont('1. a\n2. b\n\ntext\n\n1. c\n2. d\n', 17), '1. a\n2. b\n\ntext\n\n3. c\n4. d\n');
assert.equal(cont('1. a\n2. b\n', 0), '1. a\n2. b\n');                           // first list: stays 1.
assert.equal(cont('1. a\n   1. x\n2. b\n   1. y\n', 15), '1. a\n   1. x\n2. b\n   1. y\n');   // a nested list never continues another parent's
assert.equal(cont('1. a\n   1. x\n   2. y\n\n   1. z\n', 22), '1. a\n   1. x\n   2. y\n\n   3. z\n'); // ...but does continue within the same parent
eq(ACTIONS.restartNumbering('9. a\n10. b\n', 0, 0), '1. a\n2. b\n', 0, 9);       // digit count changes: selection covers the list

// ---- Links ----
assert.equal(safeHref('javascript:alert(1)'), '');
assert.equal(safeHref('JaVaScRiPt:alert(1)'), '');
assert.equal(safeHref('data:text/html,x'), '');
assert.equal(safeHref('//evil.com'), '');
assert.equal(safeHref('example.com/a'), 'https://example.com/a');
assert.equal(safeHref('mailto:a@b.co'), 'mailto:a@b.co');
assert.equal(safeHref('#intro'), '#intro');
assert.equal(safeHref('not a url'), '');
assert.deepEqual(linkInfoAt('see [docs](https://a) now', 6, 6), { existing: true, label: 'docs', url: 'https://a' });
assert.deepEqual(linkInfoAt('see docs now', 4, 8), { existing: false, label: 'docs', url: '' });
eq(setLink('see docs now', 4, 8, '', 'example.com'), 'see [docs](https://example.com) now', 31);
eq(setLink('see [docs](https://a) now', 6, 6, 'Docs', 'https://b'), 'see [Docs](https://b) now', 21);   // edit in place
eq(setLink('abc', 1, 1, 'X', 'https://a.com', { fresh: true }), 'a[X](https://a.com)bc', 19);
assert.equal(setLink('x', 0, 1, 'a', 'javascript:alert(1)').text, 'x');
assert.equal(setLink('', 0, 0, 'we]ird [x]', 'https://a.com/(x)').text, '[we ird x](https://a.com/(x%29)');
assert.equal(setLink('', 0, 0, '', 'https://a.com').text, '[https://a.com](https://a.com)');
// removing a link keeps its text; round-trip with unlink
assert.equal(unlink(setLink('hello', 0, 5, '', 'https://a.com').text, 2, 2).text, 'hello');

// ---- Bookmarks ----
eq(bookmark('hello', 2, 4, 'my mark'), 'he<a id="my-mark"></a>llo', 22, 24);
assert.equal(bookmark('# Title', 0, 0, 'top').text, '# <a id="top"></a>Title');          // never breaks the heading prefix
assert.equal(bookmark('- item', 0, 0, 'x').text, '- <a id="x"></a>item');
assert.equal(bookmark('x', 0, 0, '!!!').text, 'x');                                  // invalid name
const bm = bookmark('hello', 0, 0, 'a').text;
assert.equal(bookmark(bm, 3, 3, 'a').text, bm);                                       // names are unique
assert.deepEqual(bookmarksIn(`${bm} and <a id="b-2"></a>`).map((b) => b.name), ['a', 'b-2']);

console.log('format helpers OK');
