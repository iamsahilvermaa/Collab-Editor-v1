import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { applyUpdate } from 'yjs';
import { ySyncPluginKey } from 'y-prosemirror';
import { BubbleMenu, EditorContent, useEditor } from '@tiptap/react';
import { buildExtensions } from './extensions.js';
import { cleanHtml, toEditorHtml } from './html.js';
import { safeHref } from '../editing/format.js';
import { SelectionBubble } from './Dock.jsx';
import { collabExtensions } from './collab.js';
import { seedUpdate } from './yjsSeed.js';
import { useManualPages } from './useManualPages.js';
import './rich.css';

// The page itself: a Tiptap editor that shows bold, italic, tables, lists and images as you type.
//
// The page lives in the shared Yjs document (`collab` = { provider, user }): every keystroke is merged
// there, so two people typing at once cannot overwrite each other.
//
// Two slower jobs ride along:
//  * the HTML copy: one editor (provider.isLeader()) hands the page's HTML to `onHtml` a couple of
//    seconds after typing stops; the server stores it for search, versions, print and the list.
//    "Leader" is whatever the editors claim in awareness, and a client can claim anything, so it is only
//    a way to avoid N editors all sending the same copy. Every other editor sends too, but at most once
//    per BACKUP_COPY_MS: if a (lying or crashed) leader never writes, the copy is at most that stale.
//  * `onPage(html)` follows every change (mine or another person's) a little behind, for the outline,
//    word count and version compare.
//
// `seedHtml` is the stored HTML of a document that existed before the Yjs move. Only the first editor
// to open such a document builds the Yjs page from it (see yjsSeed.js). `ready` must stay false until
// `seedHtml` has been fetched, or an empty page could be saved over the old text.
const COPY_DELAY_MS = 2000;
const COPY_MAX_MS = 10000; // keep typing for minutes and the copy is still written at least this often
const PAGE_DELAY_MS = 400;
const BACKUP_COPY_MS = 30000; // how often an editor that is not the leader still writes the copy

