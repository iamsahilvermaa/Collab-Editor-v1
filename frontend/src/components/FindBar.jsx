import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

// Find (and replace) bar shown above the page. All state lives in Editor.jsx.
export default function FindBar({ find, total, current, canEdit, onChange, onNext, onPrev, onReplace, onReplaceAll, onClose }) {
  const inputRef = useRef(null);

  // Focus the search box when the bar opens, and again when Ctrl+F / Ctrl+H is pressed.
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [find.focus]);

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (e.shiftKey) onPrev(); else onNext(); }
  };

  const status = !find.query ? '' : total === 0 ? 'No results' : `${current + 1} of ${total}`;

  return (
    <div className="findbar" role="search" aria-label="Find and replace">
      <div className="fb-row">
        <span className="fb-icon"><Search size={15} /></span>
        <input
          ref={inputRef}
          className="fb-input"
          placeholder="Find in document"
          aria-label="Find"
          value={find.query}
          onChange={(e) => onChange({ query: e.target.value })}
          onKeyDown={onKey}
        />
        <span className="fb-count" aria-live="polite">{status}</span>
        <button type="button" className="bare-icon" onClick={onPrev} disabled={!total} aria-label="Previous match" title="Previous (Shift+Enter)"><ChevronUp size={15} /></button>
        <button type="button" className="bare-icon" onClick={onNext} disabled={!total} aria-label="Next match" title="Next (Enter)"><ChevronDown size={15} /></button>
        <label className="fb-check" title="Match upper/lower case">
          <input type="checkbox" checked={find.matchCase} onChange={(e) => onChange({ matchCase: e.target.checked })} /> Aa
        </label>
        <button type="button" className={`chip ${find.showReplace ? 'on' : ''}`} onClick={() => onChange({ showReplace: !find.showReplace })} aria-expanded={find.showReplace}>Replace</button>
        <button type="button" className="bare-icon" onClick={onClose} aria-label="Close find" title="Close (Esc)"><X size={15} /></button>
      </div>
      {find.showReplace && (
        <div className="fb-row">
          <span className="fb-icon" />
          <input
            className="fb-input"
            placeholder="Replace with"
            aria-label="Replace with"
            value={find.replace}
            onChange={(e) => onChange({ replace: e.target.value })}
            onKeyDown={onKey}
          />
          <button type="button" className="chip" onClick={onReplace} disabled={!canEdit || !total}>Replace</button>
          <button type="button" className="chip" onClick={onReplaceAll} disabled={!canEdit || !total}>Replace all</button>
        </div>
      )}
    </div>
  );
}
