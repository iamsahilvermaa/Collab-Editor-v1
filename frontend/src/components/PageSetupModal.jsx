import { useState } from 'react';
import { STYLE_ALIGNS, STYLE_LIMIT, STYLE_SIZES, newStyleId, normalizeStyles } from '../rich/pageSetup.js';
import { BODY_LINES, BODY_SIZES, MARGIN_PRESETS, SIZES, normalizeSetup, pageDims, pageSizeLabel } from '../rich/pageSetup.js';
import { FONTS } from '../editing/viewPrefs.js';
import Modal from './Modal.jsx';
import '../rich/paperSize.css';

const MM = ['top', 'right', 'bottom', 'left'];

// Page setup for the whole document (shared with everyone on it). Size, margins, columns and the
// header / footer apply on screen and when printing or saving as PDF.
export default function PageSetupModal({ stylesOnly, setup, readOnly, onApply, onClose }) {
  const [details,setDetails]=useState(false);
  const [s, setS] = useState(() => normalizeSetup(setup));
  const {w,h}=pageDims(s);
  const invalid=Number(s.margins.left)+Number(s.margins.right)>w-60||Number(s.margins.top)+Number(s.margins.bottom)>h-60;
  const set = (patch) => setS((cur) => ({ ...cur, ...patch }));
  const setMargin = (side, v) => setS((cur) => ({ ...cur, margins: { ...cur.margins, [side]: v } }));
  const fieldset = { disabled: readOnly };
  const [editing, setEditing] = useState(null); // the custom style being edited
  const [styleError, setStyleError] = useState('');
  const saveStyle = () => {
    const name = editing.name.trim();
    if (!name) { setStyleError('Give the style a name.'); return; }
    if (s.customStyles.some((x) => x.id !== editing.id && x.name.toLowerCase() === name.toLowerCase())) { setStyleError('A style with that name already exists.'); return; }
    const { isNew, ...style } = editing;
    const next = s.customStyles.some((x) => x.id === style.id) ? s.customStyles.map((x) => (x.id === style.id ? { ...style, name } : x)) : [...s.customStyles, { ...style, name }];
    set({ customStyles: normalizeStyles(next) });
    setEditing(null);
    setStyleError('');
  };

  return (
    <Modal title={stylesOnly?'Typography & styles':'Page setup'} eyebrow="Whole document" subtitle={readOnly ? 'You can look at these settings but not change them.' : 'Shared with everyone on this document.'} onClose={onClose} className="page-setup">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if(!invalid)onApply(normalizeSetup(s)); }}>
        {!stylesOnly && <div className="setup-tabs">
          <button type="button" aria-pressed={!details} onClick={()=>setDetails(false)}>Paper & margins</button>
          <button type="button" aria-pressed={details} onClick={()=>setDetails(true)}>Header & footer</button>
        </div>}
        <fieldset className="plain"  {...fieldset}>
          {!stylesOnly?details?null:<div className="setup-body">
          <div className="setup-fields">
          <div className="ps-row paper-options">
            <label>Paper size
              <select className="tool-select" value={s.size} onChange={(e) => set({ size: e.target.value })}>
                {Object.entries(SIZES).map(([id, z]) => <option key={id} value={id}>{pageSizeLabel(z)}</option>)}
              </select>
            </label>
            <label>Orientation
              <select className="tool-select" value={s.orientation} onChange={(e) => set({ orientation: e.target.value })}>
                <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
              </select>
            </label>
            <label>Columns
              <select className="tool-select" value={s.columns} onChange={(e) => set({ columns: Number(e.target.value) })}>
                <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
              </select>
            </label>
          </div>

          <div className="card-label">Margins (mm)</div>
          <div className="ps-row">
            {MM.map((side) => (
              <label key={side}>{side[0].toUpperCase() + side.slice(1)}
                <input type="number" min="0" max="60" step="0.5" value={s.margins[side]} onChange={(e) => setMargin(side, e.target.value)} />
              </label>
            ))}
          </div>
          <div className="card-row">
            {Object.entries(MARGIN_PRESETS).map(([id, m]) => <button key={id} type="button" className="chip" aria-pressed={MM.every(k=>Number(s.margins[k])===m[k])} onClick={() => set({ margins: { ...m } })}>{id[0].toUpperCase() + id.slice(1)}</button>)}
            {s.columns > 1 && <label className="inline">Gap <input type="number" min="3" max="30" value={s.columnGap} onChange={(e) => set({ columnGap: e.target.value })} /> mm</label>}
          </div>

          {invalid && <p role="alert">Reduce the margins to leave at least 60 mm for content in each direction.</p>}
          </div>
          <div className="setup-preview">
            <div className="setup-sheet" style={{width:Math.min(154,194*w/h),aspectRatio:w+'/'+h,background:s.pageColor||'#fff'}}>
              <div style={{inset:MM.map(side=>(s.margins[side]*100/(['top','bottom'].includes(side)?h:w))+'%').join(' '),gap:s.columnGap*100/w+'%'}}>
                {Array.from({length:s.columns},(_,i)=><i key={i}/>)}
              </div>
            </div>
            <b>{SIZES[s.size].label}</b><span>{w} × {h} mm</span>
          </div>
          </div>:<>

          <div className="card-label">Default text style</div>
          <div className="ps-row">
            <label>Font
              <select className="tool-select" value={s.bodyFont} onChange={(e) => set({ bodyFont: e.target.value })}>
                <option value="">Each person's choice</option>
                {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </label>
            <label>Size
              <select className="tool-select" value={s.bodySize} onChange={(e) => set({ bodySize: Number(e.target.value) })}>
                <option value={0}>Default</option>
                {BODY_SIZES.map((z) => <option key={z} value={z}>{z}px</option>)}
              </select>
            </label>
            <label>Line spacing
              <select className="tool-select" value={s.bodyLine} onChange={(e) => set({ bodyLine: Number(e.target.value) })}>
                <option value={0}>Default</option>
                {BODY_LINES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
            <label>Space after paragraph
              <select className="tool-select" value={s.bodyGap === null ? '' : s.bodyGap} onChange={(e) => set({ bodyGap: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">Default</option>
                {[0, 4, 8, 12, 16, 24].map((g) => <option key={g} value={g}>{g}px</option>)}
              </select>
            </label>
          </div>

          <div className="card-label">Custom styles</div>
          <p className="hint">Name a look, then pick it from the text style menu in the toolbar. Everyone on the document sees it.</p>
          {s.customStyles.map((st) => (
            <div key={st.id} className="ps-row">
              <span style={{ flex: 1, alignSelf: 'center' }}>{st.name}</span>
              {!readOnly && <button type="button" className="chip" onClick={() => setEditing({ ...st })}>Edit</button>}
              {!readOnly && <button type="button" className="chip" onClick={() => set({ customStyles: s.customStyles.filter((x) => x.id !== st.id) })}>Delete</button>}
            </div>
          ))}
          {!readOnly && !editing && s.customStyles.length < STYLE_LIMIT && (
            <button type="button" className="chip" onClick={() => setEditing({ id: newStyleId(s.customStyles), name: '', font: '', size: 0, color: '', bold: false, italic: false, align: '', line: 0, before: null, after: null, isNew: true })}>New style</button>
          )}
          {editing && (
            <div className="stack">
              <label>Style name<input value={editing.name} maxLength={30} placeholder="Quote, Note, Warning…" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveStyle(); } }} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
              <div className="ps-row">
                <label>Font
                  <select className="tool-select" value={editing.font} onChange={(e) => setEditing({ ...editing, font: e.target.value })}>
                    <option value="">Document font</option>
                    {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </label>
                <label>Size
                  <select className="tool-select" value={editing.size} onChange={(e) => setEditing({ ...editing, size: Number(e.target.value) })}>
                    <option value={0}>Document size</option>
                    {STYLE_SIZES.map((z) => <option key={z} value={z}>{z}px</option>)}
                  </select>
                </label>
                <label>Alignment
                  <select className="tool-select" value={editing.align} onChange={(e) => setEditing({ ...editing, align: e.target.value })}>
                    {STYLE_ALIGNS.map((a) => <option key={a} value={a}>{a ? a[0].toUpperCase() + a.slice(1) : 'Unchanged'}</option>)}
                  </select>
                </label>
              </div>
              <div className="ps-row">
                <label>Space before<select className="tool-select" value={editing.before === null ? '' : editing.before} onChange={(e) => setEditing({ ...editing, before: e.target.value === '' ? null : Number(e.target.value) })}><option value="">Default</option>{[0, 4, 8, 12, 16, 24, 32].map((g) => <option key={g} value={g}>{g}px</option>)}</select></label>
                <label>Space after<select className="tool-select" value={editing.after === null ? '' : editing.after} onChange={(e) => setEditing({ ...editing, after: e.target.value === '' ? null : Number(e.target.value) })}><option value="">Default</option>{[0, 4, 8, 12, 16, 24, 32].map((g) => <option key={g} value={g}>{g}px</option>)}</select></label>
                <label>Line spacing<select className="tool-select" value={editing.line} onChange={(e) => setEditing({ ...editing, line: Number(e.target.value) })}><option value={0}>Default</option>{BODY_LINES.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
              </div>
              <div className="ps-row">
                <label className="check"><input type="checkbox" checked={editing.bold} onChange={(e) => setEditing({ ...editing, bold: e.target.checked })} /> Bold</label>
                <label className="check"><input type="checkbox" checked={editing.italic} onChange={(e) => setEditing({ ...editing, italic: e.target.checked })} /> Italic</label>
                <label className="check"><input type="checkbox" checked={!!editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.checked ? '#3a3f5a' : '' })} /> Text color</label>
                {editing.color && <input type="color" aria-label="Style text color" value={editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.value })} />}
              </div>
              {styleError && <p className="hint" role="alert">{styleError}</p>}
              <div className="row-actions">
                <button type="button" className="btn-primary" onClick={saveStyle}>Save style</button>
                <button type="button" className="chip" onClick={() => { setEditing(null); setStyleError(''); }}>Cancel</button>
              </div>
            </div>
          )}

          </>}
          {!stylesOnly && details && <>

          <p className="hint">Use <code>{'{page}'}</code> for the page number and <code>{'{pages}'}</code> for the page count. Separate left, middle and right with <code>|</code>, for example <code>Report | Draft | Page {'{page}'}</code>.</p>
          <label>Header<input value={s.header} maxLength={160} onChange={(e) => set({ header: e.target.value })} /></label>
          <label>Footer<input value={s.footer} maxLength={160} placeholder="Page {page} of {pages}" onChange={(e) => set({ footer: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={s.diffFirst} onChange={(e) => set({ diffFirst: e.target.checked })} /> Different first page</label>
          {s.diffFirst && (
            <div className="ps-row">
              <label>First page header<input value={s.headerFirst} maxLength={160} onChange={(e) => set({ headerFirst: e.target.value })} /></label>
              <label>First page footer<input value={s.footerFirst} maxLength={160} onChange={(e) => set({ footerFirst: e.target.value })} /></label>
            </div>
          )}
          <label className="check"><input type="checkbox" checked={s.oddEven} onChange={(e) => set({ oddEven: e.target.checked })} /> Different odd and even pages</label>
          {s.oddEven && (
            <div className="ps-row">
              <label>Even page header<input value={s.headerEven} maxLength={160} onChange={(e) => set({ headerEven: e.target.value })} /></label>
              <label>Even page footer<input value={s.footerEven} maxLength={160} onChange={(e) => set({ footerEven: e.target.value })} /></label>
            </div>
          )}

          <div className="card-label">Watermark</div>
          <label>Text on every page<input value={s.watermark} maxLength={40} placeholder="DRAFT, CONFIDENTIAL…" onChange={(e) => set({ watermark: e.target.value })} /></label>
          </>}
        </fieldset>
        <div className="row-actions">
          <button type="button" className="chip" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</button>
          {!readOnly && <button disabled={invalid} className="btn-primary">Apply</button>}
        </div>
      </form>
    </Modal>
  );
}
