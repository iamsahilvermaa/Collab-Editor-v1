// Footnotes (shown as notes at the end of the page), citations and the reference list.
// Pure helpers over a ProseMirror document, so they are tested in Node with a tiny fake (notes.test.mjs).

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- footnotes -------------------------------------------------------------------------------------
export function collectNotes(doc) {
  const out = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'footnote') out.push({ pos, text: node.attrs.text || '' });
    return true;
  });
  return out;
}

export function collectEndnotes(doc) {
  const out = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'endnote') out.push({ pos, text: node.attrs.text || '' });
    return true;
  });
  return out;
}

/** Collect all bookmarks in the document. */
export function collectBookmarks(doc) {
  const out = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'bookmark') out.push({ name: node.attrs.name || '' });
    return true;
  });
  return out;
}

/** The notes as HTML for the printout (same order as the numbers in the text). */
export function notesHtml(notes) {
  if (!notes.length) return '';
  return `<section class="notes"><h2>Notes</h2><ol>${notes.map((n) => `<li>${esc(n.text)}</li>`).join('')}</ol></section>`;
}

/** The endnotes as HTML for the end of the document. */
export function endnotesHtml(notes) {
  if (!notes.length) return '';
  return `<section class="endnotes"><h2>Endnotes</h2><ol>${notes.map((n) => `<li>${esc(n.text)}</li>`).join('')}</ol></section>`;
}

// ---- citations ---------------------------------------------------------------------------------------
const surname = (author) => String(author || '').split(',')[0].trim() || 'Unknown';

/** "(Smith, 2020)": what is shown in the text. */
export function citationLabel(c) {
  return `(${surname(c.author)}${c.year ? `, ${c.year}` : ''})`;
}

const stop = (t) => String(t).trim().replace(/[.]+$/, '');

/** "Smith, J. (2020). Title. Source." */
export function formatReference(c) {
  const author = String(c.author || '').trim() || 'Unknown';
  let s = /\.$/.test(author) ? author : `${author}.`;
  if (c.year) s = `${stop(author)}${/\.$/.test(author) ? '.' : ''} (${c.year}).`;
  if (c.title && String(c.title).trim()) s += ` ${stop(c.title)}.`;
  if (c.source && String(c.source).trim()) s += ` ${stop(c.source)}.`;
  return s;
}

export function collectCitations(doc) {
  const seen = new Map();
  doc.descendants((node) => {
    if (node.type.name === 'citation') {
      const c = { author: node.attrs.author || '', year: node.attrs.year || '', title: node.attrs.title || '', source: node.attrs.source || '' };
      const key = `${c.author}|${c.year}|${c.title}`.toLowerCase();
      if (!seen.has(key)) seen.set(key, c);
    }
    return true;
  });
  return [...seen.values()].sort((a, b) => surname(a.author).localeCompare(surname(b.author)) || String(a.year).localeCompare(String(b.year)));
}

/** Content for insertContent: a "References" title and one hanging-indent paragraph per source. */
export function bibliographyContent(refs) {
  return [
    { type: 'paragraph', attrs: { docStyle: 'bibtitle' }, content: [{ type: 'text', text: 'References' }] },
    ...refs.map((c) => ({ type: 'paragraph', attrs: { docStyle: 'bib' }, content: [{ type: 'text', text: formatReference(c) }] })),
  ];
}

/** Where an earlier reference list is: the "References" paragraph and the paragraphs right after it. */
export function findBibliography(doc) {
  let from = null;
  let to = null;
  let offset = 0;
  for (let i = 0; i < doc.childCount; i += 1) {
    const node = doc.child(i);
    const style = node.type.name === 'paragraph' ? node.attrs.docStyle : null;
    if (from === null && style === 'bibtitle') { from = offset; to = offset + node.nodeSize; }
    else if (from !== null && style === 'bib') to = offset + node.nodeSize;
    else if (from !== null) break;
    offset += node.nodeSize;
  }
  return from === null ? null : { from, to };
}

/** Insert the reference list, or refresh the one that is already there. Returns 'none' | 'inserted' | 'updated'. */
export function insertOrUpdateBibliography(editor) {
  const refs = collectCitations(editor.state.doc);
  if (!refs.length) return 'none';
  const content = bibliographyContent(refs);
  const range = findBibliography(editor.state.doc);
  if (range) {
    editor.chain().focus().insertContentAt(range, content).run();
    return 'updated';
  }
  const $to = editor.state.selection.$to;
  const at = $to.depth >= 1 ? $to.after(1) : editor.state.doc.content.size;
  editor.chain().focus().insertContentAt(at, content).run();
  return 'inserted';
}
