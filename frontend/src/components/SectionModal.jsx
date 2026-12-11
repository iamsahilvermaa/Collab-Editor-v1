import { useState } from 'react';
import { SECTION_MARGINS, cleanSection } from '../rich/pageSetup.js';
import Modal from './Modal.jsx';

// Settings for a section break: what the text after the break looks like when printed.
// Anything left on "Same as document" comes from Page setup.
export default function SectionModal({ initial, editing, onApply, onClose }) {
  const [s, setS] = useState(() => cleanSection(initial));
  const set = (patch) => setS((cur) => ({ ...cur, ...patch }));
  return (
    <Modal
      title={editing ? 'Section settings' : 'Insert section break'}
      eyebrow="Page layout"
      subtitle="The text after this break starts on a new page. These settings last until the next section break and appear when you print or save as PDF."
      onClose={onClose}
      className="page-setup"
    >
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onApply(cleanSection(s)); }}>
        <div className="ps-row">
          <label>Columns
            <select className="tool-select" value={s.columns} onChange={(e) => set({ columns: Number(e.target.value) })}>
              <option value={0}>Same as document</option>
              <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
            </select>
          </label>
          <label>Orientation
            <select className="tool-select" value={s.orientation} onChange={(e) => set({ orientation: e.target.value })}>
              <option value="">Same as document</option>
              <option value="portrait">Portrait</option><option value="landscape">Landscape</option>
            </select>
          </label>
          <label>Margins
            <select className="tool-select" value={s.margins} onChange={(e) => set({ margins: e.target.value })}>
              <option value="">Same as document</option>
              {SECTION_MARGINS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
            </select>
          </label>
        </div>
        <div className="row-actions">
          <button className="btn-primary">{editing ? 'Apply' : 'Insert'}</button>
          <button type="button" className="chip" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
