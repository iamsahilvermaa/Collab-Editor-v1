import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { diffWords, changeCount } from '../rich/diff.js';
import { cleanHtml, htmlText, toEditorHtml } from '../rich/html.js';

const when = (v) => {
  const t = v.createdAt || v.created_at;
  return t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
};
const kindLabel = { MANUAL: 'Saved', AUTO: 'Auto', PRE_RESTORE: 'Before restore' };

// Version history from the server: save a named version, preview one, restore it.
// `onBeforeVersion()` (Yjs mode) sends the editor's pending HTML copy first, so the server's copy of the
// page, which versions are cut from, is as fresh as it can be.
// `onRestored(content)` lets the editor write the restored text into a live (Yjs) page: the server only
// changes its own copy, and in Yjs mode the page itself is the shared Yjs document.
export default function VersionsPanel({ docId, canRestore, canCreate, toast, currentText = '', onRestored, onBeforeVersion }) {
  const [versions, setVersions] = useState(null);
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState(null);
  const [compare, setCompare] = useState(false); // show what changed between this version and the document now

  const load = useCallback(() => {
    api.listVersions(docId).then(setVersions).catch((e) => toast(e.message, 'warn'));
  }, [docId, toast]);
  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    try { await onBeforeVersion?.(); await api.createVersion(docId, label.trim() || 'Saved version'); setLabel(''); toast('Version saved', 'ok'); load(); }
    catch (err) { toast(err.message, 'warn'); }
  };
  const view = async (v) => {
    try { setPreview({ ...v, ...(await api.getVersion(docId, v.id)) }); setCompare(false); }
    catch (err) { toast(err.message, 'warn'); }
  };
  const restore = async (v) => {
    if (!confirm('Restore this version? Your current text is kept as a "Before restore" version.')) return;
    try {
      await onBeforeVersion?.();
      await api.restoreVersion(docId, v.id);
      onRestored?.(v.content ?? '');
      setPreview(null); toast('Version restored', 'ok'); load();
    }
    catch (err) { toast(err.status === 403 ? 'Only editors can restore versions.' : err.message, 'warn'); }
  };

  return (
    <div className="versions">
      {canCreate && (
        <form onSubmit={create} className="inline-form">
          <input placeholder="Name this version" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Version name" />
          <button className="secondary-btn">Save</button>
        </form>
      )}
      <ul className="vlist">
        {versions === null && <li className="muted small pad">Loading…</li>}
        {versions && versions.length === 0 && <li className="muted small pad">No versions yet. Save one to mark this moment.</li>}
        {(versions || []).map((v) => (
          <li key={v.id}>
            <button type="button" className={`version-row vbtn ${preview?.id === v.id ? 'active' : ''}`} onClick={() => view(v)}>
              <span className="version-point" />
              <div>
                <b>{v.label || kindLabel[v.kind] || v.kind}</b>
                <small><span className={`vtag k-${v.kind}`}>{kindLabel[v.kind] || v.kind}</span> {when(v)}</small>
              </div>
            </button>
          </li>
        ))}
      </ul>
      {preview && (
        <div className="preview">
          <div className="preview-head">
            <strong>{preview.label || kindLabel[preview.kind] || 'Version'}</strong>
            <button type="button" className="link" onClick={() => setPreview(null)}>Close</button>
          </div>
          {preview.content ? (
            <>
              <label className="compare-toggle">
                <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> Show what changed since this version
              </label>
              {compare ? <VersionDiff before={preview.content} after={currentText} /> : (
                <div className="rendered version-doc" dangerouslySetInnerHTML={{ __html: cleanHtml(toEditorHtml(preview.content)) }} />
              )}
            </>
          ) : <p className="muted small">(empty)</p>}
          {canRestore && <button type="button" className="primary-btn wide" onClick={() => restore(preview)}>Restore this version</button>}
        </div>
      )}
    </div>
  );
}

// Words that are in the version but gone now are struck through in red; words added since are green.
function VersionDiff({ before, after }) {
  const parts = diffWords(htmlText(toEditorHtml(before)), htmlText(toEditorHtml(after)));
  const changes = changeCount(parts);
  return (
    <div className="version-diff">
      <p className="muted small">{changes === 0 ? 'No differences: this version matches the document now.' : `${changes} ${changes === 1 ? 'change' : 'changes'} since this version. `}<span className="diff-key"><del className="diff-del">removed</del> <ins className="diff-add">added</ins></span></p>
      <div className="diff-body">
        {parts.map((p, i) => {
          if (p.text === '\n') return <br key={i} />;
          if (p.type === 'add') return <ins key={i} className="diff-add">{p.text} </ins>;
          if (p.type === 'del') return <del key={i} className="diff-del">{p.text} </del>;
          return <span key={i}>{p.text} </span>;
        })}
      </div>
    </div>
  );
}
