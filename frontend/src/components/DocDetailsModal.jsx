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
    <Modal title="Rename and describe" eyebrow="Document details" subtitle="Everyone with access sees the new name right away." onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field-label">Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus required />
        </label>
        <label className="field-label">Description
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this document for?" maxLength={500} rows={3} />
        </label>
        <div className="modal-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn" disabled={busy || !title.trim() || !changed}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
