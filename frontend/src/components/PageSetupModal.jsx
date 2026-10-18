import { useState } from 'react';
import { MARGIN_PRESETS, SIZES, normalizeSetup } from '../rich/pageSetup.js';
import Modal from './Modal.jsx';

const MM = ['top', 'right', 'bottom', 'left'];

// Page setup for the whole document (shared with everyone on it). Size, margins, columns and the
// header / footer apply on screen and when printing or saving as PDF.
export default function PageSetupModal({ setup, readOnly, onApply, onClose }) {
  const [s, setS] = useState(() => normalizeSetup(setup));
  const set = (patch) => setS((cur) => ({ ...cur, ...patch }));
  const setMargin = (side, v) => setS((cur) => ({ ...cur, margins: { ...cur.margins, [side]: v } }));
  const fieldset = { disabled: readOnly };

  return (
    <Modal title="Page setup" eyebrow="Whole document" subtitle={readOnly ? 'You can look at these settings but not change them.' : 'Shared with everyone on this document.'} onClose={onClose} className="page-setup">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onApply(normalizeSetup(s)); }}>
        <fieldset className="plain" {...fieldset}>
          <div className="ps-row">
            <label>Paper
              <select className="tool-select" value={s.size} onChange={(e) => set({ size: e.target.value })}>
                {Object.entries(SIZES).map(([id, z]) => <option key={id} value={id}>{z.label} ({z.w} × {z.h} mm)</option>)}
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
            {Object.entries(MARGIN_PRESETS).map(([id, m]) => <button key={id} type="button" className="chip" onClick={() => set({ margins: { ...m } })}>{id[0].toUpperCase() + id.slice(1)}</button>)}
            {s.columns > 1 && <label className="inline">Gap <input type="number" min="3" max="30" value={s.columnGap} onChange={(e) => set({ columnGap: e.target.value })} /> mm</label>}
          </div>

          <div className="card-label">Header and footer</div>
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
        </fieldset>
        <p className="hint">Headers, footers, page numbers and the watermark appear when you print or save as PDF. They need a current Chrome or Edge; other browsers may skip header and footer text.</p>
        <div className="row-actions">
          {!readOnly && <button className="btn-primary">Apply</button>}
          <button type="button" className="chip" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</button>
        </div>
      </form>
    </Modal>
  );
}
