import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Clock3, Copy, FileText, Grid2X2, List, ListFilter, MoreHorizontal, Plus, Search, Share2, ShieldCheck, Star, Trash2, RotateCcw } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { Pencil } from './Icons.jsx';
import { SORTS, fmtWhen, visibleDocs } from '../docs/listing.js';

const TITLES = {
  all: ['Your documents', 'Everything you write, share and keep in one place.'],
  recent: ['Recent documents', 'The last ones you or your team touched.'],
  starred: ['Starred', 'Documents you pinned for quick access.'],
  mine: ['Owned by me', 'Documents you created and control.'],
  shared: ['Shared with me', 'Documents other people invited you to.'],
  trash: ['Trash', 'Restore a document or delete it forever.'],
};
const EMPTY = {
  all: 'No documents yet. Create your first one.',
  recent: 'No documents yet. Create your first one.',
  mine: 'No documents yet. Create your first one.',
  starred: 'Star a document to find it here.',
  shared: 'Nothing has been shared with you yet.',
  trash: 'Trash is empty.',
};
const COLORS = ['lavender', 'blue', 'peach', 'green'];
const colorOf = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};

function Thumb({ doc, index }) {
  return (
    <div className={`doc-thumbnail thumb-${colorOf(doc.id)}`}>
      <div className="thumb-paper">
        <div className="thumb-title" style={{ width: `${48 + (index % 3) * 12}%` }} />
        <div className="thumb-line" /><div className="thumb-line short" />
        <div className="thumb-gap" />
        <div className="thumb-heading" />
        <div className="thumb-line" /><div className="thumb-line" /><div className="thumb-line short" />
        <div className="thumb-gap" />
        <div className="thumb-line" /><div className="thumb-line short" />
      </div>
      <span className="doc-kind"><FileText size={13} /></span>
    </div>
  );
}

function DocumentCard({ doc, index, layout, inTrash, menuOpen, setMenu, a }) {
  const isOwner = doc.role === 'OWNER';
  const canRename = isOwner || doc.role === 'EDITOR';
  const who = isOwner ? 'You' : doc.ownerName || 'Someone';
  const when = inTrash ? `Trashed ${fmtWhen(doc.deletedAt)}` : fmtWhen(doc.updatedAt);
  const tip = `${doc.title || 'Untitled'}\nOwner: ${who}\nCreated: ${fmtWhen(doc.createdAt)}\nModified: ${fmtWhen(doc.updatedAt)}${doc.description ? `\n${doc.description}` : ''}`;
  const run = (fn) => () => { setMenu(null); fn(doc); };
  return (
    <div className={`document-card ${layout === 'list' ? 'list-card' : ''}`}>
      <button type="button" className={`doc-open ${inTrash ? 'static' : ''}`} onClick={() => { if (!inTrash) a.open(doc); }} tabIndex={inTrash ? -1 : undefined} title={tip}>
        <Thumb doc={doc} index={index} />
        <div className="doc-card-body">
          <div className="doc-card-title">
            <b>{doc.title || 'Untitled'}</b>
            {doc.starred && !inTrash && <Star size={13} fill="currentColor" className="star-mini" />}
            {!isOwner && !inTrash && <span className="doc-tag">Shared</span>}
          </div>
          {doc.description && layout === 'list' && <div className="doc-card-desc">{doc.description}</div>}
          <div className="doc-card-meta">
            <Avatar id={doc.ownerId ?? who} name={who} size={19} />
            <span>{who}</span><span className="meta-dot" /><span>{when}</span>
          </div>
        </div>
      </button>
      <div className="doc-card-actions">
        {inTrash ? (
          <>
            <button type="button" className="bare-icon" title="Restore" aria-label={`Restore ${doc.title}`} onClick={() => a.restore(doc)}><RotateCcw size={14} /></button>
            <button type="button" className="bare-icon danger" title="Delete forever" aria-label={`Delete ${doc.title} forever`} onClick={() => a.purge(doc)}><Trash2 size={14} /></button>
          </>
        ) : (
          <>
            <button type="button" className={`bare-icon ${doc.starred ? 'starred' : ''}`} title={doc.starred ? 'Unstar' : 'Star'} aria-label={doc.starred ? 'Remove star' : 'Star document'} aria-pressed={!!doc.starred} onClick={() => a.star(doc)}>
              <Star size={14} fill={doc.starred ? 'currentColor' : 'none'} />
            </button>
            {isOwner && <button type="button" className="bare-icon" title="Share" aria-label={`Share ${doc.title}`} onClick={() => a.share(doc)}><Share2 size={14} /></button>}
            <button type="button" className="bare-icon" title="More actions" aria-label={`More actions for ${doc.title}`} aria-expanded={menuOpen} onClick={() => setMenu(menuOpen ? null : doc.id)}><MoreHorizontal size={15} /></button>
          </>
        )}
        {menuOpen && !inTrash && (
          <div className="doc-popover" role="menu" onClick={(e) => e.stopPropagation()}>
            <button type="button" role="menuitem" onClick={run(a.open)}><FileText size={14} /> Open</button>
            <button type="button" role="menuitem" onClick={run(a.duplicate)}><Copy size={14} /> Make a copy</button>
            {canRename && <button type="button" role="menuitem" onClick={run(a.details)}><Pencil width={14} height={14} /> Rename / description</button>}
            <button type="button" role="menuitem" onClick={run(a.star)}><Star size={14} /> {doc.starred ? 'Remove star' : 'Add star'}</button>
            {isOwner && <button type="button" role="menuitem" className="danger" onClick={run(a.trash)}><Trash2 size={14} /> Move to trash</button>}
          </div>
        )}
      </div>
    </div>
  );
}

