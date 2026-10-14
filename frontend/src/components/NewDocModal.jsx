import { useState } from 'react';
import { BookOpen, CalendarDays, CheckCircle2, FilePlus2, FileText } from 'lucide-react';
import Modal from './Modal.jsx';

// Starter text for each template. The document is plain text that the toolbar writes Markdown
// into (# heading, - list), so a template is just some Markdown created together with the document.
export const TEMPLATES = [
  { id: 'blank', name: 'Blank document', hint: 'Start with a clean page', Icon: FilePlus2, body: '' },
  {
    id: 'brief', name: 'Project brief', hint: 'Goals, scope, and milestones', Icon: FileText,
    body: '## Goal\nWhat are we trying to achieve, and why now?\n\n## Scope\n- In scope:\n- Out of scope:\n\n## Milestones\n- [ ] \n- [ ] \n- [ ] \n\n## Risks and open questions\n- \n',
  },
  {
    id: 'meeting', name: 'Meeting notes', hint: 'Agenda, notes, and actions', Icon: CalendarDays,
    body: '## Agenda\n1. \n2. \n3. \n\n## Notes\n- \n\n## Decisions\n- \n\n## Action items\n- [ ] \n- [ ] \n',
  },
  {
    id: 'research', name: 'Research report', hint: 'Insights and recommendations', Icon: BookOpen,
    body: '## Summary\nThe key finding in two or three sentences.\n\n## Method\nHow we looked into it.\n\n## Findings\n- \n- \n\n## Recommendations\n1. \n2. \n',
  },
];

export default function NewDocModal({ onCreate, onClose }) {
  const [templateId, setTemplateId] = useState('blank');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const template = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const finalTitle = title.trim() || (template.id === 'blank' ? 'Untitled document' : template.name);
    try { await onCreate(finalTitle, description.trim(), template.body); } finally { setBusy(false); }
  };

  return (
    <Modal title="What are we creating?" eyebrow="New document" subtitle="Choose a starting point. You can change everything later." onClose={onClose} className="new-modal">
      <form onSubmit={submit}>
        <div className="template-grid" role="radiogroup" aria-label="Template">
          {TEMPLATES.map(({ id, name, hint, Icon }) => (
            <button type="button" key={id} role="radio" aria-checked={templateId === id} className={`template-card ${templateId === id ? 'selected' : ''}`} onClick={() => setTemplateId(id)}>
              <span><Icon size={19} /></span><b>{name}</b><small>{hint}</small>
              {templateId === id && <CheckCircle2 size={15} className="template-check" />}
            </button>
          ))}
        </div>
        <label className="field-label">Document name
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={template.id === 'blank' ? 'Untitled document' : template.name} maxLength={200} autoFocus />
        </label>
        <label className="field-label">Description <span className="muted">(optional)</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this document for?" maxLength={500} rows={2} />
        </label>
        <div className="modal-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn" disabled={busy}><FilePlus2 size={15} /> {busy ? 'Creating…' : 'Create document'}</button>
        </div>
      </form>
    </Modal>
  );
}
