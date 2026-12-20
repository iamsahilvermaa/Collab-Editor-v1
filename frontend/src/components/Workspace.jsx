import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Clock3, Copy, FileText, Folder, FolderPlus, Grid2X2, Home, List, ListFilter, MoreHorizontal, Plus, Search, Share2, ShieldCheck, Star, Trash2, RotateCcw } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { Pencil } from './Icons.jsx';
import { SORTS, childFolders, docMatches, fmtWhen, folderLabel, folderPath, visibleDocs, descendantIds } from '../docs/listing.js';
import { api } from '../api.js';

const TITLES = {
  all: ['Your documents', 'Everything you write, share and keep in one place.'],
  recent: ['Recent documents', 'The last ones you or your team touched.'],
  modified: ['Modified documents', 'Documents that have been edited since they were created.'],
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
  modified: 'No document has been edited yet.',
  shared: 'Nothing has been shared with you yet.',
  trash: 'Trash is empty.',
};
const COLORS = ['lavender', 'blue', 'peach', 'green'];
const colorOf = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};

// The folder you are in is kept for the browser tab, so closing a document returns you to it.
const FOLDER_KEY = 'collab.folder';
const readFolder = (key) => {
  try { return sessionStorage.getItem(key) || null; } catch { return null; }
};
const writeFolder = (key, id) => {
  try { id ? sessionStorage.setItem(key, id) : sessionStorage.removeItem(key); } catch { /* ignore */ }
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// A small page showing the real title and the first words of the document.
function Thumb({ doc }) {
  const preview = (doc.preview || '').trim();
  return (
    <div className={`doc-thumbnail thumb-${colorOf(doc.id)}`}>
      <div className="thumb-paper">
        <div className="thumb-doc-title">{doc.title || 'Untitled'}</div>
        {preview ? (
          <div className="thumb-preview">{preview}</div>
        ) : (
          <>
            <div className="thumb-line" /><div className="thumb-line short" />
            <div className="thumb-empty">Empty document</div>
          </>
        )}
      </div>
      <span className="doc-kind"><FileText size={13} /></span>
    </div>
  );
}

function FolderCard({ folder, layout, docCount, subCount, path, onOpen, menuOpen, setMenu, moveMenuOpen, setMoveMenu, actions }) {
  const isOwner = folder.ownerId === actions.userId;
  const canRename = isOwner;
  const who = isOwner ? 'You' : 'Someone';
  const tip = `${folder.name}\nOwner: ${who}\nCreated: ${fmtWhen(folder.createdAt)}\nModified: ${fmtWhen(folder.updatedAt)}`;
  const run = (fn) => () => { setMenu(null); fn(folder); };
  const runMove = (folderId) => () => { setMoveMenu(null); setMenu(null); actions.moveFolder?.(folder.id, folderId); };
  const isSelected = false; // FolderCard doesn't support selection for now
  const toggle = (e) => { e.stopPropagation(); /* onSelect(folder.id); */ }; // Not implementing folder selection yet

  return (
    <div className={`document-card folder-card ${layout === 'list' ? 'list-card' : ''}`}>
      <button type="button" className="doc-open" onClick={() => onOpen(folder)} title={path || folder.name}>
        <div className="folder-thumb"><Folder size={layout === 'list' ? 20 : 34} /></div>
        <div className="doc-card-body">
          <div className="doc-card-title"><b>{folder.name}</b></div>
          <div className="doc-card-meta">
            <Avatar id={folder.ownerId} name={who} size={19} />
            <span>{who}</span>
            <span className="meta-dot" /><span>{fmtWhen(folder.updatedAt)}</span>
          </div>
        </div>
      </button>
      <button type="button" className="bare-icon" title="More actions" aria-label={`More actions for ${folder.name}`} aria-expanded={menuOpen} onClick={(e) => { e.stopPropagation(); setMenu(menuOpen ? null : folder.id); setMoveMenu(null); }}><MoreHorizontal size={15} /></button>
      {menuOpen && folder.id === menuOpen && (
        <div className="doc-popover" role="menu" onClick={(e) => e.stopPropagation()}>
          <button type="button" role="menuitem" onClick={run(actions.renameFolder)}><Pencil width={14} height={14} /> Rename</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(null); setMoveMenu(folder.id); }}><Folder size={14} /> Move to...</button>
          <button type="button" role="menuitem" className="danger" onClick={run(actions.deleteFolder)}><Trash2 size={14} /> Delete</button>
        </div>
      )}
      {moveMenuOpen && folder.id === moveMenuOpen && (
        <div className="doc-popover move-menu" role="menu" onClick={(e) => e.stopPropagation()}>
          <div className="menu-title">Move to…</div>
          {folder.parentId && (
            <button type="button" role="menuitem" onClick={runMove(null)}><Home size={13} /> Home (no folder)</button>
          )}
          {actions.folderOptions
            .filter((f) => f.id !== folder.id && !actions.descendantIds(actions.folders, folder.id).includes(f.id))
            .map((f) => (
              <button key={f.id} type="button" role="menuitem" onClick={runMove(f.id)}><Folder size={13} /> {f.label}</button>
            ))}
          {actions.folderOptions
            .filter((f) => f.id !== folder.id && !actions.descendantIds(actions.folders, folder.id).includes(f.id))
            .length === 0 && !folder.parentId && <div className="menu-empty">No folders yet. Use “New folder” on the Home page first.</div>}
        </div>
      )}
    </div>
  );
}

