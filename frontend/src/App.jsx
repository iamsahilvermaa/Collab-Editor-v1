import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Login from './components/Login.jsx';
import Sidebar from './components/Sidebar.jsx';
import Editor from './components/Editor.jsx';
import NewDocModal from './components/NewDocModal.jsx';
import DocDetailsModal from './components/DocDetailsModal.jsx';
import ProfileModal from './components/ProfileModal.jsx';
import Toasts from './components/Toasts.jsx';
import { File, Menu } from './components/Icons.jsx';

const isMobile = () => window.matchMedia('(max-width: 860px)').matches;

export default function App() {
  const [token, setTok] = useState(getToken());
  const [docs, setDocs] = useState(null);
  const [trash, setTrash] = useState(null);
  const [view, setView] = useState('all');
  const [details, setDetails] = useState(null); // doc being renamed / described
  const [active, setActive] = useState(null); // {id, title, role}
  const [me, setMe] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [navOpen, setNavOpen] = useState(() => !isMobile()); // desktop: open, phone: closed
  const [newOpen, setNewOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const logout = useCallback((msg) => {
    setToken(null); setTok(null); setActive(null); setDocs(null); setTrash(null); setView('all'); setMe(null);
    if (typeof msg === 'string' && msg) toast(msg, 'warn');
  }, [toast]);

  const guard = useCallback((err) => {
    if (err.status === 401) logout('Your session expired. Sign in again to continue.');
    else toast(err.message, 'warn');
  }, [logout, toast]);

  const loadDocs = useCallback(() => api.listDocs().then(setDocs).catch(guard), [guard]);
  const loadTrash = useCallback(() => api.listTrash().then(setTrash).catch(guard), [guard]);
  const reload = useCallback(() => Promise.all([loadDocs(), loadTrash()]), [loadDocs, loadTrash]);

  useEffect(() => {
    if (!token) return;
    reload();
    api.me().then(setMe).catch(() => {});
  }, [token, reload]);

  // Link from the verification email: ?verify=TOKEN activates the account and signs in.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('verify');
    if (!v) return;
    window.history.replaceState({}, '', window.location.pathname);
    api.verifyEmail(v)
      .then((res) => {
        if (res?.token) { setToken(res.token); setTok(res.token); toast('Email verified. Welcome!', 'ok'); }
      })
      .catch((e) => toast(e.message || 'That link is invalid or expired.', 'warn'));
  }, [toast]);

  // Crossing the phone breakpoint resets the left menu: open on desktop, closed on phones.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 860px)');
    const onChange = () => setNavOpen(!mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Escape closes the left menu when it is a drawer over the page.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && isMobile()) setNavOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const open = (d) => { setActive({ id: d.id, title: d.title, role: d.role }); if (isMobile()) setNavOpen(false); };
  const exit = useCallback((msg) => {
    setActive(null);
    if (msg) toast(msg, 'warn');
    loadDocs();
  }, [toast, loadDocs]);

  const create = async (title, description) => {
    try {
      const d = await api.createDoc(title, description);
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

  // The editor shows the live list entry (so renames and stars appear at once).
  const activeDoc = active ? { ...active, ...(docs || []).find((x) => x.id === active.id) } : null;

  if (!token) {
    return (<><Login onLogin={(t) => { setToken(t); setTok(t); }} /><Toasts items={toasts} /></>);
  }

  return (
    <div className={`app ${navOpen ? '' : 'nav-closed'}`}>
      <Sidebar
        docs={docs} trash={trash} activeId={active?.id} onOpen={open} onNew={() => setNewOpen(true)}
        view={view} onView={(v) => { setView(v); if (v === 'trash') loadTrash(); }}
        onStar={star} onDuplicate={duplicate} onDetails={setDetails} onTrash={remove} onRestore={restore} onPurge={purge}
        me={me} onLogout={logout} onProfile={() => setProfileOpen(true)} open={navOpen} onClose={() => setNavOpen(false)}
      />
      <main className="main">
        {active ? (
          <Editor
            key={active.id} doc={activeDoc} token={token} onExit={exit} onLogout={logout}
            toast={toast} onToggleNav={() => setNavOpen((o) => !o)} onDelete={remove}
            onDetails={setDetails} onStar={star}
          />
        ) : (
          <div className="empty">
            {!navOpen && <button className="icon-btn menu-fab" onClick={() => setNavOpen(true)} aria-label="Open documents"><Menu /></button>}
            <span className="logo big"><File /></span>
            <h1>Pick a document to start writing</h1>
            <p className="muted">Open one from the list, or create a new document and invite someone to type in it with you.</p>
            <button className="btn-primary" onClick={() => setNewOpen(true)}>New document</button>
          </div>
        )}
      </main>
      {profileOpen && me && <ProfileModal me={me} onClose={() => setProfileOpen(false)} onUpdated={setMe} toast={toast} />}
      {details && <DocDetailsModal doc={details} onSave={saveDetails} onClose={() => setDetails(null)} />}
      {newOpen && <NewDocModal onCreate={create} onClose={() => setNewOpen(false)} />}
      <Toasts items={toasts} />
    </div>
  );
}
