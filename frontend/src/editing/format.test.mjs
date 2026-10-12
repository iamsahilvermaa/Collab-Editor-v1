// Unit tests for the toolbar formatting helpers.
// Run: node src/editing/format.test.mjs
import assert from 'node:assert/strict';
import { ACTIONS, applyFormat, counts, headingAt, headingsIn, insertImage, linkAt, sampleFormat, unlink } from './format.js';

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
eq(run('toc', '# One\n\n## Two\n', 0, 0), '## Contents\n- One\n  - Two\n# One\n\n## Two\n', 26);
assert.deepEqual(headingsIn('# A\ntext\n## B').map((h) => h.title), ['A', 'B']);

const img = insertImage('x', 1, 1, { url: 'https://example.com/p.png', alt: 'cat', caption: 'A cat', width: '50%', align: 'center' });
assert.ok(img.text.includes('alt="cat"') && img.text.includes('width:50%') && img.text.includes('*A cat*'));
assert.equal(insertImage('x', 1, 1, { url: 'javascript:alert(1)' }).text, 'x');

assert.deepEqual(linkAt('[docs](https://a)', 3), { from: 0, to: 17, label: 'docs', url: 'https://a' });
eq(unlink('see [docs](https://a) now', 6, 6), 'see docs now', 4, 8);

assert.deepEqual(counts('Hello world.\n\nNext paragraph here.'), { words: 5, chars: 34, paragraphs: 2, minutes: 1 });
assert.deepEqual(counts(''), { words: 0, chars: 0, paragraphs: 0, minutes: 0 });

console.log('format helpers OK');