function DocumentCard({ doc, layout, inTrash, menuOpen, setMenu, a, selected, onSelect, moveDocToFolder, folderOptions, moveMenuOpen, setMoveMenu }) {
  const isOwner = doc.role === 'OWNER';
  const canRename = isOwner || doc.role === 'EDITOR';
  const who = isOwner ? 'You' : doc.ownerName || 'Someone';
  const lastEditor = doc.lastEditorName || (doc.lastEditorId ? 'Someone' : null);
  const when = inTrash ? `Trashed ${fmtWhen(doc.deletedAt)}` : fmtWhen(doc.updatedAt);
  const tip = `${doc.title || 'Untitled'}\nOwner: ${who}\nCreated: ${fmtWhen(doc.createdAt)}\nModified: ${fmtWhen(doc.updatedAt)}${lastEditor ? `\nLast edited by: ${lastEditor}` : ''}${doc.description ? `\n${doc.description}` : ''}`;
  const run = (fn) => () => { setMenu(null); fn(doc); };
  const isSelected = selected.has(doc.id);
  const toggle = (e) => { e.stopPropagation(); onSelect(doc.id); };
  const moveTargets = folderOptions.filter((f) => f.id !== doc.folderId);
  return (
    <div className={`document-card ${layout === 'list' ? 'list-card' : ''} ${isSelected ? 'selected' : ''}`}>
      <input type="checkbox" className="doc-select" checked={isSelected} onChange={toggle} aria-label={`Select ${doc.title}`} />
      <button type="button" className={`doc-open ${inTrash ? 'static' : ''}`} onClick={() => { if (!inTrash) a.open(doc); }} tabIndex={inTrash ? -1 : undefined} title={tip}>
        <Thumb doc={doc} />
        <div className="doc-card-body">
          <div className="doc-card-title">
            <b>{doc.title || 'Untitled'}</b>
            {doc.starred && !inTrash && <Star size={13} fill="currentColor" className="star-mini" />}
            {!isOwner && !inTrash && <span className="doc-tag">Shared</span>}
          </div>
          {doc.description && layout === 'list' && <div className="doc-card-desc">{doc.description}</div>}
          <div className="doc-card-meta">
            <Avatar id={doc.ownerId ?? who} name={who} size={19} />
            <span>{who}</span>
            {lastEditor && (
              <>
                <span className="meta-dot" />
                <span>Edited by {lastEditor}</span>
              </>
            )}
            <span className="meta-dot" /><span>{when}</span>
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
            <button type="button" className="bare-icon" title="More actions" aria-label={`More actions for ${doc.title}`} aria-expanded={menuOpen} onClick={(e) => { e.stopPropagation(); setMoveMenu(null); setMenu(menuOpen ? null : doc.id); }}><MoreHorizontal size={15} /></button>
          </>
        )}
        {menuOpen && !inTrash && (
          <div className="doc-popover" role="menu" onClick={(e) => e.stopPropagation()}>
            <button type="button" role="menuitem" onClick={run(a.open)}><FileText size={14} /> Open</button>
            <button type="button" role="menuitem" onClick={run(a.duplicate)}><Copy size={14} /> Make a copy</button>
            {canRename && <button type="button" role="menuitem" onClick={run(a.details)}><Pencil width={14} height={14} /> Rename / description</button>}
            <button type="button" role="menuitem" onClick={run(a.star)}><Star size={14} /> {doc.starred ? 'Remove star' : 'Add star'}</button>
            {isOwner && <button type="button" role="menuitem" onClick={() => { setMenu(null); setMoveMenu(doc.id); }}><Folder size={14} /> Move to folder</button>}
            {isOwner && <button type="button" role="menuitem" className="danger" onClick={run(a.trash)}><Trash2 size={14} /> Move to trash</button>}
          </div>
        )}
        {moveMenuOpen && (
          <div className="doc-popover move-menu" role="menu" onClick={(e) => e.stopPropagation()}>
            <div className="menu-title">Move to…</div>
            {doc.folderId && (
              <button type="button" role="menuitem" onClick={() => { moveDocToFolder(doc.id, null); setMoveMenu(null); }}><Home size={13} /> Home (no folder)</button>
            )}
            {moveTargets.map((f) => (
              <button key={f.id} type="button" role="menuitem" onClick={() => { moveDocToFolder(doc.id, f.id); setMoveMenu(null); }}><Folder size={13} /> {f.label}</button>
            ))}
            {moveTargets.length === 0 && !doc.folderId && <div className="menu-empty">No folders yet. Use “New folder” on the Home page first.</div>}
          </div>
        )}
      </div>
    </div>
  );
}

