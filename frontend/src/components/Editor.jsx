import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { applyOps, del, diffToOps, transformIndex } from '../ot/ot.js';
import { OtClient } from '../ot/client.js';
import {
  BEAT_MS, beatDraft, chooseBase, clearDraft, draftKey, findOrphanDrafts, rebaseLocal, releaseDraft, writeDraft,
} from '../editing/merge.js';
import { CLOSE, normUser, openSocket, usersFromJoined } from '../protocol.js';
import Avatar from './Avatar.jsx';
import CursorLayer from './CursorLayer.jsx';
import MouseLayer from './MouseLayer.jsx';
import SidePanel from './SidePanel.jsx';
import Toolbar from './Toolbar.jsx';
import FindBar from './FindBar.jsx';
import FindLayer from './FindLayer.jsx';
import { ACTIONS, headingAt, headingsIn, insertText } from '../editing/format.js';
import { UndoHistory, invert } from '../editing/history.js';
import { findMatches, nextIndex, replaceOps } from '../editing/find.js';
import { ZOOMS, loadView, saveView, viewStyle } from '../editing/viewPrefs.js';
import {
  ArrowLeft, CheckCircle2, ChevronRight, Clock3, Cloud, Copy, Download, Eye, History, ListFilter, Moon, MoreHorizontal,
  PanelRightClose, PanelRightOpen, Printer, Search, Share2, Star, Sun, Trash2, Users, Wifi, WifiOff, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Crown, Pencil } from './Icons.jsx';
import { fmtWhen } from '../docs/listing.js';
import { DurableTracker } from '../editing/durable.js';
import { TypingSender, activeTypers, pruneTypers, typingLabel } from '../editing/typing.js';

const RETRY_MS = [500, 1000, 2000, 4000, 8000];
const ROLE_ICON = { OWNER: Crown, EDITOR: Pencil, VIEWER: Eye };
const STALL_MS = 8000; // an edit unconfirmed this long counts as stuck
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');

