import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyOps, diffToOps, transformIndex } from '../ot/ot.js';
import { OtClient } from '../ot/client.js';
import { CLOSE, normUser, openSocket, usersFromJoined } from '../protocol.js';
import Avatar from './Avatar.jsx';
import CursorLayer from './CursorLayer.jsx';
import MouseLayer from './MouseLayer.jsx';
import ShareModal from './ShareModal.jsx';
import SidePanel from './SidePanel.jsx';
import { Bolt, Copy, Crown, Download, Eye, Menu, Panel, Pencil, Share, Trash } from './Icons.jsx';

const RETRY_MS = [500, 1000, 2000, 4000, 8000];
const ROLE_ICON = { OWNER: Crown, EDITOR: Pencil, VIEWER: Eye };
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');

export default function Editor({ doc, token, onExit, onLogout, toast, onToggleNav, onDelete }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [role, setRole] = useState(null);
  const [users, setUsers] = useState([]);
  const [meId, setMeId] = useState(null);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [lastEditor, setLastEditor] = useState(null);
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 1100); // overlay on narrow screens, so start closed there
  const [tab, setTab] = useState('versions');
  const [shareOpen, setShareOpen] = useState(false);
  const [events, setEvents] = useState([]);
  const [cursors, setCursors] = useState({}); // userId -> {id, anchor, head}
  const [scrollTop, setScrollTop] = useState(0);
  const [taWidth, setTaWidth] = useState(0);
  const [pointers, setPointers] = useState({}); // userId -> {id, x, y, t}
  const [scrollH, setScrollH] = useState(0);

  const textRef = useRef('');
  const clientRef = useRef(null);
  const sockRef = useRef(null);
  const taRef = useRef(null);
  const selRef = useRef(null);
  const attempt = useRef(0);
  const disposed = useRef(false);
  const retryTimer = useRef(null);
  const cursorSupported = useRef(true);
  const cursorTimer = useRef(null);
  const mouseSupported = useRef(true);
  const lastMouse = useRef(0);
  const lastSent = useRef('');
  const fromRef = useRef(null);
  const meIdRef = useRef(null);
  const usersRef = useRef([]);
  usersRef.current = users;
  const cb = useRef({});
  cb.current = { onExit, onLogout, toast };

  const addEvent = useCallback((t) => {
    setEvents((e) => [{ id: Math.random(), t, at: new Date() }, ...e].slice(0, 60));
  }, []);
  const nameOf = (id) => usersRef.current.find((u) => u.id === id)?.name || 'Someone';

  // Role unknown (not parsed yet) is treated as "try it": the server still enforces permissions.
  const roleKnown = !!role;
  const canEdit = !roleKnown || role === 'OWNER' || role === 'EDITOR';
  const canShare = !roleKnown || role === 'OWNER';
  const readOnly = status !== 'online' || !canEdit;

  // Move other people's carets when the text changes under them.
  const shiftCursors = useCallback((ops, fromId) => {
    setCursors((c) => {
      const next = {};
      for (const [id, cur] of Object.entries(c)) {
        const stick = fromId != null && id === String(fromId); // the author's caret ends after their own insert
        next[id] = { ...cur, anchor: transformIndex(cur.anchor, ops, stick), head: transformIndex(cur.head, ops, stick) };
      }
      return next;
    });
  }, []);

  // Send my caret, at most ~12 times a second, and only when nothing of mine is unconfirmed.
  const scheduleCursor = useCallback(() => {
    if (!cursorSupported.current || cursorTimer.current) return;
    cursorTimer.current = setTimeout(() => {
      cursorTimer.current = null;
      const ta = taRef.current;
      const sock = sockRef.current;
      const client = clientRef.current;
      if (!ta || !sock?.open || !client || client.pending || document.activeElement !== ta) return;
      const back = ta.selectionDirection === 'backward';
      const anchor = back ? ta.selectionEnd : ta.selectionStart;
      const head = back ? ta.selectionStart : ta.selectionEnd;
      const key = `${anchor}:${head}`;
      if (key === lastSent.current) return;
      lastSent.current = key;
      sock.cursor(anchor, head, client.revision);
    }, 150);
  }, []);

  const applyRemote = useCallback((ops) => {
    shiftCursors(ops, fromRef.current);
    const ta = taRef.current;
    if (ta) {
      selRef.current = {
        s: transformIndex(ta.selectionStart, ops),
        e: transformIndex(ta.selectionEnd, ops),
      };
    }
    textRef.current = applyOps(textRef.current, ops);
    setText(textRef.current);
  }, [shiftCursors]);

  useLayoutEffect(() => {
    const ta = taRef.current;
    if (ta && selRef.current) {
      if (document.activeElement === ta) ta.setSelectionRange(selRef.current.s, selRef.current.e);
      selRef.current = null;
    }
    if (ta) { setTaWidth(ta.clientWidth); setScrollTop(ta.scrollTop); setScrollH(ta.scrollHeight); }
    scheduleCursor();
  }, [text, scheduleCursor]);

  // Caret moves (clicks, arrows, selecting) and window resizes.
  useEffect(() => {
    const onSel = () => { if (document.activeElement === taRef.current) scheduleCursor(); };
    document.addEventListener('selectionchange', onSel);
    const ro = new ResizeObserver(() => { if (taRef.current) setTaWidth(taRef.current.clientWidth); });
    if (taRef.current) ro.observe(taRef.current);
    return () => { document.removeEventListener('selectionchange', onSel); ro.disconnect(); };
  }, [scheduleCursor]);

  // Hide a pointer that has not moved for 3 seconds.
  useEffect(() => {
    const id = setInterval(() => {
      setPointers((p) => {
        const now = Date.now();
        const keys = Object.keys(p);
        const alive = keys.filter((k) => now - p[k].t < 3000);
        if (alive.length === keys.length) return p;
        return Object.fromEntries(alive.map((k) => [k, p[k]]));
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // My pointer over the editor box, at most ~20 times a second.
  const onMouseMove = (e) => {
    if (!mouseSupported.current) return;
    const now = performance.now();
    if (now - lastMouse.current < 50) return;
    const sock = sockRef.current;
    const ta = taRef.current;
    if (!sock?.open || !ta) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !ta.scrollHeight) return;
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top + ta.scrollTop) / ta.scrollHeight;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    lastMouse.current = now;
    sock.mouse(x, y);
  };

  // Escape closes the right panel when it floats over the page.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && window.innerWidth <= 1100) setPanelOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const connect = useCallback(() => {
    if (disposed.current) return;
    setStatus('connecting');
    const sock = openSocket(doc.id, token, {
      onOpen: () => { attempt.current = 0; },
      onMessage: (type, data) => {
        const client = clientRef.current;
        switch (type) {
          case 'joined': {
            console.debug('[collab] joined', data);
            if (client?.pending) cb.current.toast('Connection dropped. Edits that were not confirmed were discarded.', 'warn');
            const self = normUser(data.you);
            let list = usersFromJoined(data);
            if (self && !list.some((u) => u.id === self.id)) list = [self, ...list];
            const mine = list.find((u) => u.id === self?.id);
            const r = data.you?.access ?? data.you?.role ?? mine?.role ?? doc.role ?? null;
            textRef.current = data.text ?? '';
            setText(textRef.current);
            clientRef.current = new OtClient({
              revision: data.revision ?? 0,
              send: (base, ops) => sock.sendOp(base, ops),
              applyRemote,
            });
            setRevision(data.revision ?? 0);
            setPending(false);
            setRole(r ? String(r).toUpperCase() : null);
            setMeId(self?.id ?? null);
            meIdRef.current = self?.id ?? null;
            setCursors({});
            setPointers({});
            lastSent.current = '';
            setUsers(list);
            setStatus('online');
            break;
          }
          case 'ack':
            client?.onAck(data.revision);
            setPending(!!client?.pending);
            setRevision(data.revision);
            scheduleCursor();
            break;
          case 'op':
            fromRef.current = data.from;
            client?.onRemote(data.revision, data.ops);
            fromRef.current = null;
            setRevision(data.revision);
            setLastEditor(nameOf(data.from));
            break;
          case 'cursor': {
            const id = data.from;
            if (id == null || id === meIdRef.current) break;
            const len = textRef.current.length;
            const clamp = (n) => Math.max(0, Math.min(len, Number.isFinite(n) ? n : 0));
            setCursors((c) => ({ ...c, [id]: { id, anchor: clamp(data.anchor), head: clamp(data.head ?? data.anchor) } }));
            break;
          }
          case 'mouse': {
            const id = data.from;
            if (id == null || id === meIdRef.current) break;
            const x = Number(data.x);
            const y = Number(data.y);
            if (!Number.isFinite(x) || !Number.isFinite(y)) break;
            setPointers((p) => ({ ...p, [id]: { id, x, y, t: Date.now() } }));
            break;
          }
          case 'presence_join': {
            const u = normUser(data.user || data);
            if (!u) break;
            setUsers((l) => (l.some((x) => x.id === u.id) ? l : [...l, u]));
            addEvent(`${u.name} joined`);
            break;
          }
          case 'presence_leave': {
            const id = data.userId ?? data.user?.userId ?? data.id;
            addEvent(`${nameOf(id)} left`);
            setCursors((c) => { const n = { ...c }; delete n[id]; return n; });
            setPointers((p) => { const n = { ...p }; delete n[id]; return n; });
            setUsers((l) => l.filter((x) => x.id !== id));
            break;
          }
          case 'presence_update': {
            const u = normUser(data.user || data);
            if (!u) break;
            setUsers((l) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x)));
            addEvent(`${u.name} is now ${cap(u.role) || 'updated'}`);
            break;
          }
          case 'access_changed': {
            const r = String(data.access ?? data.role ?? '').toUpperCase();
            setRole(r || null);
            setUsers((l) => l.map((x) => (x.id === meIdRef.current ? { ...x, role: r } : x)));
            cb.current.toast(`Your access changed to ${cap(r)}`, 'info');
            addEvent(`Your access changed to ${cap(r)}`);
            break;
          }
          case 'error':
            if (data.code === 'UNKNOWN_TYPE') {
              // server does not know this message type yet; stop sending it
              if (String(data.message || '').includes('mouse')) mouseSupported.current = false;
              else cursorSupported.current = false;
            }
            else if (data.code === 'RATE_LIMITED') cb.current.toast('You are typing faster than the server accepts. Some changes may be dropped.', 'warn');
            else if (data.code === 'FORBIDDEN') { cb.current.toast('You can only view this document.', 'warn'); sock.close(4000); }
            else if (data.code === 'BAD_OP') { cb.current.toast('Out of sync with the server. Reconnecting…', 'warn'); sock.close(4000); }
            else cb.current.toast(`${data.code || 'Error'}: ${data.message || ''}`, 'warn');
            break;
          default:
        }
      },
      onClose: (code) => {
        if (disposed.current) return;
        setStatus('offline');
        if (code === CLOSE.TOKEN_EXPIRED) return cb.current.onLogout('Your session expired. Sign in again to continue.');
        if (code === CLOSE.ACCESS_REMOVED) return cb.current.onExit('You no longer have access to that document.');
        if (code === CLOSE.DOC_GONE) return cb.current.onExit('That document was deleted.');
        const delay = code === CLOSE.RATE_LIMITED ? 5000 : RETRY_MS[Math.min(attempt.current++, RETRY_MS.length - 1)];
        retryTimer.current = setTimeout(connect, delay);
      },
    });
    sockRef.current = sock;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, token, applyRemote, addEvent, scheduleCursor]);

  useEffect(() => {
    disposed.current = false;
    connect();
    const keepAlive = setInterval(() => { if (sockRef.current?.open) sockRef.current.ping(); }, 25000);
    return () => {
      disposed.current = true;
      clearInterval(keepAlive);
      clearTimeout(retryTimer.current);
      clearTimeout(cursorTimer.current);
      cursorTimer.current = null;
      sockRef.current?.close();
    };
  }, [connect]);

  const onChange = (e) => {
    const client = clientRef.current;
    if (!client || readOnly) return;
    const next = e.target.value;
    const ops = diffToOps(textRef.current, next);
    textRef.current = next;
    setText(next);
    client.localEdit(ops);
    shiftCursors(ops, null);
    setPending(client.pending);
    scheduleCursor();
  };

  const copy = () => navigator.clipboard?.writeText(textRef.current).then(() => toast('Copied to clipboard', 'ok'), () => toast('Could not copy', 'warn'));
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([textRef.current], { type: 'text/plain' }));
    a.download = `${doc.title || 'document'}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const remote = Object.values(cursors)
    .map((c) => ({ ...c, name: users.find((u) => u.id === c.id)?.name }))
    .filter((c) => c.name);
  const remotePointers = Object.values(pointers)
    .map((p) => ({ ...p, name: users.find((u) => u.id === p.id)?.name }))
    .filter((p) => p.name);

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const RoleIcon = ROLE_ICON[role];
  const shown = users.slice(0, 4);
  const more = users.length - shown.length;
  const live = status === 'online'
    ? `Live · ${users.length || 1} ${users.length > 1 ? 'people' : 'person'} here`
    : status === 'connecting' ? 'Connecting…' : 'Offline, retrying';

  return (
    <div className="editor">
      <header className="topbar">
        <button className="icon-btn" onClick={onToggleNav} aria-label="Toggle documents menu" title="Documents"><Menu /></button>
        <div className="crumbs">
          <span className="muted">Documents</span>
          <span className="sep">/</span>
          <strong className="ellipsis">{doc.title || 'Untitled'}</strong>
        </div>
        <div className="top-right">
          <div className="stack-avatars" aria-label="People in this document">
            {shown.map((u) => <Avatar key={u.id} id={u.id} name={u.id === meId ? `${u.name} (you)` : u.name} size={30} className="ring" />)}
            {more > 0 && <span className="avatar more">+{more}</span>}
          </div>
          <span className={`live ${status}`}><i />{live}</span>
          {roleKnown && (
            <span className="rolepill">{RoleIcon && <RoleIcon width={15} height={15} />}{cap(role)}</span>
          )}
          {canShare && (
            <button className="btn-primary" onClick={() => setShareOpen(true)}><Share width={16} height={16} /> Share</button>
          )}
          {role === 'OWNER' && (
            <button className="icon-btn danger" onClick={() => onDelete(doc)} aria-label="Delete document" title="Delete document"><Trash /></button>
          )}
          <button className={`icon-btn ${panelOpen ? 'on' : ''}`} onClick={() => setPanelOpen((p) => !p)} aria-label="Toggle side panel" aria-pressed={panelOpen}><Panel /></button>
        </div>
      </header>

      <div className="stage">
        <section className="paper">
          <div className="page">
            <div className="page-head">
              <h1 className="doc-title">{doc.title || 'Untitled'}</h1>
              <div className="tools">
                {!canEdit && <span className="chip warn"><Eye width={14} height={14} /> View only</span>}
                <button className="chip" onClick={copy}><Copy width={14} height={14} /> Copy</button>
                <button className="chip" onClick={download}><Download width={14} height={14} /> Download</button>
              </div>
            </div>
            <div className="surface-wrap" onMouseMove={onMouseMove}>
              <textarea
                ref={taRef}
                className="surface"
                value={text}
                onChange={onChange}
                onScroll={(e) => { setScrollTop(e.target.scrollTop); setScrollH(e.target.scrollHeight); }}
                readOnly={readOnly}
                spellCheck
                aria-label="Document text"
                placeholder={status !== 'online' ? '' : canEdit ? 'Start writing. Everyone here sees it as you type.' : 'This document is view only.'}
              />
              <CursorLayer text={text} cursors={remote} width={taWidth} scrollTop={scrollTop} />
              <MouseLayer pointers={remotePointers} width={taWidth} scrollTop={scrollTop} scrollHeight={scrollH} />
            </div>
          </div>
          <footer className="statusbar">
            <span className={`sync ${pending ? 'saving' : ''}`}><Bolt width={14} height={14} />{status !== 'online' ? 'Not connected' : pending ? 'Saving…' : 'All changes synced'}</span>
            <span>{words} {words === 1 ? 'word' : 'words'}</span>
            <span>{text.length} characters</span>
            <span className="grow" />
            {lastEditor && <span>Last edit by {lastEditor}</span>}
            <span>Revision {revision}</span>
          </footer>
        </section>

        {panelOpen && <div className="scrim side-scrim show" onClick={() => setPanelOpen(false)} />}
        {panelOpen && (
          <SidePanel tab={tab} setTab={setTab} docId={doc.id} users={users} meId={meId} events={events} canEdit={canEdit} toast={toast} onClose={() => setPanelOpen(false)} />
        )}
      </div>

      {shareOpen && <ShareModal docId={doc.id} onClose={() => setShareOpen(false)} toast={toast} />}
    </div>
  );
}
