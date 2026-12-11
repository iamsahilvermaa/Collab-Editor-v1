import { useEffect, useReducer } from 'react';
import { collectNotes, collectEndnotes } from './notes.js';
import { previewBand } from './pageSetup.js';

// The notes under the page, numbered like the marks in the text. Edit one here; the mark in the text
// keeps its place. (Browsers cannot put a note at the bottom of each printed page, so notes are printed
// together at the end of the document.)
export default function NotesPanel({ editor, readOnly }) {
  const [, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    if (!editor) return undefined;
    editor.on('update', bump);
    return () => editor.off('update', bump);
  }, [editor]);
  if (!editor) return null;
  const notes = collectNotes(editor.state.doc);
  const endnotes = collectEndnotes(editor.state.doc);
  if (!notes.length && !endnotes.length) return null;

  const save = (pos, value, type) => {
    const node = editor.state.doc.nodeAt(pos);
    if (!node || node.type.name !== type || node.attrs.text === value) return;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, text: value.slice(0, 1000) }));
  };

  return (
    <section className="notes-panel" aria-label="Notes">
      {notes.length && (
        <>
          <h2>Footnotes</h2>
          <ol>
            {notes.map((n) => (
              <li key={`${n.pos}-${n.text}`}>
                {readOnly
                  ? <span>{n.text || '(empty note)'}</span>
                  : <input aria-label="Footnote text" defaultValue={n.text} maxLength={1000} placeholder="Write the footnote…" onBlur={(e) => save(n.pos, e.target.value, 'footnote')} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
              </li>
            ))}
          </ol>
        </>
      )}
      {endnotes.length && (
        <>
          <h2>Endnotes</h2>
          <ol>
            {endnotes.map((n) => (
              <li key={`${n.pos}-${n.text}`}>
                {readOnly
                  ? <span>{n.text || '(empty note)'}</span>
                  : <input aria-label="Endnote text" defaultValue={n.text} maxLength={1000} placeholder="Write the endnote…" onBlur={(e) => save(n.pos, e.target.value, 'endnote')} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

// Header or footer as it will look on the first printed page.
export function PageBand({ text, footer = false }) {
  const b = previewBand(text);
  if (!b.left && !b.center && !b.right) return null;
  return (
    <div className={`page-band ${footer ? 'page-footer' : 'page-header'}`} aria-label={footer ? 'Page footer' : 'Page header'}>
      <span className="pb-left">{b.left}</span><span className="pb-center">{b.center}</span><span className="pb-right">{b.right}</span>
    </div>
  );
}
