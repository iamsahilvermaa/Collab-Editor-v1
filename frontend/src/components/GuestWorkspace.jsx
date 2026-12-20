import { useEffect, useMemo, useState } from 'react';
import Editor from './OnDemandEditor.jsx';
import Sidebar from './Sidebar.jsx';
import Workspace from './Workspace.jsx';
import WorkspaceTopbar from './WorkspaceTopbar.jsx';
import NewDocModal from './NewDocModal.jsx';
import DocDetailsModal from './DocDetailsModal.jsx';
import ShortcutsModal from './ShortcutsModal.jsx';
import FileImport from './FileImport.jsx';
import { descendantIds } from '../docs/listing.js';
import { guestTemplate, readGuestFolders, writeGuestFolders } from '../docs/guestDrafts.js';
import { htmlText, toEditorHtml } from '../rich/html.js';
import './guestWorkspace.css';

const USER = { id: 'guest' };
const iso = ms => new Date(Number.isFinite(ms) ? ms : 0).toISOString();
const guestDoc = (draft, preview = '') => ({
  id: draft.id, title: draft.title, description: draft.description, role: 'OWNER', ownerId: USER.id,
  starred: !!draft.starred, folderId: draft.folderId || null, localText: preview, preview: preview.slice(0, 180),
  updatedAt: iso(draft.updatedAt), createdAt: iso(draft.createdAt ?? draft.updatedAt), deletedAt: draft.deletedAt ? iso(draft.deletedAt) : null,
});

export default function GuestWorkspace({ theme, onTheme, drafts, draft, status, hasUnsaved, onOpen, onCreate, onEdit, onPurge, onSignIn, onShare, onImport, collapsed, onToggle, toast }) {
  const [view, setView] = useState('all');
  const [newOpen, setNewOpen] = useState(false);
  const [details, setDetails] = useState(null);
  const [help, setHelp] = useState(false);
  const [folders, setFolders] = useState(readGuestFolders);
  const rows = useMemo(() => draft ? [] : drafts.map(d => guestDoc(d, htmlText(toEditorHtml(d.html)))), [draft, drafts]);
  useEffect(() => {
    if (!hasUnsaved) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  const doc = draft ? guestDoc(draft) : null;
  const open = row => onOpen(row.id);
  const choose = next => { setView(next); onOpen(null); };
  const create = (title, description, _content, template) => {
    onCreate(title, guestTemplate(template), { description });
    setNewOpen(false);
  };
  const duplicate = row => {
    const original = drafts.find(d => d.id === row.id);
    if (original) onCreate(`${original.title} (copy)`, original.html, { description: original.description, size: original.size, setup: original.setup });
  };
  const trash = row => {
    onEdit(row.id, { deletedAt: Date.now() });
    if (doc?.id === row.id) onOpen(null);
  };
  const purge = row => {
    if (window.confirm(`Permanently delete “${row.title}” from this browser?`)) onPurge(row.id);
  };
  function saveFolders(next) {
    writeGuestFolders(next);
    setFolders(next);
  }
  const editFolders = update => {
    try { saveFolders(update()); }
    catch { toast('Folder changes could not be saved in this browser.', 'warn'); }
  };
  const actions = {
    open, duplicate, trash, purge, details: setDetails, share: row => onShare(row.id),
    star: row => onEdit(row.id, { starred: !row.starred }),
    restore: row => onEdit(row.id, { deletedAt: null }),
    moveToFolder: (id, folderId) => onEdit(id, { folderId }),
    createFolder: (name, parentId) => {
      const now = new Date().toISOString();
      saveFolders([...folders, { id: crypto.randomUUID(), name, parentId, ownerId: USER.id, createdAt: now, updatedAt: now }]);
    },
    renameFolder: folder => {
      const name = window.prompt('Folder name', folder.name)?.trim().slice(0, 200);
      if (name) editFolders(() => folders.map(f => f.id === folder.id ? { ...f, name, updatedAt: new Date().toISOString() } : f));
    },
    moveFolder: (id, parentId) => {
      if (id === parentId || descendantIds(folders, id).includes(parentId)) return;
      editFolders(() => folders.map(f => f.id === id ? { ...f, parentId, updatedAt: new Date().toISOString() } : f));
    },
    deleteFolder: folder => {
      if (!window.confirm(`Delete “${folder.name}”? Its contents will move to the parent folder.`)) return;
      try {
        saveFolders(folders.filter(f => f.id !== folder.id).map(f => f.parentId === folder.id ? { ...f, parentId: folder.parentId } : f));
        drafts.filter(d => d.folderId === folder.id).forEach(d => onEdit(d.id, { folderId: folder.parentId }));
      } catch { toast('Folder changes could not be saved in this browser.', 'warn'); }
    },
  };

  useEffect(() => {
    const listener = e => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      const shortcuts = { KeyN: () => setNewOpen(true), KeyO: onToggle,
        KeyD: doc && (() => duplicate(doc)), KeyR: doc && (() => setDetails(doc)), KeyS: doc && (() => actions.star(doc)) };
      if (shortcuts[e.code]) { e.preventDefault(); shortcuts[e.code](); }
    };
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  });

  const account = <button type="button" className="secondary-btn codocs-sign-in" onClick={onSignIn}>Sign in / Sign up</button>;
  return <div className={`app ${theme}`}>
    <Sidebar guest view={view} inEditor={!!doc} onView={choose} onNew={() => setNewOpen(true)} onHelp={() => setHelp(true)}
      onProfile={onSignIn} collapsed={collapsed} onToggle={onToggle} />
    <main className={`main-area ${doc ? 'editing' : ''}`}>
      {doc ? <Editor key={doc.id} doc={doc} theme={theme} onTheme={onTheme} toast={toast}
        localDraft={draft} localSaved={status === 'saved'} onLocalChange={fields => onEdit(doc.id, fields)} onExit={() => onOpen(null)}
        onDelete={trash} onDetails={setDetails} onStar={actions.star} onShare={actions.share} onDuplicate={duplicate}
        onShortcuts={() => setHelp(true)} fileImport={<FileImport onImport={onImport} />} />
        : <>
          <WorkspaceTopbar view={view} theme={theme} onTheme={onTheme} onImport={onImport}>{account}</WorkspaceTopbar>
          <Workspace local me={USER} view={view} docs={rows.filter(d => !d.deletedAt)} trash={rows.filter(d => d.deletedAt)}
            folders={folders} foldersLoaded onNew={() => setNewOpen(true)} actions={actions} />
        </>}
    </main>
    {newOpen && <NewDocModal onCreate={create} onClose={() => setNewOpen(false)} />}
    {details && <DocDetailsModal doc={details} onClose={() => setDetails(null)} onSave={(row, fields) => { onEdit(row.id, fields); setDetails(null); }} />}
    {help && <ShortcutsModal onClose={() => setHelp(false)} />}
  </div>;
}
