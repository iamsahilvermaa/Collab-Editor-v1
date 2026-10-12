import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Avatar from './Avatar.jsx';
import { Trash } from './Icons.jsx';

// Owner-only: change a person's role or remove them, right here (no need to open Share again).
export default function MembersPanel({ docId, toast }) {
  const [list, setList] = useState(null);

  const load = useCallback(() => {
    api.members(docId).then(setList).catch((e) => toast(e.message, 'warn'));
  }, [docId, toast]);
  useEffect(() => { load(); }, [load]);

  const label = (m) => m.displayName || m.email;

  const change = async (m, role) => {
    try {
      await api.share(docId, m.email, role);
      toast(`${label(m)} is now ${role === 'EDITOR' ? 'an editor' : 'a viewer'}`, 'ok');
    } catch (e) { toast(e.message, 'warn'); }
    load();
  };

  const remove = async (m) => {
    if (!confirm(`Remove ${label(m)} from this document?`)) return;
    try { await api.removeMember(docId, m.userId); toast(`${label(m)} was removed`, 'ok'); }
    catch (e) { toast(e.message, 'warn'); }
    load();
  };

  if (!list) return null;
  return (
    <section className="members" aria-label="Who has access">
      <h3>Who has access</h3>
      <ul>
        {list.map((m) => (
          <li key={m.userId}>
            <Avatar id={m.userId} name={label(m)} size={30} />
            <div className="grow">
              <div className="ellipsis">{label(m)}</div>
              <div className="muted small ellipsis">{m.email}</div>
            </div>
            {m.role === 'OWNER' ? (
              <span className="muted small">Owner</span>
            ) : (
              <>
                <select value={m.role} onChange={(e) => change(m, e.target.value)} aria-label={`Role for ${label(m)}`}>
                  <option value="EDITOR">Editor</option>
                  <option value="VIEWER">Viewer</option>
                </select>
                <button className="icon-btn danger rm" onClick={() => remove(m)} aria-label={`Remove ${label(m)}`} title="Remove access"><Trash width={16} height={16} /></button>
              </>
            )}
          </li>
        ))}
        {list.length === 0 && <li className="muted">Only you so far. Use Share to invite someone.</li>}
      </ul>
    </section>
  );
}
