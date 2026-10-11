import { useState } from 'react';
import Avatar from './Avatar.jsx';
import { Close, File, Logout, Plus, Search } from './Icons.jsx';

export default function Sidebar({ docs, activeId, onOpen, onNew, me, onLogout, open, onClose }) {
  const [q, setQ] = useState('');
  const list = (docs || []).filter((d) => (d.title || 'Untitled').toLowerCase().includes(q.toLowerCase()));
  const myName = me ? me.displayName || me.name || me.email || 'You' : 'You';
  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} />
      <nav className={`sidebar ${open ? 'open' : ''}`} aria-label="Documents" aria-hidden={!open}>
        <div className="brand">
          <span className="logo"><File /></span>
          <span className="grow">Collab Editor</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close documents menu" title="Close menu"><Close /></button>
        </div>
        <button className="btn-primary wide" onClick={onNew}><Plus /> New document</button>
        <label className="search">
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents" aria-label="Search documents" />
        </label>
        <ul className="navlist">
          {docs === null && <li className="muted pad">Loading…</li>}
          {docs && list.length === 0 && (
            <li className="muted pad">{docs.length === 0 ? 'No documents yet. Create your first one.' : 'Nothing matches that search.'}</li>
          )}
          {list.map((d) => (
            <li key={d.id}>
              <button className={`navitem ${d.id === activeId ? 'active' : ''}`} onClick={() => onOpen(d)}>
                <File />
                <span className="grow">{d.title || 'Untitled'}</span>
                {d.role && d.role !== 'OWNER' && <span className="tag">Shared</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="me">
          <Avatar id={me?.id ?? myName} name={myName} size={32} />
          <span className="grow ellipsis">{myName}</span>
          <button className="icon-btn" onClick={() => onLogout()} aria-label="Sign out" title="Sign out"><Logout /></button>
        </div>
      </nav>
    </>
  );
}
