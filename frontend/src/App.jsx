import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import Login from './components/Login.jsx';
import Sidebar from './components/Sidebar.jsx';
import Editor from './components/Editor.jsx';
import NewDocModal from './components/NewDocModal.jsx';
import Toasts from './components/Toasts.jsx';
import { File, Menu } from './components/Icons.jsx';

const isMobile = () => window.matchMedia('(max-width: 860px)').matches;

export default function App() {
  const [token, setTok] = useState(getToken());
  const [docs, setDocs] = useState(null);
  const [active, setActive] = useState(null); // {id, title, role}
  const [me, setMe] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [navOpen, setNavOpen] = useState(() => !isMobile()); // desktop: open, phone: closed
  const [newOpen, setNewOpen] = useState(false);

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const logout = useCallback((msg) => {
    setToken(null); setTok(null); setActive(null); setDocs(null); setMe(null);
    if (typeof msg === 'string' && msg) toast(msg, 'warn');
  }, [toast]);

  const guard = useCallback((err) => {
    if (err.status === 401) logout('Your session expired. Sign in again to continue.');
    else toast(err.message, 'warn');
  }, [logout, toast]);

  const loadDocs = useCallback(() => api.listDocs().then(setDocs).catch(guard), [guard]);

  useEffect(() => {
    if (!token) return;
    loadDocs();
    api.me().then(setMe).catch(() => {});
  }, [token, loadDocs]);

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

  const create = async (title) => {
    try {
      const d = await api.createDoc(title);
      setNewOpen(false);
      await loadDocs();
      open({ id: d.id, title: d.title ?? title, role: 'OWNER' });
    } catch (err) { guard(err); }
  };

  const remove = async (d) => {
    if (!confirm(`Delete "${d.title}"? This cannot be undone.`)) return;
    try { await api.deleteDoc(d.id); toast('Document deleted', 'ok'); setActive(null); loadDocs(); }
    catch (err) { guard(err); }
  };

  if (!token) {
    return (<><Login onLogin={(t) => { setToken(t); setTok(t); }} /><Toasts items={toasts} /></>);
  }

  return (
    <div className={`app ${navOpen ? '' : 'nav-closed'}`}>
      <Sidebar
        docs={docs} activeId={active?.id} onOpen={open} onNew={() => setNewOpen(true)}
        me={me} onLogout={logout} open={navOpen} onClose={() => setNavOpen(false)}
      />
      <main className="main">
        {active ? (
          <Editor
            key={active.id} doc={active} token={token} onExit={exit} onLogout={logout}
            toast={toast} onToggleNav={() => setNavOpen((o) => !o)} onDelete={remove}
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
      {newOpen && <NewDocModal onCreate={create} onClose={() => setNewOpen(false)} />}
      <Toasts items={toasts} />
    </div>
  );
}
