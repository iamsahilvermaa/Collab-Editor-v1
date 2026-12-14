import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Avatar from './Avatar.jsx';
import { Trash } from './Icons.jsx';

// Who has access to a document. Owner only: change a person's role or remove them.
// Role changes and removals take effect live for people who have the document open.
export default function MembersPanel({ docId, toast, refreshKey = 0 }) {
  const [list, setList] = useState(null);

  const load = useCallback(() => {
    api.members(docId).then(setList).catch((e) => toast(e.message, 'warn'));
  }, [docId, toast]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const label = (m) => m.displayName || m.email;

  const change = async (m, role) => {
    try {
      await api.share(docId, m.email, role);
      toast(`${label(m)} is now ${role === 'EDITOR' ? 'an editor' : role === 'COMMENTER' ? 'a commenter' : 'a viewer'}`, 'ok');
    } catch (e) { toast(e.message, 'warn'); }
    load();
  };

  const remove = async (m) => {
    if (!confirm(`Remove ${label(m)} from this document?`)) return;
    try { await api.removeMember(docId, m.userId); toast(`${label(m)} was removed`, 'ok'); }
    catch (e) { toast(e.message, 'warn'); }
    load();
  };

  if (!list) return <div className="muted small pad">Loading…</div>;
  return (
    <section aria-label="Who has access">
      <div className="share-section-title">People with access <span>{list.length} {list.length === 1 ? 'person' : 'people'}</span></div>
      {list.map((m) => (
        <div className="access-person" key={m.userId}>
          <Avatar id={m.userId} name={label(m)} size={26} />
          <span><b className="ellipsis">{label(m)}</b><small className="ellipsis">{m.email}</small></span>
          {m.role === 'OWNER' ? (
            <span className="access-owner">Owner</span>
          ) : (
            <>
              <select value={m.role} onChange={(e) => change(m, e.target.value)} aria-label={`Role for ${label(m)}`}>
                <option value="EDITOR">Editor</option>
                <option value="COMMENTER">Commenter</option>
                <option value="VIEWER">Viewer</option>
              </select>
              <button type="button" className="bare-icon danger" onClick={() => remove(m)} aria-label={`Remove ${label(m)}`} title="Remove access"><Trash width={15} height={15} /></button>
            </>
          )}
        </div>
      ))}
      {list.length === 0 && <div className="muted small pad">Only you so far. Invite someone above.</div>}
    </section>
  );
}
