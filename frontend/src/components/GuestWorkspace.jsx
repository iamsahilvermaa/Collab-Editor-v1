import { useEffect, useMemo, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { EditorContent, useEditor } from '@tiptap/react';
import { buildExtensions } from '../rich/extensions.js';
import { cleanHtml } from '../rich/html.js';
import { DEFAULT_SETUP, paperStyle, SIZES } from '../rich/pageSetup.js';
import FileImport from './FileImport.jsx';
import { addDocumentPage, useManualPages } from '../rich/useManualPages.js';
import '../rich/rich.css';
import './guestWorkspace.css';

function GuestEditor({ draft, onUpdate, onEditor }) {
  const extensions = useMemo(() => buildExtensions(), []);
  const [initialHtml] = useState(() => cleanHtml(draft.html));
  const editor = useEditor({
    extensions,
    content: initialHtml,
    editorProps: { attributes: { class: 'rich-content', 'aria-label': 'Document text' } },
    onUpdate: ({ editor: current }) => onUpdate({ html: current.getHTML() }),
  });
  useManualPages(editor);
  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor, onEditor]);
  const last = (event) => event.preventDefault();
  return <>
    {editor && <div className="codocs-guest-format" aria-label="Formatting">
      <button type="button" className="secondary-btn" onMouseDown={last} onClick={() => editor.chain().focus().toggleBold().run()}>Bold</button>
      <button type="button" className="secondary-btn" onMouseDown={last} onClick={() => editor.chain().focus().toggleItalic().run()}>Italic</button>
      <button type="button" className="secondary-btn" onMouseDown={last} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>Heading</button>
      <button type="button" className="secondary-btn" onMouseDown={last} onClick={() => editor.chain().focus().toggleBulletList().run()}>List</button>
      <label>Selected image width <select aria-label="Selected image width" defaultValue="" onChange={event => {
        const width = event.target.value;
        if (width && editor.isActive('image')) editor.chain().focus().updateAttributes('image', { width }).run();
        event.target.value = '';
      }}><option value="">Resize image</option>{[25, 50, 75, 100].map(width => <option key={width} value={width + '%'}>{width}%</option>)}</select></label>
    </div>}
    <EditorContent editor={editor} className="rich-root" />
  </>;
}

export default function GuestWorkspace({ theme, onTheme, drafts, draft, status, hasUnsaved, onOpen, onCreate, onEdit, onClose, onSignIn, onShare, onImport }) {
  const [draftEditor, setDraftEditor] = useState(null);
  useEffect(() => {
    if (!hasUnsaved) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);
  const exportDraft = () => {
    const blob = new Blob(['<!doctype html><meta charset="utf-8">', cleanHtml(draft.html)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = (draft.title.trim().replace(/[^\p{L}\p{N}\-_ ]/gu, '') || 'draft') + '.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  return <div className={'app codocs-guest ' + theme}>
    <main className={'main-area ' + (draft ? 'editing' : '')}>
      <header className="topbar">
        <div className="breadcrumbs"><span>CoDocs</span><b>{draft ? 'Local draft' : 'Guest workspace'}</b></div>
        <div className="topbar-actions codocs-guest-actions">
          <button type="button" className="bare-icon theme-toggle" onClick={onTheme} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
          <FileImport onImport={onImport} />
          <button type="button" className="secondary-btn" onClick={onSignIn}>Sign in / Sign up</button>
          {draft && <button type="button" className="share-top-btn" onClick={onShare}>Share</button>}
        </div>
      </header>
      {draft ? <>
        <div className="codocs-guest-toolbar">
          <button type="button" className="secondary-btn" onClick={onClose}>Back to drafts</button>
          <input className="doc-title-input" aria-label="Document title" maxLength={200} value={draft.title} onChange={event => onEdit({ title: event.target.value })} />
          <label>Paper size <select aria-label="Paper size" value={draft.size || 'a4'} onChange={event => onEdit({ size: event.target.value })}>
            {Object.entries(SIZES).map(([id, size]) => <option key={id} value={id}>{size.label}</option>)}
          </select></label>
          <button type="button" className="secondary-btn codocs-add-page" disabled={!draftEditor}
            onMouseDown={event => event.preventDefault()} onClick={() => addDocumentPage(draftEditor)}>+ Add Page</button>
          <button type="button" className="secondary-btn" onClick={exportDraft}>Download draft</button>
          <span role="status">{status === 'saved' ? 'Saved in this browser' : 'Not saved in this browser. Download a copy before leaving.'}</span>
        </div>
        <div className="paper-scroll rich-scroll">
          <div className="paper text-paper rich-paper sized" style={paperStyle({ ...DEFAULT_SETUP, size: draft.size || 'a4' }, 100)}>
            <GuestEditor key={draft.id} draft={draft} onUpdate={onEdit} onEditor={setDraftEditor} />
          </div>
        </div>
      </> : <section className="workspace-page">
        <div className="workspace-heading"><div><h1>Guest workspace</h1><p>Start writing without an account. Drafts stay in this browser. Sign in to share.</p></div></div>
        <div className="document-grid">
          <button type="button" className="secondary-btn codocs-draft-card" onClick={onCreate}>+ New document</button>
          {drafts.map(item => <button type="button" key={item.id} className="secondary-btn codocs-draft-card" onClick={() => onOpen(item.id)}>{item.title.trim() || 'Untitled document'}</button>)}
        </div>
      </section>}
    </main>
  </div>;
}
