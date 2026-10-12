import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { applyOps, del, diffToOps, transformIndex } from '../ot/ot.js';
import { OtClient } from '../ot/client.js';
import { CLOSE, normUser, openSocket, usersFromJoined } from '../protocol.js';
import Avatar from './Avatar.jsx';
import CursorLayer from './CursorLayer.jsx';
import MouseLayer from './MouseLayer.jsx';
import ShareModal from './ShareModal.jsx';
import SidePanel from './SidePanel.jsx';
import Toolbar from './Toolbar.jsx';
import ImageModal from './ImageModal.jsx';
import FindBar from './FindBar.jsx';
import FindLayer from './FindLayer.jsx';
import { ACTIONS, applyFormat, counts, headingAt, headingsIn, insertImage, insertText, sampleFormat } from '../editing/format.js';
import { UndoHistory, invert } from '../editing/history.js';
import { findMatches, nextIndex, replaceOps } from '../editing/find.js';
import { loadView, saveView, viewStyle } from '../editing/viewPrefs.js';
import { Bolt, Copy, Crown, Download, Eye, Menu, Panel, Pencil, Share, Star, Trash } from './Icons.jsx';
import { fmtWhen } from '../docs/listing.js';

const RETRY_MS = [500, 1000, 2000, 4000, 8000];
const ROLE_ICON = { OWNER: Crown, EDITOR: Pencil, VIEWER: Eye };
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');

