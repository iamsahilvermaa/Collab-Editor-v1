import assert from 'node:assert/strict';
import { bibliographyContent, citationLabel, collectBookmarks, collectCitations, collectNotes, findBibliography, formatReference, notesHtml } from './notes.js';

// A tiny stand-in for a ProseMirror document.
const node = (type, attrs = {}, size = 2) => ({ type: { name: type }, attrs, nodeSize: size });
const doc = (inline, blocks = []) => ({
  descendants(fn) { for (const [n, pos] of inline) fn(n, pos); },
  childCount: blocks.length,
  child: (i) => blocks[i],
});

// Footnotes: order and text
const notes = collectNotes(doc([[node('footnote', { text: 'First' }), 3], [node('text'), 5], [node('footnote', { text: 'Second <b>' }), 9]]));
assert.deepEqual(notes, [{ pos: 3, text: 'First' }, { pos: 9, text: 'Second <b>' }]);
assert.equal(notesHtml([]), '');
assert.equal(notesHtml(notes), '<section class="notes"><h2>Notes</h2><ol><li>First</li><li>Second &lt;b&gt;</li></ol></section>');

// Citation text
assert.equal(citationLabel({ author: 'Smith, John', year: '2020' }), '(Smith, 2020)');
assert.equal(citationLabel({ author: 'WHO', year: '' }), '(WHO)');
assert.equal(formatReference({ author: 'Smith, J.', year: '2020', title: 'A study.', source: 'Journal of Tests' }), 'Smith, J. (2020). A study. Journal of Tests.');
assert.equal(formatReference({ author: 'Lee', year: '', title: '', source: '' }), 'Lee.');
assert.equal(formatReference({ author: 'Lee', year: '2001', title: 'Notes', source: 'https://x.org/a' }), 'Lee (2001). Notes. https://x.org/a.');

// The same source cited twice is listed once, sorted by surname
const cite = (a, y, t) => [node('citation', { author: a, year: y, title: t, source: '' }), 1];
const refs = collectCitations(doc([cite('Zed, A', '2019', 'Z'), cite('Adams, B', '2021', 'A'), cite('Zed, A', '2019', 'Z')]));
assert.equal(refs.length, 2);
assert.equal(refs[0].author, 'Adams, B');
const content = bibliographyContent(refs);
assert.equal(content.length, 3);
assert.equal(content[0].attrs.docStyle, 'bibtitle');
assert.equal(content[1].attrs.docStyle, 'bib');
assert.equal(content[1].content[0].text, 'Adams, B (2021). A.');

// Collect bookmarks
const bookmarks = collectBookmarks(doc([[node('bookmark', { name: 'first' }), 2], [node('text'), 5], [node('bookmark', { name: 'second' }), 9]]));
assert.deepEqual(bookmarks, [{ name: 'first' }, { name: 'second' }]);

// Finding an earlier reference list
const p = (style, size) => node('paragraph', { docStyle: style }, size);
assert.equal(findBibliography(doc([], [p(null, 10), p(null, 8)])), null);
assert.deepEqual(findBibliography(doc([], [p(null, 10), p('bibtitle', 12), p('bib', 20), p('bib', 18), p(null, 6)])), { from: 10, to: 60 });
assert.deepEqual(findBibliography(doc([], [p('bibtitle', 12)])), { from: 0, to: 12 });
console.log('notes tests passed');
