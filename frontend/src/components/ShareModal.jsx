import { useState, useEffect } from 'react';
import { Mail, Link, UserPlus, Copy, Trash2, Clock } from 'lucide-react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import MembersPanel from './MembersPanel.jsx';

// Invite someone by email as an editor/commenter/viewer, manage access, and create shareable links.
// (Owner only; the server enforces this too.)
export default function ShareModal({ doc, onClose, toast }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('EDITOR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [links, setLinks] = useState([]);
  const [newLinkExpires, setNewLinkExpires] = useState(''); // days, empty = never

  useEffect(() => {
    api.listLinks(doc.id).then((ls) => setLinks(ls || [])).catch(() => {});
  }, [doc.id, refreshKey]);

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

  const createLink = async () => {
    setError('');
    try {
      const expiresAt = newLinkExpires.trim()
        ? new Date(Date.now() + parseInt(newLinkExpires, 10) * 86400000).toISOString()
        : null;
      const token = await api.createLink(doc.id, { expiresAt });
      setLinks((ls) => [...ls, { token, expiresAt, createdAt: new Date().toISOString(), expired: false }]);
      setNewLinkExpires('');
      toast('Share link created', 'ok');
    } catch (err) {
      setError(err.message);
    }
  };

  const revokeLink = async (linkId) => {
    try {
      await api.revokeLink(doc.id, linkId);
      setLinks((ls) => ls.filter((l) => l.id !== linkId));
      toast('Link revoked', 'ok');
    } catch (err) { setError(err.message); }
  };

  const copyLink = (token) => {
    navigator.clipboard.writeText(`${window.location.origin}/join/${token}`).then(() => toast('Link copied', 'ok'));
  };

  return (
    <Modal title="Share document" eyebrow="Collaboration" subtitle={`Invite people to “${doc.title || 'Untitled'}” and manage access.`} onClose={onClose} className="share-modal">
      <form onSubmit={submit}>
        <div className="share-input-row">
          <Mail size={16} />
          <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="Add a person by email" aria-label="Email address" autoFocus required />
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access level">
            <option value="EDITOR">Can edit</option>
            <option value="COMMENTER">Can comment</option>
            <option value="VIEWER">Can view</option>
          </select>
        </div>
        <div className="share-role-hint">{role === 'EDITOR' ? 'Editors can type and restore versions.' : role === 'COMMENTER' ? 'Commenters can read and add comments.' : 'Viewers can read the document and see its history.'}</div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary-btn invite-send" disabled={busy}><UserPlus size={15} /> {busy ? 'Sharing…' : 'Share'}</button>
      </form>

      <div className="share-section-title"><span>Shareable links</span></div>
      <div className="share-input-row">
        <Link size={16} />
        <input type="number" value={newLinkExpires} onChange={(e) => setNewLinkExpires(e.target.value)} placeholder="Expires after N days (leave blank for never)" aria-label="Link expiry in days" />
        <button type="button" className="primary-btn invite-send" onClick={createLink} disabled={busy}><Link size={15} /> Create link</button>
      </div>
      <div className="share-links-list">
        {links.length === 0 && <p className="muted-note">No shareable links yet.</p>}
        {links.map((l) => (
          <div key={l.id} className="share-link-row">
            <span className="link-token">{window.location.origin}/join/{l.token}</span>
            <span className={l.expired ? 'link-expired' : 'link-info'}>{l.expired ? 'Expired' : l.expiresAt ? `Expires ${new Date(l.expiresAt).toLocaleDateString()}` : 'Never expires'}</span>
            <button type="button" className="bare-icon" onClick={() => copyLink(l.token)} title="Copy link"><Copy size={13} /></button>
            <button type="button" className="bare-icon danger" onClick={() => revokeLink(l.id)} title="Revoke link"><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
      <MembersPanel docId={doc.id} toast={toast} refreshKey={refreshKey} />
      <div className="modal-footer"><button type="button" className="secondary-btn" onClick={onClose}>Done</button></div>
    </Modal>
  );
}