// The "documents" page: search, sort, type filter, folders, grid / list, and a card per document.
// `docs` is null while loading. `actions` = {open, star, share, duplicate, details, trash, restore, purge, moveToFolder}.
export default function Workspace({ view, docs, trash, folders, foldersLoaded, onNew, actions, local = false, me }) {
  const folderKey = local ? `${FOLDER_KEY}.guest` : FOLDER_KEY;
  const inTrash = view === 'trash';
  const inHome = !inTrash && view === 'all';
  const source = inTrash ? trash : docs;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('modified');
  const [typeFilter, setTypeFilter] = useState('all'); // all | docs | folders (Home only)
  const [layout, setLayout] = useState(() => {
    try { return localStorage.getItem('collab.layout') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; }
  });
  const [menu, setMenu] = useState(null);
  const [moveMenu, setMoveMenu] = useState(null); // doc id whose "move to folder" list is open, or 'bulk'
  const [selected, setSelected] = useState(() => new Set());
  const [currentId, setCurrentId] = useState(() => readFolder(folderKey));
  const [found, setFound] = useState({ q: '', ids: null }); // ids the server found for `q` (content search)
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [folderError, setFolderError] = useState('');
  const [busy, setBusy] = useState(false);

  const q = query.trim();
  const searching = q.length > 0;

  const setCurrent = (id) => { setCurrentId(id); writeFolder(folderKey, id); };

  // A remembered folder that no longer exists sends you back to Home.
  useEffect(() => {
    if (foldersLoaded && currentId && !folders.some((f) => f.id === currentId)) setCurrent(null);
  }, [foldersLoaded, folders, currentId]);

  useEffect(() => { setSelected(new Set()); setMenu(null); setMoveMenu(null); }, [view, q, typeFilter, currentId]);

  // Full-text search runs on the server (title, description and the text of the page). Titles and
  // descriptions also match instantly in the browser, so a slow or failed request never empties the list.
  useEffect(() => {
    if (!q || inTrash || local) return undefined;
    let cancelled = false;
    const t = setTimeout(() => {
      api.searchDocs(q)
        .then((r) => { if (!cancelled) setFound({ q, ids: new Set(r.map((d) => d.id)) }); })
        .catch(() => { if (!cancelled) setFound({ q, ids: null }); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q, inTrash, local]);
  const matchIds = found.q === q ? found.ids : null;
  const searchPending = !local && searching && !inTrash && found.q !== q;

  // Close the card menu on any outside click or Escape.
  useEffect(() => {
    if (menu == null && moveMenu == null) return undefined;
    const close = () => { setMenu(null); setMoveMenu(null); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [menu, moveMenu]);

  const chooseLayout = (l) => {
    setLayout(l);
    try { localStorage.setItem('collab.layout', l); } catch { /* ignore */ }
  };
  const toggleSelect = (id) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // ---- what to show ----
  const folderOptions = useMemo(
    () => folders.map((f) => ({ id: f.id, label: folderLabel(folders, f.id) })).sort((x, y) => x.label.localeCompare(y.label)),
    [folders],
  );
  const crumbs = useMemo(() => folderPath(folders, currentId), [folders, currentId]);

  const docsShown = useMemo(() => {
    if (!source) return [];
    if (inHome && typeFilter === 'folders') return [];
    // Searching in "Recent" looks through all documents, not just the ten shown there.
    const listView = inTrash ? 'all' : searching && view === 'recent' ? 'all' : view;
    let items = visibleDocs(source, { view: listView, query: '', sort: view === 'recent' ? 'modified' : sort });
    if (searching) items = items.filter((d) => docMatches(d, q) || (local && d.localText?.toLowerCase().includes(q.toLowerCase())) || (matchIds && matchIds.has(d.id)));
    else if (inHome) items = items.filter((d) => (d.folderId || null) === currentId);
    return items;
  }, [source, inTrash, inHome, view, sort, searching, q, matchIds, currentId, typeFilter, local]);

  const foldersShown = useMemo(() => {
    if (!inHome || typeFilter === 'docs') return [];
    if (searching) {
      const needle = q.toLowerCase();
      return folders.filter((f) => (f.name || '').toLowerCase().includes(needle));
    }
    return childFolders(folders, currentId);
  }, [inHome, typeFilter, searching, q, folders, currentId]);

  const docCounts = useMemo(() => {
    const m = new Map();
    for (const d of docs || []) if (d.folderId) m.set(d.folderId, (m.get(d.folderId) || 0) + 1);
    return m;
  }, [docs]);

  const [title, subtitle] = TITLES[view] || TITLES.all;
  const sortLabel = SORTS.find((s) => s.id === sort)?.label || 'Last modified';
  const nextSort = () => setSort(SORTS[(SORTS.findIndex((s) => s.id === sort) + 1) % SORTS.length].id);

  // ---- actions ----
  const openFolder = (f) => { setCurrent(f.id); setQuery(''); setTypeFilter('all'); setSelected(new Set()); setCreating(false); };
  const goTo = (id) => { setCurrent(id); setSelected(new Set()); setCreating(false); };

  const createFolder = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    setFolderError('');
    try {
      await actions.createFolder(name, currentId);
      setNewName('');
      setCreating(false);
    } catch (err) {
      setFolderError(err.message || 'Could not create the folder.');
    } finally {
      setBusy(false);
    }
  };

  const moveDocToFolder = (docId, folderId) => { actions.moveToFolder?.(docId, folderId); };
  const pickedDocs = docsShown.filter((d) => selected.has(d.id));
  const owned = pickedDocs.filter((d) => d.role === 'OWNER');
  const allStarred = pickedDocs.length > 0 && pickedDocs.every((d) => d.starred);
  const starLabel = allStarred ? 'Unstar selected' : 'Star selected';
  const selectAll = () => {
    setSelected(new Set(docsShown.map((d) => d.id)));
  };
  const runOnSelected = (fn, ownedOnly = false) => {
    const picked = ownedOnly ? owned : pickedDocs;
    picked.forEach((d) => fn(d));
    setSelected(new Set());
  };
  const moveSelectedToFolder = (folderId) => {
    owned.forEach((d) => actions.moveToFolder?.(d.id, folderId));
    setSelected(new Set());
    setMoveMenu(null);
  };

  const bulkLabel = inTrash ? 'Restore selected' : 'Move selected documents you own to trash';
  const bulkAction = inTrash ? actions.restore : actions.trash;

  const nothing = docsShown.length === 0 && foldersShown.length === 0;
  const countText = !source ? 'Loading…'
    : searchPending ? 'Searching…'
      : `${plural(docsShown.length, 'document')}${foldersShown.length ? ` · ${plural(foldersShown.length, 'folder')}` : ''}`;
  const emptyText = searching ? 'Try a different word, or clear the search box.'
    : inHome && currentId ? 'This folder is empty. Move documents here from the “⋯” menu on a card.'
      : EMPTY[view] || EMPTY.all;

  return (
    <div className="workspace-page">
      <div className="workspace-heading">
        <div>
          <div className="page-eyebrow">YOUR WORKSPACE</div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {!inTrash && <button type="button" className="primary-btn" onClick={onNew}><Plus size={16} /> New document</button>}
        {pickedDocs.length > 0 && (
          <div className="bulk-toolbar">
            <span aria-live="polite">{pickedDocs.length} selected</span>
            {pickedDocs.length < docsShown.length && (
              <button type="button" className="select-shown" onClick={selectAll}>Select all shown ({docsShown.length})</button>
            )}
            <button type="button" className="bare-icon" disabled={!inTrash && !owned.length} onClick={() => runOnSelected(bulkAction, !inTrash)} title={bulkLabel} aria-label={bulkLabel}>{inTrash ? <RotateCcw size={14} /> : <Trash2 size={14} />}</button>
            {inTrash && <button type="button" className="bare-icon danger" onClick={() => runOnSelected(actions.purge)} title="Delete forever" aria-label="Delete forever"><Trash2 size={14} /></button>}
            {!inTrash && <button type="button" className="bare-icon" onClick={() => runOnSelected((doc) => { if (allStarred || !doc.starred) actions.star(doc); })} title={starLabel} aria-label={starLabel}><Star size={14} /></button>}
            {!inTrash && (
              <span className="bulk-move" onClick={(e) => e.stopPropagation()}>
                <button type="button" className="bare-icon" disabled={!owned.length} onClick={(e) => { e.stopPropagation(); setMenu(null); setMoveMenu(moveMenu === 'bulk' ? null : 'bulk'); }} title="Move to folder" aria-label="Move to folder"><Folder size={14} /></button>
                {moveMenu === 'bulk' && (
                  <div className="doc-popover move-menu" role="menu">
                    <div className="menu-title">Move {plural(owned.length, 'document')} to…</div>
                    <button type="button" role="menuitem" onClick={() => moveSelectedToFolder(null)}><Home size={13} /> Home (no folder)</button>
                    {folderOptions.map((f) => <button key={f.id} type="button" role="menuitem" onClick={() => moveSelectedToFolder(f.id)}><Folder size={13} /> {f.label}</button>)}
                  </div>
                )}
              </span>
            )}
            <button type="button" className="bare-icon" onClick={() => setSelected(new Set())} title="Clear selection" aria-label="Clear selection"><span>✕</span></button>
          </div>
        )}
      </div>

      {inHome && !searching && (crumbs.length > 0) && (
        <nav className="folder-pills" aria-label="Folder path">
          <button type="button" className="pill" onClick={() => goTo(null)}><Home size={13} /> Home</button>
          {crumbs.map((c, i) => (
            <span key={c.id} className="crumb">
              <ChevronRight size={12} className="arrow" />
              {i === crumbs.length - 1
                ? <span className="pill current">{c.name}</span>
                : <button type="button" className="pill" onClick={() => goTo(c.id)}>{c.name}</button>}
            </span>
          ))}
        </nav>
      )}

      <div className="workspace-toolbar">
        <label className="doc-search">
          <Search size={15} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }} placeholder="Search title, description or text…" aria-label="Search documents" />
        </label>
        <div className="toolbar-end">
          {inHome && (
            <>
              <button type="button" className="sort-btn" onClick={() => { setCreating((c) => !c); setFolderError(''); }} title={currentId ? 'Create a folder inside this one' : 'Create a folder'}>
                <FolderPlus size={14} /> New folder
              </button>
              <span className="type-filter" role="group" aria-label="Show">
                <button type="button" className={typeFilter === 'all' ? 'active' : ''} onClick={() => setTypeFilter('all')} aria-pressed={typeFilter === 'all'}>All</button>
                <button type="button" className={typeFilter === 'docs' ? 'active' : ''} onClick={() => setTypeFilter('docs')} aria-pressed={typeFilter === 'docs'}><FileText size={13} /> Documents</button>
                <button type="button" className={typeFilter === 'folders' ? 'active' : ''} onClick={() => setTypeFilter('folders')} aria-pressed={typeFilter === 'folders'}><Folder size={13} /> Folders</button>
              </span>
            </>
          )}
          <button type="button" className="sort-btn" onClick={nextSort} disabled={view === 'recent'} title="Click to change the sort order">
            <ListFilter size={14} /> {view === 'recent' ? 'Last modified' : sortLabel}<ChevronDown size={13} />
          </button>
          <span className="view-toggle" role="group" aria-label="Layout">
            <button type="button" className={layout === 'grid' ? 'active' : ''} onClick={() => chooseLayout('grid')} title="Grid view" aria-label="Grid view" aria-pressed={layout === 'grid'}><Grid2X2 size={15} /></button>
            <button type="button" className={layout === 'list' ? 'active' : ''} onClick={() => chooseLayout('list')} title="List view" aria-label="List view" aria-pressed={layout === 'list'}><List size={15} /></button>
          </span>
        </div>
      </div>

      {inHome && creating && (
        <div className="new-folder-row">
          <FolderPlus size={15} />
          <input
            autoFocus
            type="text"
            value={newName}
            maxLength={200}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') createFolder();
              if (e.key === 'Escape') { setCreating(false); setNewName(''); setFolderError(''); }
            }}
            placeholder={currentId ? `New folder inside “${crumbs[crumbs.length - 1]?.name || ''}”` : 'New folder name'}
            aria-label="New folder name"
            disabled={busy}
          />
          <button type="button" className="primary-btn" onClick={createFolder} disabled={busy || !newName.trim()}>{busy ? 'Creating…' : 'Create'}</button>
          <button type="button" className="secondary-btn" onClick={() => { setCreating(false); setNewName(''); setFolderError(''); }}>Cancel</button>
          {folderError && <span className="field-error" role="alert">{folderError}</span>}
        </div>
      )}

      <div className="docs-section-head">
        <span>{countText}</span>
        <span>{inTrash ? 'Newest first' : `Sorted by ${(view === 'recent' ? 'Last modified' : sortLabel).toLowerCase()}`}</span>
      </div>

      {source == null ? (
        <div className="empty-docs" style={{ textAlign: 'center', padding: '40px' }}>
          <div className="empty-doc-icon"><Clock3 size={24} /></div>
          <h3>Loading your documents…</h3>
          <p style={{ color: 'var(--muted)' }}>Please wait while we load your documents</p>
        </div>
      ) : nothing ? (
        <div className="empty-docs">
          <div className="empty-doc-icon"><FileText size={24} /></div>
          <h3>{searching ? 'Nothing matches that search' : inHome && currentId ? 'This folder is empty' : 'No documents here yet'}</h3>
          <p>{emptyText}</p>
          {!inTrash && !searching && <button type="button" className="primary-btn" onClick={onNew}><Plus size={15} /> Create document</button>}
        </div>
      ) : (
        <div className={layout === 'grid' ? 'document-grid' : 'document-list'}>
          {foldersShown.map((f) => (
            <FolderCard
              key={f.id}
              folder={f}
              layout={layout}
              docCount={docCounts.get(f.id) || 0}
              subCount={childFolders(folders, f.id).length}
              path={searching ? folderLabel(folders, f.id) : ''}
              onOpen={openFolder}
              menuOpen={menu === f.id}
              setMenu={setMenu}
              moveMenuOpen={moveMenu === f.id}
              setMoveMenu={setMoveMenu}
              actions={{ ...actions, userId: me?.id, folders, folderOptions, descendantIds }}
            />
          ))}
          {docsShown.map((d) => (
            <DocumentCard
              key={d.id}
              doc={d}
              layout={layout}
              inTrash={inTrash}
              menuOpen={menu === d.id}
              setMenu={setMenu}
              a={actions}
              selected={selected}
              onSelect={toggleSelect}
              moveDocToFolder={moveDocToFolder}
              folderOptions={folderOptions}
              moveMenuOpen={moveMenu === d.id}
              setMoveMenu={setMoveMenu}
            />
          ))}
          {!inTrash && layout === 'grid' && !searching && typeFilter !== 'folders' && (
            <button type="button" className="new-document-card" onClick={onNew}>
              <span><Plus size={22} /></span><b>Create a new document</b><small>Start with a blank page or template</small>
            </button>
          )}
        </div>
      )}

      <div className="workspace-footer">
        <span><ShieldCheck size={14} /> {local ? 'Drafts stay in this browser. Sign in to share.' : 'Changes are saved to your account as you type'}</span>
        <span>{source ? `${source.length} in ${inTrash ? 'trash' : 'your library'}` : ''}</span>
      </div>

    </div>
  );
}
