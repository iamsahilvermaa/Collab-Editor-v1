import { useState } from 'react';
import Modal from './Modal.jsx';

// Rename a document and edit its description.
export default function DocDetailsModal({ doc, onSave, onClose }) {
  const [title, setTitle] = useState(doc.title || '');
  const [description, setDescription] = useState(doc.description || '');
  const [busy, setBusy] = useState(false);
  const changed = title.trim() !== (doc.title || '') || description.trim() !== (doc.description || '');
  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !changed) return;
    setBusy(true);
    try { await onSave(doc, { title: title.trim(), description: description.trim() }); } finally { setBusy(false); }
  };
  return (
    <Modal title="Rename and describe" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus required />
        </label>
        <label>Description
          <textarea className="desc-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this document for?" maxLength={500} rows={3} />
        </label>
        <button className="btn-primary" disabled={busy || !title.trim() || !changed}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}
