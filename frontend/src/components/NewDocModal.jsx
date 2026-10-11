import { useState } from 'react';
import Modal from './Modal.jsx';

export default function NewDocModal({ onCreate, onClose }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try { await onCreate(title.trim()); } finally { setBusy(false); }
  };
  return (
    <Modal title="New document" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Project planning" autoFocus required />
        </label>
        <button className="btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create document'}</button>
      </form>
    </Modal>
  );
}