export default function Editor({ doc, token, theme, onTheme, onExit, onLogout, toast, onDelete, onDetails, onStar, onTitle, onShare, onDuplicate, onShortcuts }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [role, setRole] = useState(null);
  const [users, setUsers] = useState([]);
  const [meId, setMeId] = useState(null);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [lastEditor, setLastEditor] = useState(null);
  const [savedAt, setSavedAt] = useState(null); // when the last pending edit was acknowledged
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 1020); // overlay on narrow screens, so start closed there
  const [tab, setTab] = useState('versions');
  const [menuOpen, setMenuOpen] = useState(false); // the "more" menu next to the title
  const [events, setEvents] = useState([]);
  const [cursors, setCursors] = useState({}); // userId -> {id, anchor, head}
  const [scrollTop, setScrollTop] = useState(0);
  const [taWidth, setTaWidth] = useState(0);
  const [pointers, setPointers] = useState({}); // userId -> {id, x, y, t}
  const [scrollH, setScrollH] = useState(0);
  const [heading, setHeading] = useState(0); // heading level of the line at the caret (0 = normal)
  const [view, setView] = useState(loadView); // font, size, zoom, spacing, alignment: only for this browser
  const [hist, setHist] = useState({ undo: 0, redo: 0 }); // how many undo / redo steps exist
  const [find, setFind] = useState(null); // null = closed, else {query, replace, matchCase, showReplace, index, focus}
  const [reveal, setReveal] = useState(0); // bumps when the user jumps to a match
  const [ready, setReady] = useState(false); // first join done: the text box can take input (also while offline)
  const [unsynced, setUnsynced] = useState(false); // I have edits the server has not confirmed
  const [stalled, setStalled] = useState(false); // an edit has been waiting for the server too long
  const [draftFailed, setDraftFailed] = useState(false); // could not keep a copy on this device
  const [typers, setTypers] = useState({}); // userId -> time of the last "typing" signal
  const [held, setHeld] = useState(null); // my edits that could not be re-applied (I lost edit rights)

  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending) setSavedAt(new Date());
    wasPending.current = pending;
  }, [pending]);

  const textRef = useRef('');
  const baseRef = useRef(''); // the text the server last confirmed to me (everything else is mine, unsaved)
  const tabId = useRef(Math.random().toString(36).slice(2, 10));
  const draftTimer = useRef(null);
  const pendingSince = useRef(0);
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
  const histRef = useRef(null);
  if (!histRef.current) histRef.current = new UndoHistory();
  const trackerRef = useRef(null); // DurableTracker: what the server has saved, so a server crash cannot eat accepted edits
  const typingRef = useRef(null); // TypingSender: tells others when I type
  if (!typingRef.current) {
    // The timers are wrapped because browsers refuse setTimeout/clearTimeout when they are called as methods of
    // another object ("Illegal invocation"), and TypingSender calls them that way.
    typingRef.current = new TypingSender({
      send: (on) => { const k = sockRef.current; if (k?.open) k.typing(on); },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id),
    });
  }
  const actRef = useRef(null); // always the latest runAction, for native event listeners
  usersRef.current = users;
  const cb = useRef({});
  cb.current = { onExit, onLogout, toast, onTitle };
  const titleRef = useRef(doc.title);
  titleRef.current = doc.title; // the socket handler outlives renders, so it reads the title from here

  const addEvent = useCallback((t) => {
    setEvents((e) => [{ id: Math.random(), t, at: new Date() }, ...e].slice(0, 60));
  }, []);
  const nameOf = (id) => usersRef.current.find((u) => u.id === id)?.name || 'Someone';

  // Role unknown (not parsed yet) is treated as "try it": the server still enforces permissions.
  const roleKnown = !!role;
  const canEdit = !roleKnown || role === 'OWNER' || role === 'EDITOR';
  const canShare = !roleKnown || role === 'OWNER';
  // Offline typing is allowed: it is kept on this device and merged when the connection is back.
  const readOnly = !ready || !canEdit;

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

  const syncHist = useCallback(() => {
    const u = histRef.current.undoCount;
    const r = histRef.current.redoCount;
    setHist((h) => (h.undo === u && h.redo === r ? h : { undo: u, redo: r }));
  }, []);

  // ---- Keeping unsaved work: a copy in localStorage while anything is unconfirmed ----
  // Returns false only when there IS unsaved work and it could not be stored.
  const flushDraft = useCallback(() => {
    clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const uid = meIdRef.current;
    if (!clientRef.current || uid == null) return true;
    const key = draftKey(uid, doc.id, tabId.current);
    const dirty = textRef.current !== baseRef.current;
    setUnsynced(dirty);
    if (!dirty) { clearDraft(key); setDraftFailed(false); return true; }
    const ok = writeDraft(key, { base: baseRef.current, text: textRef.current });
    setDraftFailed(!ok);
    return ok;
  }, [doc.id]);

  const scheduleDraft = useCallback(() => {
    if (draftTimer.current) return;
    draftTimer.current = setTimeout(flushDraft, 400);
  }, [flushDraft]);

  const applyRemote = useCallback((ops) => {
    histRef.current.onRemote(ops); // keep my undo steps valid after someone else's edit
    syncHist();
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
    scheduleDraft();
  }, [shiftCursors, syncHist, scheduleDraft]);

  useLayoutEffect(() => {
    const ta = taRef.current;
    if (ta && selRef.current) {
      if (document.activeElement === ta) ta.setSelectionRange(selRef.current.s, selRef.current.e);
      selRef.current = null;
    }
    if (ta) { setTaWidth(ta.clientWidth); setScrollTop(ta.scrollTop); setScrollH(ta.scrollHeight); setHeading(headingAt(textRef.current, ta.selectionStart)); }
    scheduleCursor();
  }, [text, scheduleCursor]);

  // Caret moves (clicks, arrows, selecting) and window resizes.
  useEffect(() => {
    const onSel = () => {
      const ta = taRef.current;
      if (document.activeElement !== ta) return;
      setHeading(headingAt(textRef.current, ta.selectionStart));
      scheduleCursor();
    };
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
    const onKey = (e) => { if (e.key === 'Escape' && window.innerWidth <= 1020) setPanelOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // A local change that skips the undo history and the read-only check (used for merged / recovered edits).
  const applyLocalRaw = useCallback((ops) => {
    const client = clientRef.current;
    if (!client || ops.length === 0) return;
    textRef.current = applyOps(textRef.current, ops);
    setText(textRef.current);
    client.localEdit(ops);
    if (client.pending && !pendingSince.current) pendingSince.current = Date.now();
    setPending(client.pending);
    scheduleDraft();
  }, [scheduleDraft]);

  // Edits left behind by a crash or a closed tab: merge them into the live text, once.
  const recoverOrphans = useCallback((userId) => {
    let merged = 0;
    for (const d of findOrphanDrafts(userId, doc.id, tabId.current)) {
      const ops = d.text === textRef.current ? [] : rebaseLocal(d.base, d.text, textRef.current);
      if (ops.length) { applyLocalRaw(ops); merged++; }
      clearDraft(d.key);
    }
    if (merged) cb.current.toast('Recovered unsaved changes from an earlier session.', 'ok');
  }, [doc.id, applyLocalRaw]);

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
            const self = normUser(data.you);
            let list = usersFromJoined(data);
            if (self && !list.some((u) => u.id === self.id)) list = [self, ...list];
            const mine = list.find((u) => u.id === self?.id);
            const r = data.you?.access ?? data.you?.role ?? mine?.role ?? doc.role ?? null;
            const roleNow = r ? String(r).toUpperCase() : null;
            const mayEdit = !roleNow || roleNow === 'OWNER' || roleNow === 'EDITOR';
            const serverText = data.text ?? '';
            // What I had on screen but the server never confirmed (typed offline, or the link dropped mid-save).
            const local = textRef.current;
            const lastBase = client ? chooseBase(baseRef.current, client.inflight, serverText) : serverText;
            // Did the server restart and forget edits it had accepted from me? Then put them back.
            const restoreOps = mayEdit && client && trackerRef.current
              ? trackerRef.current.restartOps({ serverEpoch: data.epoch, serverRevision: data.revision ?? 0, myRevision: client.revision, serverText, local })
              : null;
            if (client && trackerRef.current && data.epoch != null && trackerRef.current.epoch === data.epoch && !trackerRef.current.off) trackerRef.current.resync(serverText, data.revision ?? 0);
            else trackerRef.current = new DurableTracker(serverText, data.revision ?? 0, data.epoch ?? null);
            const hadUnsynced = !!client && (local !== baseRef.current || restoreOps !== null);
            meIdRef.current = self?.id ?? null;
            textRef.current = serverText;
            baseRef.current = serverText;
            setText(serverText);
            histRef.current.clear(); // the text was replaced by the server's copy
            syncHist();
            clientRef.current = new OtClient({
              revision: data.revision ?? 0,
              send: (base, ops) => { if (sock.open) sock.sendOp(base, ops); }, // offline: kept, merged on the next join
              applyRemote,
            });
            pendingSince.current = 0;
            setStalled(false);
            setRevision(data.revision ?? 0);
            setPending(false);
            setRole(roleNow);
            setMeId(self?.id ?? null);
            setCursors({});
            setPointers({});
            setTypers({});
            typingRef.current.reset();
            lastSent.current = '';
            setUsers(list);
            setStatus('online');
            setReady(true);
            if (hadUnsynced) {
              if (mayEdit) {
                applyLocalRaw(restoreOps !== null ? restoreOps : rebaseLocal(lastBase, local, serverText));
                cb.current.toast(restoreOps !== null && restoreOps.length > 0
                  ? 'The server restarted and had not saved your latest changes. They were restored.'
                  : 'Back online. Your unsaved changes were merged into the document.', restoreOps !== null && restoreOps.length > 0 ? 'warn' : 'ok');
              } else {
                // Edit rights are gone: never drop the text, keep it and let the person copy it.
                setHeld({ text: local });
                writeDraft(draftKey(self.id, doc.id, `${tabId.current}h`), { base: lastBase, text: local });
                cb.current.toast('You can no longer edit this document. Your unsent changes are kept below.', 'warn');
              }
            }
            if (mayEdit && self?.id != null) recoverOrphans(self.id);
            flushDraft();
            break;
          }
          case 'ack':
            if (client) {
              if (client.inflight) { baseRef.current = applyOps(baseRef.current, client.inflight); trackerRef.current?.onOp(data.revision, client.inflight); } // now confirmed
              client.onAck(data.revision);
              pendingSince.current = client.pending ? Date.now() : 0;
              setPending(client.pending);
              setStalled(false);
              if (client.pending) scheduleDraft(); else flushDraft();
            }
            setRevision(data.revision);
            scheduleCursor();
            break;
          case 'op':
            fromRef.current = data.from;
            client?.onRemote(data.revision, data.ops);
            if (client) { baseRef.current = applyOps(baseRef.current, data.ops); trackerRef.current?.onOp(data.revision, data.ops); } // the server's own text moved on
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
          case 'saved': // the server wrote everything up to this revision to the database
            trackerRef.current?.onSaved(data.revision);
            break;
          case 'typing': {
            const id = data.from;
            if (id == null || id === meIdRef.current) break;
            setTypers((m) => {
              if (data.typing === false) { if (!(id in m)) return m; const n = { ...m }; delete n[id]; return n; }
              return { ...m, [id]: Date.now() };
            });
            break;
          }
          case 'title_changed': {
            const t = typeof data.title === 'string' ? data.title : null;
            if (t == null) break;
            if (t !== titleRef.current) addEvent(`Title changed to "${t}"`);
            cb.current.onTitle?.(doc.id, t);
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
            setTypers((m) => { if (!(id in m)) return m; const n = { ...m }; delete n[id]; return n; });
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
        typingRef.current.reset();
        setTypers({});
        flushDraft();
        if (code === CLOSE.TOKEN_EXPIRED) return cb.current.onLogout('Your session expired. Sign in again to continue.');
        if (code === CLOSE.ACCESS_REMOVED) return cb.current.onExit('You no longer have access to that document.');
        if (code === CLOSE.DOC_GONE) return cb.current.onExit('That document was deleted.');
        const base = code === CLOSE.RATE_LIMITED ? 5000 : RETRY_MS[Math.min(attempt.current++, RETRY_MS.length - 1)];
        // Random spread: after a server restart everyone reconnects at once, and two browsers restoring
        // the same lost lines at the same instant would each add them (a duplicate line).
        const delay = base + Math.random() * Math.min(base, 1500);
        retryTimer.current = setTimeout(connect, delay);
      },
    });
    sockRef.current = sock;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, token, applyRemote, addEvent, scheduleCursor, applyLocalRaw, recoverOrphans, flushDraft, scheduleDraft]);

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
      typingRef.current.stop(); // tell others before the socket goes
      sockRef.current?.close();
    };
  }, [connect]);

  // A "typing" signal that is not refreshed expires by itself (the "stopped" message can get lost).
  const anyTypers = Object.keys(typers).length > 0;
  useEffect(() => {
    if (!anyTypers) return undefined;
    const t = setInterval(() => setTypers((m) => pruneTypers(m)), 1000);
    return () => clearInterval(t);
  }, [anyTypers]);
  const typingNames = activeTypers(typers).map((id) => nameOf(id));

  // Draft heartbeat, stuck-save watchdog, and last-moment save when the page goes away.
  useEffect(() => {
    const key = () => (meIdRef.current != null ? draftKey(meIdRef.current, doc.id, tabId.current) : null);
    const beat = setInterval(() => { const k = key(); if (k) beatDraft(k); }, BEAT_MS);
    const watch = setInterval(() => {
      const c = clientRef.current;
      const stuck = !!c && c.pending && sockRef.current?.open && pendingSince.current && Date.now() - pendingSince.current > STALL_MS;
      setStalled(!!stuck);
    }, 1000);
    const release = () => { const k = key(); if (k) releaseDraft(k); };
    const onUnload = (e) => {
      if (!flushDraft()) { e.preventDefault(); e.returnValue = ''; } // no local copy possible: ask before leaving
      release();
    };
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', release);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', release);
      clearInterval(beat);
      clearInterval(watch);
      flushDraft(); // leaving the document: anything unsaved stays on the device
      release();
    };
  }, [doc.id, flushDraft]);

  // Every local change (typing, toolbar, undo, replace...) goes through here, so it is sent
  // to the server as OT ops and other people's carets are moved correctly.
  // opts: sel = selection to restore after React re-renders the text box,
  //       mode = 'edit' (default) | 'undo' | 'redo', group = merge key for undo steps.
  const commitOps = (ops, opts = {}) => {
    const client = clientRef.current;
    if (!client || readOnly || ops.length === 0) return false;
    const before = textRef.current;
    const next = applyOps(before, ops);
    const inverse = invert(before, ops);
    textRef.current = next;
    if (opts.sel) selRef.current = { s: Math.min(opts.sel.s, next.length), e: Math.min(opts.sel.e, next.length) };
    setText(next);
    client.localEdit(ops);
    typingRef.current.touch(); // commitOps = typing, toolbar, undo, replace: all my own edits
    shiftCursors(ops, null);
    if (client.pending && !pendingSince.current) pendingSince.current = Date.now();
    setPending(client.pending);
    scheduleDraft();
    const h = histRef.current;
    if (opts.mode === 'undo') h.pushRedo(inverse);
    else if (opts.mode === 'redo') h.pushUndo(inverse);
    else h.record(inverse, opts.group ?? null);
    syncHist();
    scheduleCursor();
    return true;
  };

  // Same, but from "old text -> new text" (typing, formatting).
  const commit = (next, sel, group) => {
    if (readOnly || !clientRef.current) return;
    const ops = diffToOps(textRef.current, next);
    if (ops.length === 0) {
      if (sel) taRef.current?.setSelectionRange(sel.s, sel.e); // e.g. "select the word" with no text change
      return;
    }
    commitOps(ops, { sel, group });
  };

  const onChange = (e) => commit(e.target.value, undefined, 'type');

  // After undo/redo, select what came back (or put the caret where text was removed).
  const selectionAfter = (ops) => {
    const lastIns = [...ops].reverse().find((o) => o.type === 'insert');
    if (lastIns) return { s: lastIns.pos, e: lastIns.pos + lastIns.text.length };
    const last = ops[ops.length - 1];
    return { s: last.pos, e: last.pos };
  };

  const stepHistory = (mode) => {
    if (readOnly) return;
    const h = histRef.current;
    const entry = mode === 'undo' ? h.popUndo() : h.popRedo();
    if (!entry) return;
    try {
      commitOps(entry.ops, { mode, sel: selectionAfter(entry.ops) });
    } catch {
      h.clear();
      syncHist();
      cb.current.toast('That change can no longer be undone.', 'warn');
    }
    taRef.current?.focus();
  };

  const copySelection = (cut) => {
    const ta = taRef.current;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const picked = textRef.current.slice(s, e);
    if (!picked) { toast('Select some text first', 'info'); return; }
    navigator.clipboard?.writeText(picked).then(
      () => {
        if (cut && !readOnly && textRef.current.slice(s, e) === picked) commitOps([del(s, e - s)], { sel: { s, e: s } });
        else toast(cut ? 'Copied (view only: cannot cut)' : 'Copied', 'ok');
      },
      () => toast('Your browser blocked clipboard access. Use Ctrl+C instead.', 'warn'),
    );
  };

  const pasteClipboard = () => {
    if (readOnly) return;
    if (!navigator.clipboard?.readText) { toast('Press Ctrl+V to paste', 'info'); return; }
    navigator.clipboard.readText().then(
      (str) => {
        const ta = taRef.current;
        if (!str || !ta) return;
        const out = insertText(textRef.current, ta.selectionStart, ta.selectionEnd, str);
        ta.focus();
        commit(out.text, { s: out.start, e: out.end });
      },
      () => toast('Your browser blocked clipboard access. Use Ctrl+V instead.', 'warn'),
    );
  };

  const printDocument = () => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    const d = frame.contentDocument;
    d.open();
    d.write('<!doctype html><meta charset="utf-8"><title></title><body style="margin:24px"><pre></pre></body>');
    d.close();
    d.title = doc.title || 'Document';
    const pre = d.querySelector('pre');
    pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;font:16px/1.6 Georgia,serif;margin:0';
    pre.textContent = textRef.current;
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1500);
  };

  // ---- Find & Replace ----
  const matches = useMemo(
    () => (find ? findMatches(text, find.query, find.matchCase) : []),
    [text, find?.query, find?.matchCase], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const current = matches.length && find ? Math.min(find.index, matches.length - 1) : -1;

  const openFind = (showReplace) => {
    const ta = taRef.current;
    const picked = ta ? textRef.current.slice(ta.selectionStart, ta.selectionEnd) : '';
    const usable = picked && !picked.includes('\n') && picked.length <= 100 ? picked : '';
    setFind((f) => {
      const query = usable || f?.query || '';
      const matchCase = f?.matchCase || false;
      return {
        query, matchCase,
        replace: f?.replace || '',
        showReplace: showReplace || f?.showReplace || false,
        index: nextIndex(findMatches(textRef.current, query, matchCase), ta?.selectionStart ?? 0),
        focus: (f?.focus || 0) + 1,
      };
    });
    setReveal((r) => r + 1);
  };

  const changeFind = (patch) => {
    setFind((f) => {
      const n = { ...f, ...patch };
      if ('query' in patch || 'matchCase' in patch) {
        n.index = nextIndex(findMatches(textRef.current, n.query, n.matchCase), taRef.current?.selectionStart ?? 0);
      }
      return n;
    });
    setReveal((r) => r + 1);
  };

  const stepMatch = (dir) => {
    if (!matches.length) return;
    setFind((f) => ({ ...f, index: (current + dir + matches.length) % matches.length }));
    setReveal((r) => r + 1);
  };

  const closeFind = () => { setFind(null); taRef.current?.focus(); };

  const replaceCurrent = () => {
    if (current < 0 || readOnly) return;
    const m = matches[current];
    const ops = replaceOps([m], find.replace);
    commitOps(ops, { sel: { s: m.start + find.replace.length, e: m.start + find.replace.length } });
  };

  const replaceAll = () => {
    if (!matches.length || readOnly) return;
    commitOps(replaceOps(matches, find.replace));
    toast(`Replaced ${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`, 'ok');
  };

  const revealMatch = (top, height) => {
    const ta = taRef.current;
    if (!ta) return;
    if (top < ta.scrollTop + 16 || top + height > ta.scrollTop + ta.clientHeight - 16) {
      ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
    }
  };

  // Toolbar button or keyboard shortcut. Editor-level actions first, then pure text helpers.
  const runAction = (name, arg) => {
    const ta = taRef.current;
    if (!ta) return;
    switch (name) {
      case 'undo': stepHistory('undo'); return;
      case 'redo': stepHistory('redo'); return;
      case 'cut': copySelection(true); return;
      case 'copy': copySelection(false); return;
      case 'paste': pasteClipboard(); return;
      case 'selectAll': ta.focus(); ta.select(); return;
      case 'find': openFind(false); return;
      case 'replace': openFind(true); return;
      case 'print': printDocument(); return;
      case 'save': toast('Everything is saved automatically as you type.', 'ok'); return;
      default:
    }
    const fn = ACTIONS[name];
    if (!fn || readOnly) return;
    ta.focus();
    const out = fn(textRef.current, ta.selectionStart, ta.selectionEnd, arg);
    commit(out.text, { s: out.start, e: out.end });
  };
  actRef.current = runAction;

  const onKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (e.altKey) { // Ctrl+Alt+0..3 = paragraph style, like Word
      const level = { Digit0: 0, Digit1: 1, Digit2: 2, Digit3: 3 }[e.code];
      if (level !== undefined) { e.preventDefault(); runAction(`h${level}`); }
      return;
    }
    const map = e.shiftKey
      ? { z: 'redo' }
      : { b: 'bold', i: 'italic', u: 'underline', k: 'link', z: 'undo', y: 'redo', f: 'find', h: 'replace', s: 'save' };
    const name = map[key];
    if (name) { e.preventDefault(); runAction(name); }
  };

  // The browser's own undo (right-click menu, phone keyboards) must use ours, not the textarea's.
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return undefined;
    const onBefore = (e) => {
      if (e.inputType === 'historyUndo') { e.preventDefault(); actRef.current('undo'); }
      else if (e.inputType === 'historyRedo') { e.preventDefault(); actRef.current('redo'); }
    };
    ta.addEventListener('beforeinput', onBefore);
    return () => ta.removeEventListener('beforeinput', onBefore);
  }, []);

  const changeView = (patch) => {
    setView((v) => { const next = { ...v, ...patch }; saveView(next); return next; });
    // The text box width/height may change with the font: re-measure so other people's carets stay aligned.
    requestAnimationFrame(() => {
      const ta = taRef.current;
      if (ta) { setTaWidth(ta.clientWidth); setScrollH(ta.scrollHeight); }
    });
  };

  const retryNow = () => {
    if (sockRef.current?.open) { sockRef.current.close(4000); return; } // reconnect, then merge
    clearTimeout(retryTimer.current);
    attempt.current = 0;
    connect();
  };
  const copyHeld = () => navigator.clipboard?.writeText(held.text).then(() => toast('Your changes were copied', 'ok'), () => toast('Could not copy', 'warn'));
  const dropHeld = () => {
    if (meIdRef.current != null) clearDraft(draftKey(meIdRef.current, doc.id, `${tabId.current}h`));
    setHeld(null);
  };

  // Outline: put the caret on a heading and scroll it into view. The line's height is measured on a
  // hidden copy of the text that wraps exactly like the text box (same trick as the caret layers).
  const headings = useMemo(() => headingsIn(text), [text]);
  const jumpTo = (pos) => {
    const ta = taRef.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    const cs = getComputedStyle(ta);
    const probe = document.createElement('div');
    ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textAlign', 'tabSize', 'direction',
      'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'whiteSpace', 'overflowWrap', 'wordBreak'].forEach((k) => { probe.style[k] = cs[k]; });
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.left = '-9999px';
    probe.style.boxSizing = 'border-box';
    probe.style.width = `${ta.clientWidth}px`;
    probe.textContent = textRef.current.slice(0, pos);
    const mark = document.createElement('span');
    mark.textContent = '\u200b';
    probe.appendChild(mark);
    document.body.appendChild(probe);
    const top = mark.offsetTop;
    probe.remove();
    ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
    setScrollTop(ta.scrollTop);
    if (window.innerWidth <= 1020) setPanelOpen(false); // the panel floats over the page on narrow screens
  };

  const openPanel = (name) => { setTab(name); setPanelOpen(true); };
  const stepZoom = (dir) => {
    const i = ZOOMS.indexOf(view.zoom);
    const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + dir))];
    if (next !== view.zoom) changeView({ zoom: next });
  };

  // Close the "more" menu on any outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = () => setMenuOpen(false);
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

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
  const shown = users.slice(0, 5);
  const more = users.length - shown.length;
  const others = users.filter((u) => u.id !== meId);
  const busy = pending || unsynced;
  const saveOk = status === 'online' && !busy;
  const saveText = status === 'online'
    ? (busy ? 'Saving…' : 'All changes saved')
    : status === 'connecting' ? 'Connecting…' : (unsynced ? 'Offline · changes kept on this device' : 'Offline');
  const peopleText = status !== 'online'
    ? (status === 'connecting' ? 'Connecting…' : 'Offline, retrying')
    : others.length === 0 ? 'Only you are here' : `${others.length === 1 ? others[0].name : `${others.length} others`} ${others.length === 1 ? 'is' : 'are'} here`;

  return (
    <>
      <header className="topbar">
        <div className="breadcrumbs">
          <span>Documents</span><ChevronRight size={13} />
          <b>{doc.title || 'Untitled'}</b>
        </div>
        <div className="topbar-actions">
          <div className={`save-state ${saveOk ? 'saved' : 'unsaved'}`} role="status" aria-live="polite">
            {saveOk ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}<span>{saveText}</span>
          </div>
          <button type="button" className="bare-icon theme-toggle" onClick={onTheme} title={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`} aria-label={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {canShare && <button type="button" className="share-top-btn" onClick={() => onShare(doc)}><Share2 size={14} /> Share</button>}
          <button type="button" className={`bare-icon ${panelOpen ? 'on' : ''}`} onClick={() => setPanelOpen((p) => !p)} aria-label="Toggle side panel" aria-pressed={panelOpen} title="History, outline, people and activity">
            {panelOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
          </button>
        </div>
      </header>

      <div className={`editor-layout ${panelOpen ? '' : 'right-hidden'}`}>
        <section className="editor-main">
          <div className="doc-topline">
            <div className="doc-title-wrap">
              <button type="button" className="back-btn" onClick={() => onExit()} title="Back to documents" aria-label="Back to documents"><ArrowLeft size={16} /></button>
              {canEdit
                ? <button type="button" className="doc-title-input doc-title-btn" onClick={() => onDetails(doc)} title="Rename or add a description">{doc.title || 'Untitled'}</button>
                : <h1 className="doc-title-input doc-title-text">{doc.title || 'Untitled'}</h1>}
              <button type="button" className={`bare-icon star-doc ${doc.starred ? 'starred' : ''}`} onClick={() => onStar(doc)} title={doc.starred ? 'Unstar' : 'Star'} aria-label={doc.starred ? 'Remove star' : 'Star document'} aria-pressed={!!doc.starred}>
                <Star size={16} fill={doc.starred ? 'currentColor' : 'none'} />
              </button>
              <button type="button" className="bare-icon" onClick={(e) => { e.stopPropagation(); setMenuOpen((o) => !o); }} title="Document actions" aria-label="Document actions" aria-expanded={menuOpen}><MoreHorizontal size={17} /></button>
              {menuOpen && (
                <div className="doc-popover" role="menu" onClick={(e) => e.stopPropagation()}>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); copy(); }}><Copy size={14} /> Copy all text</button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); download(); }}><Download size={14} /> Download as .txt</button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); printDocument(); }}><Printer size={14} /> Print</button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onDuplicate(doc); }}><Copy size={14} /> Make a copy</button>
                  {canEdit && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onDetails(doc); }}><Pencil width={14} height={14} /> Rename / description</button>}
                  {role === 'OWNER' && <button type="button" role="menuitem" className="danger" onClick={() => { setMenuOpen(false); onDelete(doc); }}><Trash2 size={14} /> Move to trash</button>}
                </div>
              )}
            </div>
            {doc.description && <p className="doc-desc">{doc.description}</p>}
          </div>

          <Toolbar canEdit={!readOnly} heading={heading} view={view} canUndo={hist.undo > 0} canRedo={hist.redo > 0} onAction={runAction} onView={changeView}>
            {roleKnown && <span className="rolepill">{RoleIcon && <RoleIcon width={13} height={13} />}{cap(role)}</span>}
            {roleKnown && !canEdit && <span className="chip warn"><Eye size={13} /> View only</span>}
            <button type="button" className="bare-icon" title="Find (Ctrl+F)" aria-label="Find in document" onClick={() => runAction('find')}><Search size={15} /></button>
            <button type="button" className="bare-icon" title="Outline" aria-label="Document outline" onClick={() => openPanel('outline')}><ListFilter size={15} /></button>
            <button type="button" className="bare-icon" title="Version history" aria-label="Version history" onClick={() => openPanel('versions')}><History size={15} /></button>
            <span className="control-separator" />
            <button type="button" className="bare-icon" title="Zoom out" aria-label="Zoom out" onClick={() => stepZoom(-1)} disabled={view.zoom <= ZOOMS[0]}><ZoomOut size={14} /></button>
            <span className="zoom-label" aria-live="polite">{view.zoom}%</span>
            <button type="button" className="bare-icon" title="Zoom in" aria-label="Zoom in" onClick={() => stepZoom(1)} disabled={view.zoom >= ZOOMS[ZOOMS.length - 1]}><ZoomIn size={14} /></button>
          </Toolbar>

          {find && (
            <FindBar
              find={find} total={matches.length} current={current} canEdit={!readOnly}
              onChange={changeFind} onNext={() => stepMatch(1)} onPrev={() => stepMatch(-1)}
              onReplace={replaceCurrent} onReplaceAll={replaceAll} onClose={closeFind}
            />
          )}

          {(held || draftFailed || (status === 'offline' && unsynced) || stalled) && (
            <div className="banner warn" role="alert">
              <span className="grow">
                {held
                  ? 'You can no longer edit this document, so your unsent changes could not be applied. They are kept on this device.'
                  : draftFailed
                    ? 'Your unsaved changes could not be backed up on this device. Stay on this page until they are saved.'
                    : status === 'offline'
                      ? 'You are offline. Your changes are kept on this device and will merge when the connection returns.'
                      : 'Saving is taking longer than usual. Your changes are kept on this device.'}
              </span>
              {held && <button type="button" className="chip" onClick={copyHeld}>Copy my changes</button>}
              {held && <button type="button" className="chip" onClick={dropHeld}>Discard</button>}
              {!held && status === 'offline' && <button type="button" className="chip" onClick={retryNow}>Retry now</button>}
              {!held && stalled && <button type="button" className="chip" onClick={retryNow}>Retry</button>}
            </div>
          )}

          <div className="collab-presence">
            <div className="presence-avatars" aria-label="People in this document">
              {shown.map((u) => <Avatar key={u.id} id={u.id} name={u.id === meId ? `${u.name} (you)` : u.name} size={24} />)}
              {more > 0 && <span className="avatar more">+{more}</span>}
            </div>
            <span className={`live-text ${status}`}>{peopleText}</span>
            {typingNames.length > 0 && (
              <span className="typing-indicator" role="status" aria-live="polite"><i /><i /><i /> <span className="typing-label">{typingLabel(typingNames)}</span></span>
            )}
          </div>

          <div className="paper-scroll">
            <div className="paper text-paper" style={viewStyle(view)}>
              <div className="surface-wrap" onMouseMove={onMouseMove}>
                <textarea
                  ref={taRef}
                  className="surface"
                  value={text}
                  onChange={onChange}
                  onKeyDown={onKeyDown}
                  onScroll={(e) => { setScrollTop(e.target.scrollTop); setScrollH(e.target.scrollHeight); }}
                  readOnly={readOnly}
                  spellCheck={view.spell}
                  aria-label="Document text"
                  placeholder={status !== 'online' ? '' : canEdit ? 'Start writing. Everyone here sees it as you type.' : 'This document is view only.'}
                />
                {find && <FindLayer text={text} matches={matches} current={current} width={taWidth} scrollTop={scrollTop} reveal={reveal} onReveal={revealMatch} />}
                <CursorLayer text={text} cursors={remote} width={taWidth} scrollTop={scrollTop} />
                <MouseLayer pointers={remotePointers} width={taWidth} scrollTop={scrollTop} scrollHeight={scrollH} />
              </div>
            </div>
          </div>

          <footer className="editor-status">
            <div>
              <span>{words.toLocaleString()} {words === 1 ? 'word' : 'words'}</span><span className="meta-dot" />
              <span>{text.length.toLocaleString()} characters</span><span className="meta-dot" />
              <span className={`sync ${busy || status !== 'online' ? 'saving' : ''}`}>
                <Cloud size={12} /> {status !== 'online' ? (unsynced ? 'Not connected · changes kept on this device' : 'Not connected') : busy ? 'Saving…' : 'All changes synced'}
              </span>
              {savedAt && <><span className="meta-dot" /><span>Last saved {fmtWhen(savedAt.toISOString())}</span></>}
            </div>
            <div>
              {lastEditor && <><span>Last edit by {lastEditor}</span><span className="meta-dot" /></>}
              <span>Revision {revision}</span><span className="meta-dot" />
              <span className={`connection-state ${status}`}>{status === 'online' ? <Wifi size={12} /> : <WifiOff size={12} />} {status === 'online' ? 'Connected' : status === 'connecting' ? 'Connecting' : 'Offline'}</span>
              <span className="meta-dot" />
              <button type="button" onClick={onShortcuts}>Keyboard shortcuts</button>
            </div>
          </footer>
        </section>

        {panelOpen && (
          <SidePanel
            tab={tab} setTab={setTab} docId={doc.id} users={users} meId={meId} events={events}
            headings={headings} onJump={jumpTo} canEdit={canEdit} toast={toast}
            onClose={() => setPanelOpen(false)} isOwner={role === 'OWNER'} onShare={() => onShare(doc)}
          />
        )}
      </div>
    </>
  );
}