export default function Editor({ doc, token, onExit, onLogout, toast, onToggleNav, onDelete, onDetails, onStar }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [role, setRole] = useState(null);
  const [users, setUsers] = useState([]);
  const [meId, setMeId] = useState(null);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [lastEditor, setLastEditor] = useState(null);
  const [savedAt, setSavedAt] = useState(null); // when the last pending edit was acknowledged
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 1100); // overlay on narrow screens, so start closed there
  const [tab, setTab] = useState('versions');
  const [shareOpen, setShareOpen] = useState(false);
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
  const [painter, setPainter] = useState(null); // copied marks for the format painter
  const [imageOpen, setImageOpen] = useState(false);

  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending) setSavedAt(new Date());
    wasPending.current = pending;
  }, [pending]);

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
  const histRef = useRef(null);
  if (!histRef.current) histRef.current = new UndoHistory();
  const actRef = useRef(null); // always the latest runAction, for native event listeners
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

  const syncHist = useCallback(() => {
    const u = histRef.current.undoCount;
    const r = histRef.current.redoCount;
    setHist((h) => (h.undo === u && h.redo === r ? h : { undo: u, redo: r }));
  }, []);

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
  }, [shiftCursors, syncHist]);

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

  // Escape cancels the format painter, then closes the floating side panel.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (painter) { setPainter(null); return; }
      if (window.innerWidth <= 1100) setPanelOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [painter]);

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
            histRef.current.clear(); // the text was replaced by the server's copy
            syncHist();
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
    shiftCursors(ops, null);
    setPending(client.pending);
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
      case 'image': if (!readOnly) setImageOpen(true); return;
      case 'painter': {
        if (readOnly) return;
        if (painter) { setPainter(null); return; }
        const fmt = sampleFormat(textRef.current, ta.selectionStart, ta.selectionEnd);
        if (!fmt.marks.length && !fmt.heading && !fmt.list) {
          toast('Select formatted text, then click Format painter', 'info');
          return;
        }
        setPainter(fmt);
        toast('Select the text to paint, or press Esc to cancel', 'info');
        return;
      }
      default:
    }
    const fn = ACTIONS[name];
    if (!fn || readOnly) return;
    ta.focus();
    const out = fn(textRef.current, ta.selectionStart, ta.selectionEnd, arg);
    commit(out.text, { s: out.start, e: out.end });
  };
  actRef.current = runAction;

  const paintSelection = () => {
    if (!painter || readOnly) return;
    const ta = taRef.current;
    if (!ta) return;
    ta.focus();
    const out = applyFormat(textRef.current, ta.selectionStart, ta.selectionEnd, painter);
    commit(out.text, { s: out.start, e: out.end });
    setPainter(null);
  };

  const jumpTo = (pos) => {
    const ta = taRef.current;
    if (!ta) return;
    const n = Math.max(0, Math.min(textRef.current.length, pos));
    ta.focus();
    ta.setSelectionRange(n, n);
    const line = textRef.current.slice(0, n).split('\n').length - 1;
    const cs = getComputedStyle(ta);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.75;
    ta.scrollTop = Math.max(0, line * lh - 48);
    setHeading(headingAt(textRef.current, n));
    setScrollTop(ta.scrollTop);
  };

  const onKeyDown = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (e.altKey) { // Ctrl+Alt+0..6 = paragraph style, like Word
      const level = { Digit0: 0, Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6 }[e.code];
      if (level !== undefined) { e.preventDefault(); runAction(`h${level}`); }
      return;
    }
    const map = e.shiftKey
      ? { z: 'redo' }
      : { b: 'bold', i: 'italic', u: 'underline', k: 'link', z: 'undo', y: 'redo', f: 'find', h: 'replace' };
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

  const stats = counts(text);
  const outline = useMemo(() => headingsIn(text), [text]);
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
        <button className={`icon-btn star ${doc.starred ? 'on' : ''}`} onClick={() => onStar(doc)} aria-label={doc.starred ? 'Remove star' : 'Star document'} aria-pressed={!!doc.starred} title={doc.starred ? 'Unstar' : 'Star'}><Star width={17} height={17} /></button>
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
            <button className="icon-btn danger" onClick={() => onDelete(doc)} aria-label="Move document to trash" title="Move to trash"><Trash /></button>
          )}
          <button className={`icon-btn ${panelOpen ? 'on' : ''}`} onClick={() => setPanelOpen((p) => !p)} aria-label="Toggle side panel" aria-pressed={panelOpen}><Panel /></button>
        </div>
      </header>

      <div className="stage">
        <section className="paper">
          <Toolbar canEdit={!readOnly} heading={heading} view={view} canUndo={hist.undo > 0} canRedo={hist.redo > 0} painter={painter} onAction={runAction} onView={changeView} />
          {find && (
            <FindBar
              find={find} total={matches.length} current={current} canEdit={!readOnly}
              onChange={changeFind} onNext={() => stepMatch(1)} onPrev={() => stepMatch(-1)}
              onReplace={replaceCurrent} onReplaceAll={replaceAll} onClose={closeFind}
            />
          )}
          <div className="page">
            <div className="page-head">
              <div>
                {canEdit
                  ? <h1 className="doc-title"><button className="title-btn" onClick={() => onDetails(doc)} title="Rename or add a description">{doc.title || 'Untitled'}</button></h1>
                  : <h1 className="doc-title">{doc.title || 'Untitled'}</h1>}
                {doc.description && <p className="doc-desc">{doc.description}</p>}
              </div>
              <div className="tools">
                {!canEdit && <span className="chip warn"><Eye width={14} height={14} /> View only</span>}
                <button className="chip" onClick={copy}><Copy width={14} height={14} /> Copy</button>
                <button className="chip" onClick={download}><Download width={14} height={14} /> Download</button>
              </div>
            </div>
            <div className={`surface-wrap${painter ? ' painting' : ''}`} style={viewStyle(view)} onMouseMove={onMouseMove}>
              <textarea
                ref={taRef}
                className="surface"
                value={text}
                dir={view.dir}
                onChange={onChange}
                onKeyDown={onKeyDown}
                onMouseUp={paintSelection}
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
          <footer className="statusbar">
            <span className={`sync ${pending ? 'saving' : ''}`}><Bolt width={14} height={14} />{status !== 'online' ? 'Not connected' : pending ? 'Saving…' : 'All changes synced'}</span>
            {savedAt && <span>Last saved {fmtWhen(savedAt.toISOString())}</span>}
            <span>{stats.words} {stats.words === 1 ? 'word' : 'words'}</span>
            <span>{stats.chars} characters</span>
            <span>{stats.paragraphs} {stats.paragraphs === 1 ? 'paragraph' : 'paragraphs'}</span>
            <span>{stats.minutes === 0 ? 'Empty' : `${stats.minutes} min read`}</span>
            <span className="grow" />
            {lastEditor && <span>Last edit by {lastEditor}</span>}
            <span>Revision {revision}</span>
          </footer>
        </section>

        {panelOpen && <div className="scrim side-scrim show" onClick={() => setPanelOpen(false)} />}
        {panelOpen && (
          <SidePanel tab={tab} setTab={setTab} docId={doc.id} users={users} meId={meId} events={events} headings={outline} onJump={jumpTo} canEdit={canEdit} toast={toast} onClose={() => setPanelOpen(false)} isOwner={role === 'OWNER'} />
        )}
      </div>

      {shareOpen && <ShareModal docId={doc.id} onClose={() => setShareOpen(false)} toast={toast} />}
      {imageOpen && (
        <ImageModal
          toast={toast}
          onClose={() => setImageOpen(false)}
          onInsert={(opts) => {
            const ta = taRef.current;
            if (!ta || readOnly) return;
            ta.focus();
            const out = insertImage(textRef.current, ta.selectionStart, ta.selectionEnd, opts);
            commit(out.text, { s: out.start, e: out.end });
            setImageOpen(false);
          }}
        />
      )}
    </div>
  );
}