// The "documents" page: search, sort, grid / list, and a card per document.
// `docs` is null while loading. `actions` = {open, star, share, duplicate, details, trash, restore, purge}.
export default function Workspace({ view, docs, trash, onNew, actions }) {
  const inTrash = view === 'trash';
  const source = inTrash ? trash : docs;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('modified');
  const [layout, setLayout] = useState(() => {
    try { return localStorage.getItem('collab.layout') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; }
  });
  const [menu, setMenu] = useState(null);

  const chooseLayout = (l) => {
    setLayout(l);
    try { localStorage.setItem('collab.layout', l); } catch { /* ignore */ }
  };

  // Close the card menu on any outside click or Escape.
  useEffect(() => {
    if (menu == null) return undefined;
    const close = () => setMenu(null);
    const onKey = (e) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [menu]);

  const list = useMemo(
    () => (source ? visibleDocs(source, { view: inTrash ? 'all' : view, query, sort }) : []),
    [source, inTrash, view, query, sort],
  );
  const [title, subtitle] = TITLES[view] || TITLES.all;
  const sortLabel = SORTS.find((s) => s.id === sort)?.label || 'Last modified';
  const nextSort = () => setSort(SORTS[(SORTS.findIndex((s) => s.id === sort) + 1) % SORTS.length].id);

  return (
    <div className="workspace-page">
      <div className="workspace-heading">
        <div>
          <div className="page-eyebrow">YOUR WORKSPACE</div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {!inTrash && <button type="button" className="primary-btn" onClick={onNew}><Plus size={16} /> New document</button>}
      </div>

      <div className="workspace-toolbar">
        <label className="doc-search">
          <Search size={15} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or description…" aria-label="Search documents" />
        </label>
        <div className="toolbar-end">
          <button type="button" className="sort-btn" onClick={nextSort} disabled={view === 'recent'} title="Click to change the sort order">
            <ListFilter size={14} /> {view === 'recent' ? 'Last modified' : sortLabel}<ChevronDown size={13} />
          </button>
          <span className="view-toggle" role="group" aria-label="Layout">
            <button type="button" className={layout === 'grid' ? 'active' : ''} onClick={() => chooseLayout('grid')} title="Grid view" aria-label="Grid view" aria-pressed={layout === 'grid'}><Grid2X2 size={15} /></button>
            <button type="button" className={layout === 'list' ? 'active' : ''} onClick={() => chooseLayout('list')} title="List view" aria-label="List view" aria-pressed={layout === 'list'}><List size={15} /></button>
          </span>
        </div>
      </div>

      <div className="docs-section-head">
        <span>{source ? `${list.length} ${list.length === 1 ? 'document' : 'documents'}` : 'Loading…'}</span>
        <span>{inTrash ? 'Newest first' : `Sorted by ${(view === 'recent' ? 'Last modified' : sortLabel).toLowerCase()}`}</span>
      </div>

      {source === null ? (
        <div className="empty-docs"><div className="empty-doc-icon"><Clock3 size={24} /></div><h3>Loading your documents…</h3></div>
      ) : list.length === 0 ? (
        <div className="empty-docs">
          <div className="empty-doc-icon"><FileText size={24} /></div>
          <h3>{query.trim() ? 'Nothing matches that search' : 'No documents here yet'}</h3>
          <p>{query.trim() ? 'Try a different word, or clear the search box.' : EMPTY[view] || EMPTY.all}</p>
          {!inTrash && !query.trim() && <button type="button" className="primary-btn" onClick={onNew}><Plus size={15} /> Create document</button>}
        </div>
      ) : (
        <div className={layout === 'grid' ? 'document-grid' : 'document-list'}>
          {list.map((d, i) => (
            <DocumentCard key={d.id} doc={d} index={i} layout={layout} inTrash={inTrash} menuOpen={menu === d.id} setMenu={setMenu} a={actions} />
          ))}
          {!inTrash && layout === 'grid' && !query.trim() && (
            <button type="button" className="new-document-card" onClick={onNew}>
              <span><Plus size={22} /></span><b>Create a new document</b><small>Start with a blank page or template</small>
            </button>
          )}
        </div>
      )}

      <div className="workspace-footer">
        <span><ShieldCheck size={14} /> Changes are saved to your account as you type</span>
        <span>{source ? `${source.length} in ${inTrash ? 'trash' : 'your library'}` : ''}</span>
      </div>
    </div>
  );
}
