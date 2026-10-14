import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

const when = (v) => {
  const t = v.createdAt || v.created_at;
  return t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
};
const kindLabel = { MANUAL: 'Saved', AUTO: 'Auto', PRE_RESTORE: 'Before restore' };

// Version history from the server: save a named version, preview one, restore it.
export default function VersionsPanel({ docId, canRestore, canCreate, toast }) {
  const [versions, setVersions] = useState(null);
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState(null);

  const load = useCallback(() => {
    api.listVersions(docId).then(setVersions).catch((e) => toast(e.message, 'warn'));
  }, [docId, toast]);
  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    try { await api.createVersion(docId, label.trim() || 'Saved version'); setLabel(''); toast('Version saved', 'ok'); load(); }
    catch (err) { toast(err.message, 'warn'); }
  };
  const view = async (v) => {
    try { setPreview({ ...v, ...(await api.getVersion(docId, v.id)) }); }
    catch (err) { toast(err.message, 'warn'); }
  };
  const restore = async (v) => {
    if (!confirm('Restore this version? Your current text is kept as a "Before restore" version.')) return;
    try { await api.restoreVersion(docId, v.id); setPreview(null); toast('Version restored', 'ok'); load(); }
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
          <pre>{preview.content || '(empty)'}</pre>
          {canRestore && <button type="button" className="primary-btn wide" onClick={() => restore(preview)}>Restore this version</button>}
        </div>
      )}
    </div>
  );
}
