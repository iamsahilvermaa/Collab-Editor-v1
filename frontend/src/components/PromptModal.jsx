import { useState } from 'react';
import Modal from './Modal.jsx';

// A small form dialog: fields = [{ key, label, placeholder, multiline, required, initial }].
export default function PromptModal({ title, subtitle, fields, submitLabel = 'Insert', onSubmit, onClose }) {
  const [vals, setVals] = useState(() => Object.fromEntries(fields.map((f) => [f.key, f.initial || ''])));
  const ok = fields.filter((f) => f.required).every((f) => vals[f.key].trim());
  return (
    <Modal title={title} subtitle={subtitle} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit(vals); }}>
        {fields.map((f, i) => (
          <label key={f.key}>
            {f.label}
            {f.multiline
              ? <textarea rows={3} autoFocus={i === 0} value={vals[f.key]} placeholder={f.placeholder} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
              : <input autoFocus={i === 0} value={vals[f.key]} placeholder={f.placeholder} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />}
          </label>
        ))}
        <div className="row-actions"><button className="btn-primary" disabled={!ok}>{submitLabel}</button></div>
      </form>
    </Modal>
  );
}
