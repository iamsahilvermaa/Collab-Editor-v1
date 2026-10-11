import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

export default function DocList({ onOpen, onLogout, message }) {
  const [docs, setDocs] = useState(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');

  const guard = useCallback((err) => {
    if (err.status === 401) onLogout('Session expired, please sign in again');
    else setError(err.message);
  }, [onLogout]);

  const load = useCallback(() => api.listDocs().then(setDocs).catch(guard), [guard]);
  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const d = await api.createDoc(title.trim());
      setTitle('');
      onOpen({ id: d.id, title: d.title });
    } catch (err) { guard(err); }
  };

  const remove = async (d) => {
    if (!confirm(`Delete "${d.title}"? This cannot be undone.`)) return;
    try { await api.deleteDoc(d.id); load(); } catch (err) { guard(err); }
  };

  return (
    <main className="card">
      <header className="row">
        <h1>Your documents</h1>
        <button className="link" onClick={() => onLogout()}>Sign out</button>
      </header>
      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      <form onSubmit={create} className="row">
        <input placeholder="New document title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button>Create</button>
      </form>
      {docs === null ? <p className="muted">Loading…</p> : docs.length === 0 ? (
        <p className="muted">No documents yet.</p>
      ) : (
        <ul className="doclist">
          {docs.map((d) => (
            <li key={d.id}>
              <button className="docbtn" onClick={() => onOpen({ id: d.id, title: d.title })}>
                <strong>{d.title || 'Untitled'}</strong>
                {d.role && <span className="badge">{d.role}</span>}
              </button>
              {(!d.role || d.role === 'OWNER') && (
                <button className="link danger" onClick={() => remove(d)}>Delete</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
