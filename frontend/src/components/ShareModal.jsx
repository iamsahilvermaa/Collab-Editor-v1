import { useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';

export default function ShareModal({ docId, onClose, toast }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('EDITOR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.share(docId, email.trim(), role);
      toast(`Shared with ${email.trim()} as ${role.toLowerCase()}`, 'ok');
      onClose();
    } catch (err) {
      setError(err.status === 404 ? 'No account uses that email yet.' : err.status === 403 ? 'Only the owner can share this document.' : err.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal title="Share this document" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>Email address
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required autoFocus />
        </label>
        <div className="seg" role="radiogroup" aria-label="Access level">
          {['EDITOR', 'VIEWER'].map((r) => (
            <button type="button" key={r} role="radio" aria-checked={role === r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>
              <strong>{r === 'EDITOR' ? 'Can edit' : 'Can view'}</strong>
              <span>{r === 'EDITOR' ? 'Type and restore versions' : 'Read only, can see history'}</span>
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn-primary" disabled={busy}>{busy ? 'Sharing…' : 'Share'}</button>
      </form>
    </Modal>
  );
}
