import { useState } from 'react';
import Modal from './Modal.jsx';
import { cleanBookmarkName, safeHref } from '../editing/format.js';

// One dialog for two jobs:
//  mode "link":     insert a link, or edit/remove the link under the caret. The address can be a web
//                   address, an email, or a heading / bookmark in this document.
//  mode "bookmark": drop an invisible anchor at the caret that links can point to.
// It only collects values; Editor.jsx applies them to the text.
export default function LinkModal({ mode, initial, headings, bookmarks, onApply, onRemove, onClose }) {
  const [label, setLabel] = useState(initial?.label || '');
  const [url, setUrl] = useState(initial?.url || '');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const submitLink = (e) => {
    e.preventDefault();
    const typed = url.trim();
    if (!safeHref(typed)) {
      setError('Enter a web address (https://…), an email (mailto:…), or pick a place in this document.');
      return;
    }
    onApply({ label, url: typed });
  };

  const submitBookmark = (e) => {
    e.preventDefault();
    const id = cleanBookmarkName(name);
    if (!id) {
      setError('Use letters, numbers, - or _ for the bookmark name.');
      return;
    }
    if (bookmarks.some((b) => b.name === id)) {
      setError('A bookmark with that name already exists. Pick another name.');
      return;
    }
    onApply({ name: id });
  };

  if (mode === 'bookmark') {
    return (
      <Modal title="Add bookmark" subtitle="A bookmark marks this spot so a link can jump back to it." onClose={onClose}>
        <form className="stack" onSubmit={submitBookmark}>
          <label>
            Bookmark name
            <input autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="e.g. pricing-table" maxLength={60} />
          </label>
          {bookmarks.length > 0 && (
            <p className="muted small">Existing bookmarks: {bookmarks.map((b) => b.name).join(', ')}</p>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn-primary" disabled={!name.trim()}>Add bookmark</button>
        </form>
      </Modal>
    );
  }

  return (
    <Modal title={initial?.existing ? 'Edit link' : 'Insert link'} onClose={onClose}>
      <form className="stack" onSubmit={submitLink}>
        <label>
          Text to display
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Link text" />
        </label>
        <label>
          Address
          <input autoFocus value={url} onChange={(e) => { setUrl(e.target.value); setError(''); }} placeholder="https://example.com" />
        </label>
        {(headings.length > 0 || bookmarks.length > 0) && (
          <label>
            Or link to a place in this document
            <select
              className="tool-select wide-select"
              value=""
              onChange={(e) => { if (e.target.value) { setUrl(e.target.value); setError(''); } }}
            >
              <option value="">Choose…</option>
              {headings.length > 0 && (
                <optgroup label="Headings">
                  {headings.map((h) => <option key={`h-${h.slug}`} value={`#${h.slug}`}>{`${'  '.repeat(h.level - 1)}${h.title}`}</option>)}
                </optgroup>
              )}
              {bookmarks.length > 0 && (
                <optgroup label="Bookmarks">
                  {bookmarks.map((b) => <option key={`b-${b.name}`} value={`#${b.name}`}>{b.name}</option>)}
                </optgroup>
              )}
            </select>
          </label>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="row-actions">
          <button className="btn-primary" disabled={!url.trim()}>{initial?.existing ? 'Update link' : 'Insert link'}</button>
          {initial?.existing && <button type="button" className="chip" onClick={onRemove}>Remove link</button>}
        </div>
      </form>
    </Modal>
  );
}