const RichEditor = forwardRef(function RichEditor({ collab, seedHtml = null, ready = false, readOnly, onHtml, onPage, onLocalEdit, onLocalHtml, onEditor, onLink, onFind }, ref) {
  const seedRef = useRef(seedHtml);
  seedRef.current = seedHtml;
  const live = useRef({});
  live.current = { provider: collab.provider, ready }; // the editor callbacks below are created once, so they read the latest through this
  const [synced, setSynced] = useState(!!collab.provider.synced);
  const cb = useRef({});
  cb.current = { onHtml, onPage, onLocalEdit, onLocalHtml, onLink, onFind };
  const editorRef = useRef(null);
  const alive = useRef(true);
  const dirty = useRef(false); // the page changed since the last copy went out
  const timer = useRef(null);
  const firstDirty = useRef(0);
  const lastCopyAt = useRef(0); // when this editor last sent a copy
  const pageTimer = useRef(null);

  // Hand the HTML copy to the server, unless another editor is the one that writes it. When it cannot
  // go out right now (offline, page not loaded yet) it is tried again, so the copy is not lost.
  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    firstDirty.current = 0;
    const ed = editorRef.current;
    if (!dirty.current || !ed || ed.isDestroyed) return;
    const { provider, ready: loaded } = live.current;
    let wait = COPY_DELAY_MS; // when to look again
    if (provider.synced && loaded) {
      const sinceCopy = Date.now() - lastCopyAt.current;
      if (provider.isLeader() || sinceCopy >= BACKUP_COPY_MS) {
        if (cb.current.onHtml(ed.getHTML()) !== false) { lastCopyAt.current = Date.now(); dirty.current = false; return; }
      } else {
        wait = BACKUP_COPY_MS - sinceCopy; // not my turn: the leader writes it, I check again later
      }
    }
    if (alive.current) timer.current = setTimeout(flush, wait);
  };

  const emitPage = () => {
    pageTimer.current = null;
    const ed = editorRef.current;
    if (ed && !ed.isDestroyed) cb.current.onPage?.(ed.getHTML());
  };

  const editor = useEditor({
    extensions: [...buildExtensions({ history: false }), ...collabExtensions(collab)], // Yjs has its own per-user undo
    editable: !readOnly,
    shouldRerenderOnTransaction: false, // the dock and find card follow the editor themselves
    onBlur: () => flush(),
    editorProps: {
      attributes: { class: 'rich-content', 'aria-label': 'Document text', spellcheck: 'true' },
      handleClick: (view, pos, event) => {
        const a = event.target?.closest ? event.target.closest('a') : null;
        if (!a) return false;
        const raw = a.getAttribute('href') || '';
        if (raw.startsWith('#')) { // a link to a heading (table of contents): jump, no modifier key needed
          try {
            const target = view.dom.querySelector(`[id="${CSS.escape(decodeURIComponent(raw.slice(1)))}"]`);
            if (target) { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); return true; }
          } catch { /* bad link: ignore */ }
          return false;
        }
        if (event.ctrlKey || event.metaKey) {
          const href = safeHref(raw);
          if (href) window.open(href, '_blank', 'noopener,noreferrer');
          return true;
        }
        return false;
      },
      handleKeyDown: (view, event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
        const key = event.key.toLowerCase();
        if (key === 'k') { event.preventDefault(); cb.current.onLink?.(); return true; }
        if (key === 'f') { event.preventDefault(); cb.current.onFind?.(false); return true; }
        if (key === 'h') { event.preventDefault(); cb.current.onFind?.(true); return true; }
        return false;
      },
    },
    onUpdate: ({ transaction, editor: current }) => {
      cb.current.onLocalHtml?.(current.getHTML());
      // Any change, mine or someone else's, makes the HTML copy stale. Only the leader writes it.
      dirty.current = true;
      const now = Date.now();
      if (!firstDirty.current) firstDirty.current = now;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, Math.max(0, Math.min(COPY_DELAY_MS, COPY_MAX_MS - (now - firstDirty.current))));
      if (!pageTimer.current) pageTimer.current = setTimeout(emitPage, PAGE_DELAY_MS);
      // "I am typing": my own keystrokes and my own undo, not changes that arrived from the server.
      const sync = transaction?.getMeta?.(ySyncPluginKey);
      if (!sync?.isChangeOrigin || sync.isUndoRedoOperation) cb.current.onLocalEdit?.();
    },
  });
  editorRef.current = editor;
  useManualPages(editor);

  // Never leave the copy unsent: when the tab is hidden or closed, or this page goes away.
  useEffect(() => {
    alive.current = true;
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', flush);
      flush();
      alive.current = false;
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      if (pageTimer.current) { clearTimeout(pageTimer.current); pageTimer.current = null; }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the connection, and show my name and colour on my cursor.
  useEffect(() => {
    setSynced(collab.provider.synced);
    return collab.provider.on('synced', () => setSynced(true));
  }, [collab.provider]);
  useEffect(() => {
    if (editor && collab.user) editor.commands.updateUser(collab.user);
  }, [editor, collab.user?.name, collab.user?.color]); // eslint-disable-line react-hooks/exhaustive-deps
  // The outline, counts and version compare start from the loaded page.
  useEffect(() => { if (editor && synced) emitPage(); }, [editor, synced]); // eslint-disable-line react-hooks/exhaustive-deps

  // First open of an old document: the server holds no updates yet, so build them from the stored
  // HTML. Never before the old copy has arrived (ready), or an empty page would be saved.
  useEffect(() => {
    if (!editor || !synced || !ready || seedHtml == null) return;
    const p = collab.provider;
    if (p.replayed > 0) return; // the server had stored updates: the page is already there
    // An editor sends the seed. A viewer builds the same page locally and sends nothing (the provider
    // keeps it as "local only" and sends the whole state if the viewer is made an editor later).
    // The parent also sets canEdit, but its effect runs after this one: the seed must not be applied while
    // the provider still thinks an editor is a viewer, or it would never be sent.
    if (!readOnly) p.setCanEdit(true);
    const frag = p.doc.getXmlFragment('default');
    if (frag.length > 0 && frag.toString().replace(/<paragraph[^>]*><\/paragraph>/g, '') !== '') return; // already has real content
    applyUpdate(p.doc, seedUpdate(editor.schema, cleanHtml(toEditorHtml(seedRef.current))));
  }, [editor, collab.provider, synced, ready, seedHtml, readOnly]);

  useEffect(() => { if (editor) editor.setEditable(!readOnly); }, [editor, readOnly]);
  useEffect(() => { onEditor?.(editor || null); }, [editor, onEditor]);

  useImperativeHandle(ref, () => ({
    getHTML: () => (editor ? editor.getHTML() : ''),
    getText: () => (editor ? editor.getText({ blockSeparator: '\n\n' }) : ''),
    flush,
    // Send the HTML copy right now from THIS editor, leader or not (before saving a named version or
    // restoring one, the server must read what this person sees, not a copy up to 2 s old).
    copyNow: () => {
      if (!editor || editor.isDestroyed) return false;
      return cb.current.onHtml(editor.getHTML()) !== false;
    },
    focus: () => editor?.commands.focus(),
    // Replace the whole page with a restored version, as ONE change that every editor receives.
    // (The server only restores its own copy; the page itself is the shared Yjs document.)
    restoreHtml: (html) => {
      if (!editor) return;
      editor.commands.setContent(cleanHtml(toEditorHtml(html)), true);
    },
    jumpToHeading: (index) => {
      if (!editor) return;
      const node = editor.view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')[index];
      if (!node) return;
      editor.chain().focus().setTextSelection(editor.view.posAtDOM(node, 0)).run();
      node.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
  }), [editor]);

  return (
    <>
      <EditorContent editor={editor} className="rich-root" />
      {editor && !readOnly && (
        <BubbleMenu
          editor={editor}
          tippyOptions={{ duration: 120, placement: 'top', maxWidth: 'none' }}
          shouldShow={({ editor: e, state }) => !state.selection.empty && !e.isActive('image') && !e.isActive('codeBlock')}
        >
          <SelectionBubble editor={editor} onLink={onLink} />
        </BubbleMenu>
      )}
    </>
  );
});

export default RichEditor;
