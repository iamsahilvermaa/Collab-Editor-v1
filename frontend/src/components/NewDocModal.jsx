import { useState } from 'react';
import Modal from './Modal.jsx';

export default function NewDocModal({ onCreate, onClose }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try { await onCreate(title.trim(), description.trim()); } finally { setBusy(false); }
  };
  return (
    <Modal title="New document" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Project planning" maxLength={200} autoFocus required />
        </label>
        <label>Description <span className="muted">(optional)</span>
          <textarea className="desc-input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this document for?" maxLength={500} rows={3} />
        </label>
        <button className="btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create document'}</button>
      </form>
    </Modal>
  );
}
