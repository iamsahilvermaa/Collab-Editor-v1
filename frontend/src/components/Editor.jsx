import { useExports } from '../exports/ExportMenu.jsx';
import Meet from '../meet/Meet.jsx';
import Pages from '../rich/Pages.jsx';
import '../rich/layoutPolish.css';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { CLOSE, colorFor } from '../protocol.js';
import { createLocalProvider } from '../rich/localProvider.js';
import { YjsProvider, yjsUrl } from '../rich/yjsProvider.js';
import { normRole } from '../rich/frames.js';
import { openBackup } from '../rich/localBackup.js';
import Avatar from './Avatar.jsx';
import SidePanel from './SidePanel.jsx';
import {MessageCircle as ChatIcon} from 'lucide-react';
import LinkModal from './LinkModal.jsx';
import PageSetupModal from './PageSetupModal.jsx';
import PromptModal from './PromptModal.jsx';
import NotesPanel, { PageBand } from '../rich/NotesPanel.jsx';
import PointerLayer from '../rich/PointerLayer.jsx';
import { collectNotes, collectEndnotes, collectBookmarks, insertOrUpdateBibliography, notesHtml, endnotesHtml } from '../rich/notes.js';
import { addDocumentPage } from '../rich/useManualPages.js';
import { customStyleCss, paperStyle } from '../rich/pageSetup.js';
import SectionModal from './SectionModal.jsx';
import { usePageSetup } from '../rich/usePageSetup.js';
import SelectionHandles from '../rich/SelectionHandles.jsx';
import {guestTemplate} from '../docs/guestDrafts.js';
import {toEditorHtml} from '../rich/html.js';
import { CanvasStatus, Ruler } from '../rich/CanvasTools.jsx';
import '../rich/studio.css';
import DesignShelf from '../rich/DesignShelf.jsx';
import '../rich/canvas.css';
import Dock from '../rich/Dock.jsx';
import RichEditor from '../rich/RichEditor.jsx';
import RichFind from '../rich/RichFind.jsx';
import { headingsFromHtml, htmlStats } from '../rich/html.js';
import { safeHref } from '../editing/format.js';
import { buildPrintDocument } from '../editing/render.js';
import { fontCss, loadView, pageCss, saveView, viewStyle } from '../editing/viewPrefs.js';
import {
  ArrowLeft, CheckCircle2, ChevronRight, Clock3, Cloud, Copy, Download, Eye, History, ListFilter, Moon, MoreHorizontal,
  PanelRightClose, PanelRightOpen, Printer, Search, Share2, Star, Sun, Trash2, Wifi, WifiOff, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Crown, Pencil } from './Icons.jsx';
import { fmtWhen } from '../docs/listing.js';
import { TypingSender, typingLabel } from '../editing/typing.js';

const ROLE_ICON = { OWNER: Crown, EDITOR: Pencil, VIEWER: Eye, COMMENTER: ChatIcon };
const STALL_MS = 8000; // a change unconfirmed this long counts as stuck
const SEED_RETRIES = 5; // tries to fetch the stored copy of the page before asking the person to retry
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');

