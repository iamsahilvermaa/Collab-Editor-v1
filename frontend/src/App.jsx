import { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { api, getToken, setToken } from './api.js';
import { getTheme, setTheme } from './theme.js';
import Login from './components/Login.jsx';
import Sidebar from './components/Sidebar.jsx';
import Workspace from './components/Workspace.jsx';
import Editor from './components/Editor.jsx';
import NewDocModal from './components/NewDocModal.jsx';
import DocDetailsModal from './components/DocDetailsModal.jsx';
import ShareModal from './components/ShareModal.jsx';
import ShortcutsModal from './components/ShortcutsModal.jsx';
import ProfileModal from './components/ProfileModal.jsx';
import InviteDialog from './components/InviteDialog.jsx';
import Toasts from './components/Toasts.jsx';
import { clearLegacyDrafts } from './editing/legacyDrafts.js';
import { clearAllBackups, hasAnyBackup } from './rich/localBackup.js';

const NAV_KEY = 'collab.sidebar';
const readCollapsed = () => {
  try { return localStorage.getItem(NAV_KEY) === 'collapsed'; } catch { return false; }
};

export default function App() {
  const [verificationToken, setVerificationToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('verify') || new URLSearchParams(window.location.search).get('verify'));
  const [invite,setInvite] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('invite'));
  const [pendingInvites,setPendingInvites]=useState([]);
  const [token, setTok] = useState(getToken());
  const [theme, setThemeState] = useState(getTheme);
  const [docs, setDocs] = useState(null);
  const [trash, setTrash] = useState(null);
  const [folders, setFolders] = useState([]);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [view, setView] = useState('all'); // all | recent | modified | starred | mine | shared | trash
  const [details, setDetails] = useState(null); // doc being renamed / described
  const [shareDoc, setShareDoc] = useState(null);
  const [active, setActive] = useState(null); // {id, title, role}
  const [me, setMe] = useState(null);
  useEffect(() => { clearLegacyDrafts(); }, []); // text kept on this device by older versions of the editor
  const [toasts, setToasts] = useState([]);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [newOpen, setNewOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const pendingImport = useRef(null); // a file dropped on the sign-in page

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setThemeState(next);
  };
  const toggleNav = useCallback(() => setCollapsed((c) => {
    try { localStorage.setItem(NAV_KEY, c ? 'open' : 'collapsed'); } catch { /* ignore */ }
    return !c;
  }), []);

  const logout = useCallback((msg) => {
    const finish = () => {
      setToken(null); setTok(null); setActive(null); setDocs(null); setTrash(null); setView('all'); setMe(null);
      if (typeof msg === 'string' && msg) toast(msg, 'warn');
    };
    // Session expiry (a message): unsent changes stay on this device and come back after signing in again.
    if (typeof msg === 'string') { finish(); return; }
    // Explicit sign-out: unsent text must not stay on a shared computer, so ask first, then remove it.
    hasAnyBackup().then((has) => {
      if (has && !confirm('You have changes that are not saved to the server yet. Sign out and discard them?')) return;
      finish();
      setTimeout(() => { clearAllBackups(); }, 500); // after the editor closed (it writes a last copy)
    });
  }, [toast]);

const guard = useCallback((err) => {
  if (err.status === 401) logout('Your session expired. Sign in again to continue.');
  else {
    console.error('API Error:', err);
    toast(err.message || 'An error occurred while loading data', 'warn');
  }
}, [logout, toast]);

  const loadDocs = useCallback(() => {
    // Determine options based on current view
    let options = {};
    if (view === 'mine') {
      options.ownedByMe = true;
    } else if (view === 'shared') {
      options.sharedWithMe = true;
    } else if (view === 'recent') {
      options.limit = 10; // Show recent 10 documents
    }
    // For 'all', 'starred', and 'trash' views, no special options needed (trash has its own API call)
    return api.listDocs(options).then(setDocs).catch(guard);
  }, [guard, view]);
  const loadTrash = useCallback(() => api.listTrash().then(setTrash).catch(guard), [guard]);
  const loadFolders = useCallback(() => api.listFolders().then(setFolders).catch(guard), [guard]);
  const reload = useCallback(() => Promise.all([loadDocs(), loadTrash(), loadFolders()]), [loadDocs, loadTrash, loadFolders]);

  const open = useCallback((d) => setActive({ id: d.id, title: d.title, role: d.role }), []);

  // A text file dropped on the sign-in page becomes a new document (plain text only).
  const importFile = useCallback(async (file) => {
    try {
      if (file.size > 900_000) throw new Error('That file is too large to import (about 900 KB at most).');
      const text = (await file.text()).replace(/\r\n?/g, '\n'); // the text box always uses \n
      if (text.includes('\u0000')) throw new Error('Only plain-text files can be imported.');
      const title = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 200) || 'Imported document';
      const d = await api.createDoc(title, '', text, '');
      await loadDocs();
      toast(`Imported ${file.name}`, 'ok');
      open({ id: d.id, title: d.title ?? title, role: 'OWNER' });
    } catch (err) { guard(err); }
  }, [loadDocs, toast, guard, open]);

  useEffect(() => {
    if (!token) return;
    reload();
    Promise.all([api.me(),api.profile().catch(()=>({}))]).then(([account,profile])=>setMe({...account,...profile})).catch(guard);
    const file = pendingImport.current;
    pendingImport.current = null;
    if (file) importFile(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // A verification link opens a password-choice form; no automatic login.
  useEffect(() => {
    if (verificationToken) window.history.replaceState({}, '', window.location.pathname);
  }, [verificationToken]);

  const exit = useCallback((msg) => {
    setActive(null);
    if (msg) toast(msg, 'warn');
    reload();
  }, [toast, reload]);

  const create = async (title, description, content, templateName) => {
    try {
      const d = await api.createDoc(title, description, content, templateName);
      setNewOpen(false);
      await loadDocs();
      open({ id: d.id, title: d.title ?? title, role: 'OWNER' });
    } catch (err) { guard(err); }
  };

  // Moves to trash (nothing is lost; Trash can restore it).
  const remove = async (d) => {
    try {
      await api.deleteDoc(d.id);
      toast('Moved to trash', 'ok');
      if (active?.id === d.id) setActive(null);
      reload();
    } catch (err) { guard(err); }
  };

  const restore = async (d) => {
    try { await api.restoreDoc(d.id); toast('Document restored', 'ok'); reload(); } catch (err) { guard(err); }
  };

  const bulkTrash = async (ids) => {
    try {
      await api.bulkTrash(ids);
      toast('Moved to trash', 'ok');
      reload();
    } catch (err) { guard(err); }
  };

  const bulkRestore = async (ids) => {
    try {
      const restored = await api.bulkRestore(ids);
      toast('Documents restored', 'ok');
      await loadDocs();
      // Open the first restored document if any
      if (restored.length > 0) {
        open({ id: restored[0].id, title: restored[0].title, role: restored[0].role });
      }
    } catch (err) { guard(err); }
  };

  const bulkDeletePermanently = async (ids) => {
    try {
      await api.bulkDeletePermanently(ids);
      toast('Documents deleted forever', 'ok');
      loadTrash();
    } catch (err) { guard(err); }
  };

  const bulkMoveToFolder = async (ids, folderId) => {
    try {
      await api.bulkMoveToFolder(ids, folderId);
      toast('Moved to folder', 'ok');
      reload();
    } catch (err) { guard(err); }
  };

  const purge = async (d) => {
    if (!confirm(`Delete "${d.title}" forever? This cannot be undone.`)) return;
    try { await api.purgeDoc(d.id); toast('Document deleted forever', 'ok'); loadTrash(); } catch (err) { guard(err); }
  };

  const duplicate = async (d) => {
    try {
      const copy = await api.duplicateDoc(d.id);
      toast('Copy created', 'ok');
      await loadDocs();
      open({ id: copy.id, title: copy.title, role: 'OWNER' });
    } catch (err) { guard(err); }
  };

  const star = async (d) => {
    const on = !d.starred;
    setDocs((l) => l && l.map((x) => (x.id === d.id ? { ...x, starred: on } : x))); // optimistic
    try { await api.starDoc(d.id, on); }
    catch (err) { setDocs((l) => l && l.map((x) => (x.id === d.id ? { ...x, starred: !on } : x))); guard(err); }
  };

  const saveDetails = async (d, fields) => {
    try {
      const res = await api.updateDoc(d.id, fields);
      setDocs((l) => l && l.map((x) => (x.id === d.id ? { ...x, title: res.title, description: res.description, updatedAt: res.updatedAt } : x)));
      setActive((a) => (a && a.id === d.id ? { ...a, title: res.title } : a));
      setDetails(null);
      toast('Saved', 'ok');
    } catch (err) { guard(err); }
  };

  // Someone renamed the open document: every connected person sees the new title at once.
  const remoteTitle = useCallback((id, title) => {
    setDocs((l) => l && l.map((x) => (x.id === id ? { ...x, title } : x)));
    setActive((a) => (a && a.id === id ? { ...a, title } : a));
  }, []);

  // The editor shows the live list entry (so renames and stars appear at once).
  const activeDoc = active ? { ...active, ...(docs || []).find((x) => x.id === active.id) } : null;

  const chooseView = (v) => {
    setView(v);
    setActive(null);
    if (v === 'trash') loadTrash();
  };

  // File shortcuts: Alt+Shift + key. Plain Alt+letter opens browser menus, and Ctrl+N / Ctrl+O belong
  // to the browser. We match on the physical key (e.code) so layouts and macOS Option work.
  const shortcutRef = useRef(null);
  shortcutRef.current = (code) => {
    const doc = activeDoc;
    const table = {
      KeyN: () => setNewOpen(true),
      KeyO: () => toggleNav(),
      KeyD: () => doc && duplicate(doc),
      KeyR: () => doc && ['OWNER','EDITOR'].includes(doc.role) && setDetails(doc),
      KeyS: () => doc && star(doc),
    };
    const run = table[code];
    if (!run) return false;
    run();
    return true;
  };
  useEffect(() => {
    if (!token) return undefined;
    const onKey = (e) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (shortcutRef.current(e.code)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true); // capture: runs before the text box or the browser's own handling
    return () => window.removeEventListener('keydown', onKey, true);
  }, [token]);

  const closeInvite = useCallback(() => {setInvite(null);const url=new URL(window.location.href);url.hash='';window.history.replaceState({},'',url);},[]);
  const inviteAuthLost = useCallback(()=>logout('Sign in to accept your invitation.'),[logout]);
  const acceptedInvite = async (res) => { setPendingInvites(old=>old.filter(x=>x.token!==invite));closeInvite();setView('all');setActive(null);try{setDocs(await api.listDocs());toast(`${res.title} is available on your dashboard`,'ok');}catch(e){guard(e);} };
  useEffect(()=>{if(!token){setPendingInvites([]);return;}let live=true;const refresh=()=>api.pendingInvites().then(rows=>{if(live)setPendingInvites(rows);}).catch(()=>{});refresh();const timer=setInterval(refresh,30000);return()=>{live=false;clearInterval(timer);};},[token]);
  const declinedInvite = async () => {await api.declineInvite(invite);setPendingInvites(old=>old.filter(x=>x.token!==invite));closeInvite();};
  useEffect(()=>{const change=()=>{const v=new URLSearchParams(window.location.hash.slice(1)).get('invite');if(v)setInvite(v);};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);},[]);

  if (!token || verificationToken) {
    return (
      <>
        <Login verificationToken={verificationToken} onVerificationDone={() => { setVerificationToken(null); setToken(null); setTok(null); }} onLogin={(t, file) => { pendingImport.current = file || null; setToken(t); setTok(t); }} />
        <Toasts items={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const moveToFolder = async (id, folderId) => {
    try {
      await api.moveDoc(id, folderId);
      toast('Moved', 'ok');
      setDocs((l) => l && l.map((x) => (x.id === id ? { ...x, folderId } : x)));
      loadDocs();
    } catch (err) { guard(err); }
  };

  const actions = {
    open,
    star,
    duplicate,
    restore,
    purge,
    share: setShareDoc,
    details: setDetails,
    trash: remove,
    moveToFolder,
    // Folder methods
    renameFolder: async (folderId, name) => {
      await api.renameFolder(folderId, name);
      await reload();
    },
    moveFolder: async (folderId, parentId) => {
      await api.moveFolder(folderId, parentId);
      await reload();
    },
    deleteFolder: async (folderId) => {
      await api.deleteFolder(folderId);
      await reload();
    },
    bulkTrash,
    bulkRestore,
    bulkDeletePermanently,
    bulkMoveToFolder,
  };
  const [topTitle] = [view];

  return (
    <div className={`app ${theme}`}>
      <Sidebar
        view={view} inEditor={!!active} onView={chooseView} onNew={() => setNewOpen(true)} onHelp={() => setHelpOpen(true)}
        me={me} onLogout={logout} onProfile={() => setProfileOpen(true)} collapsed={collapsed} onToggle={toggleNav}
      />
      <main className={`main-area ${active ? 'editing' : ''}`}>
        {active ? (
          <Editor
            key={active.id} doc={activeDoc} token={token} theme={theme} onTheme={toggleTheme}
            onExit={exit} onLogout={logout} toast={toast} onDelete={remove} onDetails={setDetails}
            onStar={star} onTitle={remoteTitle} onShare={setShareDoc} onDuplicate={duplicate} onShortcuts={() => setHelpOpen(true)}
          />
        ) : (
          <>
            <header className="topbar">
              <div className="breadcrumbs"><span>Workspace</span><b>{topTitle === 'all' ? 'Home' : topTitle[0].toUpperCase() + topTitle.slice(1)}</b></div>
              <div className="topbar-actions">
                <button type="button" className="bare-icon theme-toggle" onClick={toggleTheme} title={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`} aria-label={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`}>
                  {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
                </button>
              </div>
            </header>
            {pendingInvites.length>0&&<section className="dashboard-invites"><h3>Pending invitations ({pendingInvites.length})</h3>{pendingInvites.map(i=><div className="dashboard-invite" key={i.token}><div><strong>{i.title}</strong><small>{i.ownerName} · {i.role.toLowerCase()}</small></div><button type="button" className="secondary-btn" onClick={()=>setInvite(i.token)}>Review</button></div>)}</section>}
            <Workspace view={view} docs={docs} trash={trash} folders={folders} foldersLoaded={foldersLoaded} onNew={() => setNewOpen(true)} actions={actions} />
          </>
        )}
      </main>
      {profileOpen && me && <ProfileModal me={me} onClose={() => setProfileOpen(false)} onUpdated={value=>setMe(old=>({...old,...value}))} toast={toast} />}
      {details && <DocDetailsModal doc={details} onSave={saveDetails} onClose={() => setDetails(null)} />}
      {invite && <InviteDialog invite={invite} onClose={closeInvite} onAccepted={acceptedInvite} onDeclined={declinedInvite} onAuthLost={inviteAuthLost} />}
      {shareDoc && <ShareModal doc={shareDoc} onClose={() => setShareDoc(null)} toast={toast} />}
      {helpOpen && <ShortcutsModal onClose={() => setHelpOpen(false)} />}
      {newOpen && <NewDocModal onCreate={create} onClose={() => setNewOpen(false)} />}
      <Toasts items={toasts} onDismiss={dismissToast} />
    </div>
  );
}
