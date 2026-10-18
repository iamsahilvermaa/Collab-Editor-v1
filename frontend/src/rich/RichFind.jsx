import { useEffect, useReducer, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { findMatches } from './find.js';

// Find and replace for the rich page. Floats at the top right of the page, like a small card.
export default function RichFind({ editor, canEdit, withReplace, onClose }) {
  const [term, setTerm] = useState('');
  const [rep, setRep] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [showReplace, setShowReplace] = useState(!!withReplace);
  const [, bump] = useReducer((n) => n + 1, 0);
  const input = useRef(null);

  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  useEffect(() => {
    editor.on('transaction', bump);
    return () => editor.off('transaction', bump);
  }, [editor]);
  useEffect(() => { editor.commands.setSearch(term, matchCase); }, [editor, term, matchCase]);
  useEffect(() => () => { editor.commands.setSearch('', false); }, [editor]);

  const hits = term ? findMatches(editor.state.doc, term, matchCase) : [];
  const cur = editor.storage.search.current;
  const label = !term ? '' : hits.length === 0 ? 'No matches' : cur >= 0 && cur < hits.length ? `${cur + 1} of ${hits.length}` : `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`;

  const step = (dir) => editor.commands.findStep(dir);
  const replaceOne = () => {
    if (editor.storage.search.current < 0) { step(1); return; } // first press selects the match, like a word processor
    editor.chain().replaceCurrent(rep).findStep(1).run();
  };

  return (
    <div className="rfind" role="search" aria-label="Find and replace">
      <div className="rfind-row">
        <input
          ref={input}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Find"
          aria-label="Find"
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
            if (e.key === 'Escape') { e.preventDefault(); onClose(); }
          }}
        />
        <span className="rfind-count" aria-live="polite">{label}</span>
        <button type="button" className={`rf ${matchCase ? 'on' : ''}`} title="Match case" aria-pressed={matchCase} onClick={() => setMatchCase(!matchCase)}>Aa</button>
        <button type="button" className="rf" title="Previous (Shift+Enter)" aria-label="Previous match" disabled={!hits.length} onClick={() => step(-1)}><ChevronUp size={15} /></button>
        <button type="button" className="rf" title="Next (Enter)" aria-label="Next match" disabled={!hits.length} onClick={() => step(1)}><ChevronDown size={15} /></button>
        <button type="button" className="rf" title="Close (Esc)" aria-label="Close find" onClick={onClose}><X size={15} /></button>
      </div>
      {showReplace && canEdit ? (
        <div className="rfind-row">
          <input
            value={rep}
            onChange={(e) => setRep(e.target.value)}
            placeholder="Replace with"
            aria-label="Replace with"
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); replaceOne(); }
              if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }}
          />
          <button type="button" className="rf wide" disabled={!hits.length} onClick={replaceOne}>Replace</button>
          <button type="button" className="rf wide" disabled={!hits.length} onClick={() => editor.commands.replaceAll(rep)}>All</button>
        </div>
      ) : (
        canEdit && <button type="button" className="rfind-toggle" onClick={() => setShowReplace(true)}>Replace…</button>
      )}
    </div>
  );
}
