import { useState } from 'react';
import { Mail, UserPlus } from 'lucide-react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import MembersPanel from './MembersPanel.jsx';

// Invite someone by email as an editor or a viewer, and manage who already has access.
// (Owner only; the server enforces this too.)
export default function ShareModal({ doc, onClose, toast }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('EDITOR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true); setError('');
    try {
      await api.share(doc.id, email.trim(), role);
      toast(`Shared with ${email.trim()} as ${role.toLowerCase()}`, 'ok');
      setEmail('');
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err.status === 404 ? 'No account uses that email yet.' : err.status === 403 ? 'Only the owner can share this document.' : err.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal title="Share document" eyebrow="Collaboration" subtitle={`Invite people to “${doc.title || 'Untitled'}” and manage access.`} onClose={onClose} className="share-modal">
      <form onSubmit={submit}>
        <div className="share-input-row">
          <Mail size={16} />
          <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="Add a person by email" aria-label="Email address" autoFocus required />
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access level">
            <option value="EDITOR">Can edit</option>
            <option value="VIEWER">Can view</option>
          </select>
        </div>
        <div className="share-role-hint">{role === 'EDITOR' ? 'Editors can type and restore versions.' : 'Viewers can read the document and see its history.'}</div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn invite-send" disabled={busy}><UserPlus size={15} /> {busy ? 'Sharing…' : 'Share'}</button>
      </form>
      <MembersPanel docId={doc.id} toast={toast} refreshKey={refreshKey} />
      <div className="modal-footer"><button type="button" className="secondary-btn" onClick={onClose}>Done</button></div>
    </Modal>
  );
}
