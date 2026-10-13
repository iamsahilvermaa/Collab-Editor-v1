import { useState } from 'react';
import Avatar from './Avatar.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import { Close, Copy, File, Logout, Pencil, Plus, Search, Star, Trash, Undo } from './Icons.jsx';
import { SORTS, VIEWS, fmtWhen, visibleDocs } from '../docs/listing.js';

export default function Sidebar({
  docs, trash, activeId, onOpen, onNew, me, onLogout, onProfile, open, onClose,
  view, onView, onStar, onDuplicate, onDetails, onTrash, onRestore, onPurge,
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('modified');
  const inTrash = view === 'trash';
  const source = inTrash ? trash : docs;
  const list = visibleDocs(source, { view: inTrash ? 'all' : view, query: q, sort });
  const myName = me ? me.displayName || me.name || me.email || 'You' : 'You';
  const empty = () => {
    if (q.trim()) return 'Nothing matches that search.';
    if (inTrash) return 'Trash is empty.';
    if (view === 'starred') return 'Star a document to find it here.';
    if (view === 'shared') return 'Nothing has been shared with you yet.';
    if (view === 'mine' || view === 'all' || view === 'recent') return 'No documents yet. Create your first one.';
    return 'Nothing here.';
  };
  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} />
      <nav className={`sidebar ${open ? 'open' : ''}`} aria-label="Documents" aria-hidden={!open}>
        <div className="brand">
          <span className="logo"><File /></span>
          <span className="grow">Collab Editor</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close documents menu" title="Close menu"><Close /></button>
        </div>
        <button className="btn-primary wide" onClick={onNew} title="New document (Alt+Shift+N). Also Alt+Shift+D duplicate, +R rename, +S star, +O menu"><Plus /> New document</button>
        <label className="search">
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or description" aria-label="Search documents" />
        </label>
        <div className="viewbar">
          <select value={view} onChange={(e) => onView(e.target.value)} aria-label="Show documents">
            {VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort documents" disabled={view === 'recent'}>
            {SORTS.map((s) => <option key={s.id} value={s.id}>Sort: {s.label}</option>)}
          </select>
        </div>
        <ul className="navlist">
          {source === null && <li className="muted pad">Loading…</li>}
          {source && list.length === 0 && <li className="muted pad">{empty()}</li>}
          {list.map((d) => {
            const isOwner = d.role === 'OWNER';
            const canRename = d.role === 'OWNER' || d.role === 'EDITOR';
            const who = isOwner ? 'You' : d.ownerName || 'Someone';
            const when = inTrash ? `Trashed ${fmtWhen(d.deletedAt)}` : `${who} · ${fmtWhen(d.updatedAt)}`;
            const tip = `${d.title || 'Untitled'}\nOwner: ${who}\nCreated: ${fmtWhen(d.createdAt)}\nModified: ${fmtWhen(d.updatedAt)}${d.description ? `\n${d.description}` : ''}`;
            return (
              <li key={d.id} className="navrow">
                <button className={`navitem ${d.id === activeId ? 'active' : ''}`} onClick={() => !inTrash && onOpen(d)} disabled={inTrash} title={tip}>
                  <File />
                  <span className="grow">
                    <span className="nav-title">{d.title || 'Untitled'}</span>
                    <span className="nav-meta">{when}</span>
                  </span>
                  {!isOwner && !inTrash && <span className="tag">Shared</span>}
                </button>
                <span className="rowtools">
                  {inTrash ? (
                    <>
                      <button className="icon-btn" onClick={() => onRestore(d)} aria-label={`Restore ${d.title}`} title="Restore"><Undo width={16} height={16} /></button>
                      <button className="icon-btn danger" onClick={() => onPurge(d)} aria-label={`Delete ${d.title} forever`} title="Delete forever"><Trash width={16} height={16} /></button>
                    </>
                  ) : (
                    <>
                      <button className={`icon-btn star ${d.starred ? 'on' : ''}`} onClick={() => onStar(d)} aria-label={d.starred ? 'Remove star' : 'Star document'} aria-pressed={!!d.starred} title={d.starred ? 'Unstar' : 'Star'}><Star width={16} height={16} /></button>
                      {canRename && <button className="icon-btn hover-only" onClick={() => onDetails(d)} aria-label={`Rename ${d.title}`} title="Rename / description"><Pencil width={16} height={16} /></button>}
                      <button className="icon-btn hover-only" onClick={() => onDuplicate(d)} aria-label={`Duplicate ${d.title}`} title="Duplicate"><Copy width={16} height={16} /></button>
                      {isOwner && <button className="icon-btn danger hover-only" onClick={() => onTrash(d)} aria-label={`Move ${d.title} to trash`} title="Move to trash"><Trash width={16} height={16} /></button>}
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="me">
          <button className="me-btn" onClick={onProfile} aria-label="Open profile and security" title="Profile and security">
            <Avatar id={me?.id ?? myName} name={myName} size={32} />
            <span className="grow ellipsis">{myName}</span>
          </button>
          <ThemeToggle />
          <button className="icon-btn" onClick={() => onLogout()} aria-label="Sign out" title="Sign out"><Logout /></button>
        </div>
      </nav>
    </>
  );
}