// The editor screen. The page itself is the shared Yjs document (rich/RichEditor.jsx, rich/yjsProvider.js);
// everything else comes over the same socket:
//   * who is here: Yjs awareness (each editor publishes {id, name, role} and a "typing" flag),
//   * my name and role, role changes and renames: INFO frames from the server,
//   * the HTML copy used for search, versions and print: sent to the server with a COPY frame.
// A document that existed before the Yjs move is seeded from its stored HTML, fetched over REST.
export default function Editor({ doc, token, theme, onTheme, onExit, onLogout, toast, onDelete, onDetails, onStar, onTitle, onShare, onDuplicate, onShortcuts, fileImport, localDraft, onLocalChange, localSaved, accountAction }) {
  const local = !!localDraft;
  const localRef = useRef({});
  localRef.current = { draft: localDraft, change: onLocalChange };
  const [status, setStatus] = useState('connecting'); // connecting | online | offline
  const [synced, setSynced] = useState(false); // the stored page has arrived at least once
  const [role, setRole] = useState(() => normRole(doc.role));
  const [users, setUsers] = useState([]);
  const [meId, setMeId] = useState(null);
  const [myName, setMyName] = useState('Someone');
  const [busy, setBusy] = useState(false); // I have changes the server has not confirmed
  const [kept, setKept] = useState(false); // ... and they are stored on this device, so a crash or a closed tab cannot lose them
  const [stalled, setStalled] = useState(false); // ... and it has been that way for too long
  const [savedAt, setSavedAt] = useState(null); // when the last unconfirmed change was confirmed
  const [seed, setSeed] = useState({ state: 'loading', html: null }); // stored HTML of the page, for documents that predate Yjs
  const [ready, setReady] = useState(false); // page, identity and stored copy are all here: typing is allowed (also while offline later)
  const [pageHtml, setPageHtml] = useState(''); // the page as HTML, slightly behind typing (outline, counts, version compare)
  const [yjs, setYjs] = useState(null); // the YjsProvider of the open connection (null until connected)
  const [richEditor, setRichEditor] = useState(null); // the TipTap editor instance, once RichEditor has mounted
  const [dialog, setDialog] = useState(null); // { type: 'link', info } while the link dialog is open
  const [richFind, setRichFind] = useState(null); // { replace } while find / replace is open
  const paperRef = useRef(null); // the page element, for the pointer layer
  const [typingNames, setTypingNames] = useState([]);
  const [events, setEvents] = useState([]);
  const [panelOpen, setPanelOpen] = useState(false); // leave the full writing area open until the side panel is requested
  const [tab, setTab] = useState(local ? 'outline' : 'versions');
  const [profiles,setProfiles]=useState({});
  useEffect(()=>{if(local)return undefined;let active=true;const refresh=()=>api.profiles(doc.id).then(rows=>{if(active)setProfiles(Object.fromEntries(rows.map(p=>[p.id,p])));}).catch(()=>{});refresh();const timer=setInterval(refresh,60000);return()=>{active=false;clearInterval(timer);};},[doc.id,local]);
  const [menuOpen, setMenuOpen] = useState(false); // the "more" menu next to the title
  const [view, setView] = useState(loadView); // font, size, zoom, spacing, alignment: only for this browser
  const [printPreview, setPrintPreview] = useState(null); // { html }
  const buildPrintHtml = () => buildPrintDocument({
    title: doc.title || 'Document',
    html: (richRef.current?.getHTML() || '') + (richEditor ? notesHtml(collectNotes(richEditor.state.doc)) + endnotesHtml(collectEndnotes(richEditor.state.doc)) : ''),
    setup: pageSetup,
    page: pageCss(view),
    font: fontCss(view),
    dir: view.dir,
  });
  const openPrintPreview = () => { try { setPrintPreview({ html: buildPrintHtml() }); } catch (e) { toast('Print preview failed', 'warn'); } };
  const closePrintPreview = () => setPrintPreview(null);
  const richRef = useRef(null);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const cb = useRef({});
  cb.current = { onExit, onLogout, toast, onTitle };
  const titleRef = useRef(doc.title);
  titleRef.current = doc.title; // the provider callbacks outlive renders, so they read the title from here
  const roleRef = useRef(role);
  roleRef.current = role;
  const meIdRef = useRef(null);
  meIdRef.current = meId;
  const yjsRef = useRef(null);
  yjsRef.current = yjs;
  const quietUntil = useRef(0); // right after (re)connecting everybody "appears" at once: not worth an activity line
  const typingRef = useRef(null); // TypingSender: tells the others (through awareness) when I type
  if (!typingRef.current) {
    // The timers are wrapped because browsers refuse setTimeout/clearTimeout when they are called as methods of
    // another object ("Illegal invocation"), and TypingSender calls them that way.
    typingRef.current = new TypingSender({
      send: (on) => { yjsRef.current?.awareness.setLocalStateField('typing', on); },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id),
    });
  }

  const addEvent = useCallback((t) => {
    setEvents((e) => [{ id: Math.random(), t, at: new Date() }, ...e].slice(0, 60));
  }, []);

  // Role unknown (the server has not said yet) is treated as "try it": the server still enforces permissions.
  const roleKnown = !!role;
  const canEdit = !roleKnown || role === 'OWNER' || role === 'EDITOR';
  const canShare = !roleKnown || role === 'OWNER';
  // Typing waits for the first full load, then stays possible offline: it merges when the connection is back.
  const readOnly = !ready || !canEdit;

  // Page layout: size, margins, columns, header / footer, watermark (shared through Yjs), and the
  // dialogs for page setup, footnotes and citations.
  const [pageSetup, updatePageSetup] = usePageSetup(yjs);
  const seededPaperSize = useRef(false);
  useEffect(() => {
    const initialSetup = doc.initialPageSetup || (doc.initialPaperSize ? { size: doc.initialPaperSize } : null);
    if (!initialSetup || !yjs || readOnly || seededPaperSize.current) return;
    const map = yjs.doc.getMap('pageSetup');
    if (map.has('v') || updatePageSetup(initialSetup)) seededPaperSize.current = true;
  }, [doc.initialPaperSize, doc.initialPageSetup, yjs, readOnly, updatePageSetup, status]);
  const [layoutDialog, setLayoutDialog] = useState(null); // 'pageSetup' | 'footnote' | 'citation'
  const insertSpecial = (kind) => {
    if (kind === 'section') {
      if (readOnly) { toast?.('You can only look at this document.', 'warn'); return; }
      setLayoutDialog('section');
      return;
    }
    if (kind === 'pageSetup' || kind === 'footnote' || kind === 'endnote' || kind === 'citation' || kind === 'equation' || kind === 'attachment') { setLayoutDialog(kind); return; }
    if (kind === 'bookmark') { setDialog({ type: 'bookmark' }); return; }
    if (readOnly) { toast?.('You can only look at this document.', 'warn'); return; }
    if (kind === 'bibliography' && richEditor) {
      const r = insertOrUpdateBibliography(richEditor);
      toast?.(r === 'none' ? 'Add a citation first: the list is built from the citations in the text.' : r === 'updated' ? 'References list updated.' : 'References list inserted.', r === 'none' ? 'warn' : 'ok');
    } else if (kind === 'pageNumber') {
      const f = pageSetup.footer || '';
      if (!f.includes('{page}')) updatePageSetup({ footer: f ? `${f} | {page}` : 'Page {page} of {pages}' });
      toast?.('Page numbers are in the footer. They show when you print or save as PDF.', 'ok');
    }
  };

  // ---- The socket ----
  useEffect(() => {
    const p = local ? createLocalProvider(localRef.current.draft) : new YjsProvider({
      url: () => yjsUrl(doc.id, tokenRef.current),
      canEdit: false,
      backup: openBackup(doc.id), // null when this browser has no IndexedDB
      onAuthLost: () => cb.current.onLogout('Your session expired. Sign in again to continue.'),
      onClosedForGood: (code) => cb.current.onExit(code === CLOSE.DOC_GONE ? 'That document was deleted.' : 'You no longer have access to that document.'),
    });
    setYjs(p);
    const typing = typingRef.current;
    return () => { typing.reset(); setYjs(null); p.destroy(); };
  }, [doc.id, local]);

  useEffect(() => { if (yjs) yjs.setCanEdit(!readOnly); }, [yjs, readOnly]);

  useEffect(() => {
    if (!local || !yjs) return undefined;
    const map = yjs.doc.getMap('pageSetup');
    const saveSetup = () => localRef.current.change({ setup: map.get('v'), size: map.get('v').size });
    map.observe(saveSetup);
    return () => map.unobserve(saveSetup);
  }, [local, yjs]);

  const applyRole = useCallback((next, announce) => {
    if (!next) return;
    const prev = roleRef.current;
    roleRef.current = next;
    setRole(next);
    if (announce && next !== prev) {
      cb.current.toast(`Your access changed to ${cap(next)}`, 'info');
      addEvent(`Your access changed to ${cap(next)}`);
    }
  }, [addEvent]);

  useEffect(() => {
    if (!yjs) return undefined;
    const onInfo = (m) => {
      if (m.t === 'hello') {
        setMeId(m.userId);
        setMyName(m.name || 'Someone');
        applyRole(m.role, false);
      } else if (m.t === 'role') {
        applyRole(m.role, true);
      } else if (m.t === 'title') {
        if (m.title !== titleRef.current) addEvent(`Title changed to "${m.title}"`);
        cb.current.onTitle?.(doc.id, m.title);
      }
    };
    const onStatus = () => {
      setStatus(yjs.status);
      if (yjs.status === 'online') quietUntil.current = Date.now() + 1500;
    };
    const offs = [
      yjs.on('status', onStatus),
      yjs.on('synced', () => setSynced(true)),
      yjs.on('busy', () => setBusy(yjs.busy)),
      yjs.on('backup', () => setKept(yjs.backedUp)),
      yjs.on('restored', () => {
        cb.current.toast('Recovered changes from your last session. They are being saved now.', 'ok');
        addEvent('Recovered unsaved changes from an earlier session');
      }),
      yjs.on('info', onInfo),
    ];
    setStatus(yjs.status);
    setBusy(yjs.busy);
    setKept(yjs.backedUp);
    if (yjs.synced) setSynced(true);
    if (yjs.me) onInfo({ t: 'hello', ...yjs.me }); // hello can arrive before this effect runs
    return () => offs.forEach((off) => off());
  }, [yjs, doc.id, applyRole, addEvent]);

  // Everyone else's name, role and typing flag come from Yjs awareness. The same person in two tabs is one entry.
  useEffect(() => {
    if (!yjs || !meId) return undefined;
    const aw = yjs.awareness;
    aw.setLocalStateField('presence', { id: meId, name: myName, role });
    return undefined;
  }, [yjs, meId, myName, role]);

  useEffect(() => {
    if (!yjs) return undefined;
    const aw = yjs.awareness;
    let known = null; // id -> {name, role} as of the last look; null before the first
    let lastUsers = '';
    let lastTyping = '';
    const read = () => {
      const byId = new Map();
      const typing = new Set();
      for (const [cid, st] of aw.getStates()) {
        const p = st?.presence;
        if (!p || !p.id) continue;
        const mine = cid === aw.clientID;
        if (mine || !byId.has(p.id)) byId.set(p.id, { id: p.id, name: p.name || 'Someone', role: normRole(p.role) });
        if (!mine && p.id !== meIdRef.current && st.typing) typing.add(p.name || 'Someone');
      }
      const list = [...byId.values()].sort((a, b) => (a.id === meIdRef.current ? -1 : b.id === meIdRef.current ? 1 : 0));
      const usersSig = list.map((u) => `${u.id}|${u.name}|${u.role}`).join(',');
      if (usersSig !== lastUsers) { lastUsers = usersSig; setUsers(list); }
      const names = [...typing];
      const typingSig = names.join(',');
      if (typingSig !== lastTyping) { lastTyping = typingSig; setTypingNames(names); }
      if (known && yjs.status === 'online' && Date.now() >= quietUntil.current) {
        for (const u of list) {
          if (u.id === meIdRef.current) continue;
          const before = known.get(u.id);
          if (!before) addEvent(`${u.name} joined`);
          else if (u.role && before.role !== u.role) addEvent(`${u.name} is now ${cap(u.role)}`);
        }
        for (const [id, before] of known) if (!byId.has(id) && id !== meIdRef.current) addEvent(`${before.name} left`);
      }
      known = byId;
    };
    aw.on('change', read);
    read();
    return () => aw.off('change', read);
  }, [yjs, addEvent]);

  // ---- The stored copy of the page: seeds a document that predates Yjs ----
  const seedTries = useRef(0);
  const [seedNonce, setSeedNonce] = useState(0); // bump to try again
  useEffect(() => {
    if (local) { setSeed({ state: 'ready', html: localRef.current.draft.html }); return undefined; }
    let off = false;
    let retry = null;
    setSeed((s) => (s.state === 'ready' ? s : { state: 'loading', html: null }));
    api.getDoc(doc.id).then(
      (d) => { if (!off) { seedTries.current = 0; setSeed({ state: 'ready', html: typeof d?.content === 'string' ? d.content : '' }); } },
      (err) => {
        if (off) return;
        if (err?.status === 401) { cb.current.onLogout('Your session expired. Sign in again to continue.'); return; }
        if (err?.status === 403) { cb.current.onExit('You no longer have access to that document.'); return; }
        if (err?.status === 404) { cb.current.onExit('That document was deleted.'); return; }
        seedTries.current += 1;
        if (seedTries.current >= SEED_RETRIES) { setSeed({ state: 'failed', html: null }); return; }
        retry = setTimeout(() => setSeedNonce((n) => n + 1), 1500 * seedTries.current);
      },
    );
    return () => { off = true; clearTimeout(retry); };
  }, [doc.id, seedNonce, local]);
  const retrySeed = () => { seedTries.current = 0; setSeed({ state: 'loading', html: null }); setSeedNonce((n) => n + 1); };

  useEffect(() => {
    if (!ready && synced && meId && seed.state === 'ready') setReady(true);
  }, [ready, synced, meId, seed.state]);

  // ---- Saving state ----
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) setSavedAt(new Date());
    wasBusy.current = busy;
  }, [busy]);
  useEffect(() => {
    setStalled(false);
    if (!busy || status !== 'online') return undefined;
    const t = setTimeout(() => setStalled(true), STALL_MS);
    return () => clearTimeout(t);
  }, [busy, status]);

  // Unconfirmed changes are written to this device (localBackup.js) when the tab is hidden or closed.
  // Only when that is not possible (no IndexedDB, storage refused) does closing the tab lose them: ask first.
  useEffect(() => {
    if (local) return undefined; // local drafts save each edit and have their own unload warning
    const save = () => yjsRef.current?.backupNow();
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    const onUnload = (e) => {
      save();
      const p = yjsRef.current;
      if (p?.busy && !p.backedUp) { e.preventDefault(); e.returnValue = ''; }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [local]);

  // Escape closes the right panel when it floats over the page.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && window.innerWidth <= 1020) setPanelOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Close the "more" menu on any outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = () => setMenuOpen(false);
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  const yjsCollab = useMemo(
    () => (yjs ? { provider: yjs, user: { name: myName, color: colorFor(meId || 'anonymous') } } : null),
    [yjs, myName, meId],
  );

  // ---- Links in the page ----
  const openRichLink = () => {
    if (readOnly || !richEditor) return;
    const { from, to } = richEditor.state.selection;
    const href = richEditor.getAttributes('link').href || '';
    let label = richEditor.state.doc.textBetween(from, to, ' ');
    if (href && !label) {
      richEditor.chain().focus().extendMarkRange('link').run();
      const r = richEditor.state.selection;
      label = richEditor.state.doc.textBetween(r.from, r.to, ' ');
    }
    setDialog({ type: 'link', info: { existing: !!href, label, url: href } });
  };

  const applyRichLink = (data) => {
    setDialog(null);
    if (!richEditor) { return; }

    if (dialog.type === 'link') {
      const { label, url } = data;
      const href = safeHref(url);
      if (!href) { toast('That address is not allowed for a link.', 'warn'); return; }
      const chain = richEditor.chain().focus();
      const hadLink = richEditor.isActive('link');
      const { empty } = richEditor.state.selection;
      const linked = (t) => ({ type: 'text', text: t, marks: [{ type: 'link', attrs: { href } }] });
      if (hadLink && label.trim()) chain.extendMarkRange('link').insertContent(linked(label.trim())).run();
      else if (hadLink) chain.extendMarkRange('link').setLink({ href }).run();
      else if (empty) chain.insertContent(linked(label.trim() || href)).run();
      else chain.setLink({ href }).run();
    } else if (dialog.type === 'bookmark') {
      const { name } = data;
      if (!name || !name.trim()) { toast('Bookmark name cannot be empty', 'warn'); return; }
      richEditor.chain().focus().insertBookmark(name.trim()).run();
    }
  };

  const removeRichLink = () => {
    setDialog(null);
    richEditor?.chain().focus().extendMarkRange('link').unsetLink().run();
  };

  // Print the formatted page (real bold, tables, lists, images).
  const printDocument = async () => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    const d = frame.contentDocument;
    d.open();
    d.write(buildPrintDocument({
      title: doc.title || 'Document',
      html: (richRef.current?.getHTML() || '') + (richEditor ? notesHtml(collectNotes(richEditor.state.doc)) + endnotesHtml(collectEndnotes(richEditor.state.doc)) : ''),
      setup: pageSetup,
      page: pageCss(view),
      font: fontCss(view),
      dir: view.dir,
    }));
    d.close();
    // Give images a moment to load so they are not missing from the printout.
    await Promise.all([...d.images].map((img) => (img.complete ? null : new Promise((res) => {
      img.onload = res;
      img.onerror = res;
      setTimeout(res, 3000);
    }))));
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1500);
  };

  const changeView = (patch) => setView((v) => { const next = { ...v, ...patch }; saveView(next); return next; });
  const [ruler, setRuler] = useState(false);
  const [shelf,setShelf]=useState('');
  const openFind = (replace) => setRichFind({ replace: !!replace });
  const openPanel = (name) => { setTab(name); setPanelOpen(true); };

  const retryNow = () => yjs?.retryNow();

  // Outline and counts follow the page a beat behind typing.
  const deferredHtml = useDeferredValue(pageHtml);
  const headings = useMemo(() => headingsFromHtml(deferredHtml), [deferredHtml]);
  const stats = useMemo(() => htmlStats(deferredHtml), [deferredHtml]);
  const jumpTo = (pos) => {
    richRef.current?.jumpToHeading(pos);
    if (window.innerWidth <= 1020) setPanelOpen(false); // the panel floats over the page on narrow screens
  };

  const copy = () => navigator.clipboard?.writeText(richRef.current?.getText() || '').then(() => toast('Copied to clipboard', 'ok'), () => toast('Could not copy', 'warn'));
  const exportsMenu = useExports({doc,richEditor,buildPrintHtml,pageSetup,view,toast,setMenuOpen,setPrintPreview});

  const RoleIcon = ROLE_ICON[role];
  const shown = users.slice(0, 5);
  const more = users.length - shown.length;
  const others = users.filter((u) => u.id !== meId);
  const saveOk = local ? localSaved : status === 'online' && !busy;
  const saveText = local ? (localSaved ? 'Saved in this browser' : 'Not saved · download a copy') : status === 'online'
    ? (busy ? 'Saving…' : 'All changes saved')
    : status === 'connecting' ? 'Connecting…' : (busy ? `Offline · ${kept ? 'kept on this device, syncs' : 'changes sync'} when you reconnect` : 'Offline');
  const peopleText = status !== 'online'
    ? (status === 'connecting' ? 'Connecting…' : 'Offline, retrying')
    : others.length === 0 ? 'Only you are here' : `${others.length === 1 ? others[0].name : `${others.length} others`} ${others.length === 1 ? 'is' : 'are'} here`;
  const showBanner = seed.state === 'failed' || status === 'offline' || stalled;

  return (
    <>
      <header className="topbar studio-header">
            <div className="doc-title-wrap">
              <button type="button" className="back-btn" onClick={() => onExit()} title="Back to documents" aria-label="Back to documents"><ArrowLeft size={16} /></button>
              <strong className="creative-brand">CoDocs</strong>
              {canEdit
                ? <button type="button" className="doc-title-input doc-title-btn" onClick={() => onDetails(doc)} title="Rename or add a description">{doc.title || 'Untitled'}</button>
                : <h1 className="doc-title-input doc-title-text">{doc.title || 'Untitled'}</h1>}
              <button type="button" className={`bare-icon star-doc ${doc.starred ? 'starred' : ''}`} onClick={() => onStar(doc)} title={doc.starred ? 'Unstar' : 'Star'} aria-label={doc.starred ? 'Remove star' : 'Star document'} aria-pressed={!!doc.starred}>
                <Star size={16} fill={doc.starred ? 'currentColor' : 'none'} />
              </button>
              <button type="button" className="bare-icon file-btn" onClick={(e) => { e.stopPropagation(); setMenuOpen((o) => !o); }} title="Document actions" aria-label="Document actions" aria-expanded={menuOpen}><span>File ▾</span></button>
              {menuOpen && (
                <div className="doc-popover file-pop" role="menu" onClick={(e) => e.stopPropagation()}>
                  <button type="button" role="menuitem" onClick={() => {setMenuOpen(false);onShortcuts();}}>Keyboard shortcuts</button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); copy(); }}><Copy size={14} /> Copy all text</button>
                  {local && <button type="button" role="menuitem" onClick={() => {
                    setMenuOpen(false);
                    const link = document.createElement('a');
                    link.href = URL.createObjectURL(new Blob([buildPrintHtml()], { type: 'text/html' }));
                    link.download = `${doc.title || 'document'}.html`;
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
                  }}><Download size={14} /> Download formatted copy</button>}
                  {exportsMenu.buttons}
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onDuplicate(doc); }}><Copy size={14} /> Make a copy</button>
                  {canEdit && <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onDetails(doc); }}><Pencil width={14} height={14} /> Rename / description</button>}
                  {role === 'OWNER' && <button type="button" role="menuitem" className="danger" onClick={() => { setMenuOpen(false); onDelete(doc); }}><Trash2 size={14} /> Move to trash</button>}
                </div>
              )}
            </div>
        <div className="topbar-actions">
            <div className="collab-presence inline">
              <div className="presence-avatars" aria-label="People in this document">
                {shown.map((u) => <Avatar key={u.id} id={u.id} name={u.id === meId ? `${u.name} (you)` : u.name} image={profiles[u.id]?.avatar} size={24} />)}
                {more > 0 && <span className="avatar more">+{more}</span>}
              </div>
              <span className={`live-text ${status}`}>{peopleText}</span>
              {typingNames.length > 0 && (
                <span className="typing-indicator" role="status" aria-live="polite"><i /><i /><i /> <span className="typing-label">{typingLabel(typingNames)}</span></span>
              )}
            </div>
            <div className="rich-controls">
              {roleKnown && <span className="rolepill">{RoleIcon && <RoleIcon width={13} height={13} />}{cap(role)}</span>}
              {roleKnown && !canEdit && <span className="chip warn"><Eye size={13} /> {role==='COMMENTER'?'Comment only':'View only'}</span>}
              <button type="button" className="bare-icon" title="Find (Ctrl+F)" aria-label="Find in document" onClick={() => openFind(false)}><Search size={15} /></button>
              {!local && <button type="button" className="bare-icon" title="Team chat" aria-label="Team chat" onClick={()=>openPanel('chat')}><ChatIcon size={16}/></button>}
              <button type="button" className="bare-icon" title="Outline" aria-label="Document outline" onClick={() => openPanel('outline')}><ListFilter size={15} /></button>
              {!local && <button type="button" className="bare-icon" title="Version history" aria-label="Version history" onClick={() => openPanel('versions')}><History size={15} /></button>}
            </div>
          {fileImport}
          {accountAction}
          <div className={`save-state ${saveOk ? 'saved' : 'unsaved'}`} role="status" aria-live="polite">
            {saveOk ? <CheckCircle2 size={13} /> : <Clock3 size={13} />}<span>{saveText}</span>
          </div>
          <button type="button" className="bare-icon theme-toggle" onClick={onTheme} title={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`} aria-label={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <Meet key={doc.id} docId={doc.id} myName={myName} meId={meId} local={local} owner={role==="OWNER"} profiles={profiles} onSignIn={()=>onShare(doc)}/>
          {canShare && <button type="button" className="share-top-btn" onClick={() => onShare(doc)}><Share2 size={14} /> Share</button>}
          <button type="button" className={`bare-icon ${panelOpen ? 'on' : ''}`} onClick={() => setPanelOpen((p) => !p)} aria-label="Toggle side panel" aria-pressed={panelOpen} title="History, outline, people and activity">
            {panelOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
          </button>
        </div>
      </header>

      <div className="creative-workspace">
        {(shelf==='Pages'||(shelf==='Templates'&&!readOnly)) && <DesignShelf tab={shelf} choose={setShelf} editor={richEditor} readOnly={readOnly}
          templates={<div className="shelf-actions">{[['meeting-notes','Meeting notes'],['project-plan','Project plan'],['journal-entry','Journal entry']].map(([key,label])=>
                  <button type="button" key={key} onClick={()=>richEditor.chain().focus().insertContentAt(richEditor.state.doc.content.size,toEditorHtml(guestTemplate(key))).run()}>{label}</button>)}
</div>}
          pages={<div className="shelf-actions">
          {richEditor && <Pages editor={richEditor} readOnly={readOnly} close={()=>setShelf('')} toast={toast}/>}
              {headings.length>0 && <div>Outline</div>}
              {headings.map(h=><button type="button" key={h.pos} className="jump-heading" onClick={()=>jumpTo(h.pos)}>{h.title}</button>)}
            </div>}/>}
      <div className={`editor-layout ${panelOpen ? '' : 'right-hidden'}`}>
        <section className="editor-main">
          {showBanner && (
            <div className="banner warn" role="alert">
              <span className="grow">
                {seed.state === 'failed'
                  ? 'The document could not be loaded. It stays read-only until it is.'
                  : status === 'offline'
                    ? `You are offline. Your changes will merge when the connection returns.${busy ? (kept ? ' They are kept on this device, so closing the tab will not lose them.' : ' They could not be stored on this device, so keep this tab open until it reconnects.') : ''}`
                    : `Saving is taking longer than usual.${kept ? ' Your changes are kept on this device meanwhile.' : ' Keep this tab open.'}`}
              </span>
              {seed.state === 'failed' && <button type="button" className="chip" onClick={retrySeed}>Retry</button>}
              {seed.state !== 'failed' && status === 'offline' && <button type="button" className="chip" onClick={retryNow}>Retry now</button>}
              {seed.state !== 'failed' && status !== 'offline' && stalled && <button type="button" className="chip" onClick={retryNow}>Retry</button>}
            </div>
          )}

            <div className="studio-toolbar">
              <Dock setup={pageSetup} change={updatePageSetup} choose={setShelf}
                preview={openPrintPreview} print={printDocument} ruler={ruler} toggleRuler={()=>setRuler(v=>!v)}
                addPage={()=>addDocumentPage(richEditor)} showStyles={()=>setLayoutDialog('styles')}
                editor={richEditor}
                canEdit={!readOnly}
                styles={pageSetup.customStyles}
                onLink={openRichLink}
                onInsert={insertSpecial}
                toast={toast}
              />
            </div>
          <div className="rich-stage studio-stage">
            <div className="paper-scroll rich-scroll">
              {richFind && richEditor && (
                <RichFind
                  key={richFind.replace ? 'replace' : 'find'}
                  editor={richEditor}
                  canEdit={!readOnly}
                  withReplace={richFind.replace}
                  onClose={() => { setRichFind(null); richRef.current?.focus(); }}
                />
              )}
              {!readOnly && richEditor && <SelectionHandles editor={richEditor}/>}
              {ruler && <Ruler setup={pageSetup} zoom={view.zoom} change={updatePageSetup} readOnly={readOnly}/>}
              <style>{customStyleCss(pageSetup, { scope: '.rich-content ' })}</style>
              <div ref={paperRef} className="paper text-paper rich-paper sized" style={{ ...viewStyle(view), ...paperStyle(pageSetup, view.zoom) }} data-watermark={pageSetup.watermark || undefined}>
                <PageBand text={pageSetup.diffFirst ? pageSetup.headerFirst : pageSetup.header} />
                {yjsCollab && (
                  <RichEditor
                    ref={richRef}
                    collab={yjsCollab}
                    seedHtml={seed.html}
                    ready={ready}
                    readOnly={readOnly}
                    onHtml={local ? () => true : (html) => yjs.sendCopy(html)}
                    onLocalHtml={local ? html => localRef.current.change({ html }) : undefined}
                    onPage={setPageHtml}
                    onLocalEdit={() => typingRef.current.touch()}
                    onEditor={setRichEditor}
                    onLink={openRichLink}
                    onFind={openFind}
                  />
                )}
                <NotesPanel editor={richEditor} readOnly={readOnly} />
                <PointerLayer provider={yjs} paperRef={paperRef} />
                <PageBand footer text={pageSetup.diffFirst ? pageSetup.footerFirst : pageSetup.footer} />
              </div>
            </div>

          </div>

          <CanvasStatus editor={richEditor} stats={stats} zoom={view.zoom} setZoom={zoom=>changeView({zoom})} setup={pageSetup} paperRef={paperRef}/>
        </section>

        {panelOpen && (
          <SidePanel
            local={local} tab={tab} setTab={setTab} docId={doc.id} users={users} meId={meId} events={events} profiles={profiles}
            headings={headings} onJump={jumpTo} canEdit={canEdit} toast={toast} currentText={pageHtml}
            onClose={() => setPanelOpen(false)} isOwner={role === 'OWNER'} onShare={() => onShare(doc)}
            onRestored={(html) => richRef.current?.restoreHtml(html)}
            onBeforeVersion={async () => { richRef.current?.copyNow(); await new Promise((r) => setTimeout(r, 250)); }}
          />
        )}
      </div>
      </div>
      {dialog && (
        <LinkModal
          mode={dialog.type}
          initial={dialog.info}
          headings={headings}
          bookmarks={richEditor ? collectBookmarks(richEditor.state.doc) : []}
          onApply={applyRichLink}
          onRemove={removeRichLink}
          onClose={() => { setDialog(null); richRef.current?.focus(); }}
        />
      )}
      {layoutDialog === 'section' && richEditor && (() => {
        const editingSection = richEditor.isActive('pageBreak') && richEditor.getAttributes('pageBreak').kind === 'section';
        return (
          <SectionModal
            editing={editingSection}
            initial={editingSection ? richEditor.getAttributes('pageBreak') : {}}
            onApply={(layout) => {
              const chain = richEditor.chain().focus();
              (editingSection ? chain.setSectionLayout(layout) : chain.insertPageBreak('section', layout)).run();
              setLayoutDialog(null);
            }}
            onClose={() => setLayoutDialog(null)}
          />
        );
      })()}
      {['pageSetup','styles'].includes(layoutDialog) && (
        <PageSetupModal stylesOnly={layoutDialog==='styles'}
          setup={pageSetup}
          readOnly={readOnly}
          onApply={(next) => { updatePageSetup(next); setLayoutDialog(null); toast?.('Page setup saved for everyone on this document.', 'ok'); }}
          onClose={() => setLayoutDialog(null)}
        />
      )}
      {layoutDialog === 'footnote' && (
        <PromptModal
          title="Insert footnote"
          subtitle="The note is numbered in the text and listed under the page."
          fields={[{ key: 'text', label: 'Note', multiline: true, required: true, placeholder: 'What the reader should know…' }]}
          onSubmit={({ text }) => { richEditor?.chain().focus().insertFootnote(text.trim()).run(); setLayoutDialog(null); }}
          onClose={() => { setLayoutDialog(null); richRef.current?.focus(); }}
        />
      )}
      {layoutDialog === 'endnote' && (
        <PromptModal
          title="Insert endnote"
          subtitle="The note is numbered in the text and listed at the end of the document."
          fields={[{ key: 'text', label: 'Note', multiline: true, required: true, placeholder: 'What the reader should know…' }]}
          onSubmit={({ text }) => { richEditor?.chain().focus().insertEndnote(text.trim()).run(); setLayoutDialog(null); }}
          onClose={() => { setLayoutDialog(null); richRef.current?.focus(); }}
        />
      )}
      {layoutDialog === 'equation' && (
        <PromptModal
          title="Insert equation"
          subtitle="Enter a LaTeX expression, for example <code>E = mc^2</code> or <code>\\int_a^b f(x) , dx</code>."
          fields={[{ key: 'latex', label: 'LaTeX', multiline: true, required: true, placeholder: 'E = mc^2' }]}
          onSubmit={({ latex }) => { richEditor?.chain().focus().insertEquation(latex.trim()).run(); setLayoutDialog(null); }}
          onClose={() => { setLayoutDialog(null); richRef.current?.focus(); }}
        />
      )}
      {layoutDialog === 'attachment' && (
        <PromptModal
          title="Insert attachment"
          subtitle="Attach a file to the document (stored as a data URL)."
          fields={[
            { key: 'name', label: 'File name', required: true, placeholder: 'document.pdf' },
            { key: 'src', label: 'Data URL', required: true, placeholder: 'data:application/pdf;base64,...', multiline: true },
            { key: 'size', label: 'Size (bytes)', placeholder: '12345' },
            { key: 'type', label: 'Type', placeholder: 'application/pdf' },
          ]}
          onSubmit={(a) => {
            richEditor?.chain().focus().insertAttachment({
              name: a.name.trim(),
              size: a.size.trim() || '0',
              type: a.type.trim(),
              src: a.src.trim(),
            }).run();
            setLayoutDialog(null);
          }}
          onClose={() => { setLayoutDialog(null); richRef.current?.focus(); }}
        />
      )}
      {layoutDialog === 'citation' && (
        <PromptModal
          title="Insert citation"
          subtitle="Shown as (Author, Year) in the text. Use “References list” to build the bibliography."
          fields={[
            { key: 'author', label: 'Author (Surname, First)', required: true, placeholder: 'Smith, John' },
            { key: 'year', label: 'Year', placeholder: '2020' },
            { key: 'title', label: 'Title', placeholder: 'Title of the work' },
            { key: 'source', label: 'Publisher, journal or web address', placeholder: 'Journal of Examples' },
          ]}
          onSubmit={(c) => { richEditor?.chain().focus().insertCitation({ author: c.author.trim(), year: c.year.trim(), title: c.title.trim(), source: c.source.trim() }).run(); setLayoutDialog(null); }}
          onClose={() => { setLayoutDialog(null); richRef.current?.focus(); }}
        />
      )}
      {printPreview && (
        <div className="modal-backdrop" onClick={closePrintPreview}>
          <div className="modal" style={{ width: 'min(1000px, 96vw)', height: '90vh', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{printPreview.pdf?'Save as PDF':'Print preview'}</h2>
              <button type="button" onClick={closePrintPreview} className="bare-icon"><span>×</span></button>
            </div>
            {printPreview.pdf&&<p className="export-pdf-help"><b>{printPreview.name}.pdf</b> · In the next window choose <strong>Save as PDF</strong> under Destination, then Save. On iPhone, expand the print preview and use Share → Save to Files.</p>}
            <div style={{ flex: 1, border: '1px solid var(--line2)', borderRadius: '8px', overflow: 'hidden' }}>
              <iframe ref={exportsMenu.previewFrame} srcDoc={printPreview.html} style={{ width: '100%', height: '100%', border: '0' }} title="Print preview" />
            </div>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '12px' }}>
              <button type="button" className="chip" onClick={closePrintPreview}>Close</button>
              <button type="button" className="primary-btn" onClick={exportsMenu.printPreviewFrame}>{printPreview.pdf?'Continue to PDF':'Print'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
