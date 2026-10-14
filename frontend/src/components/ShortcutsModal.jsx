import Modal from './Modal.jsx';

const mod = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl');

// Only shortcuts that really exist in this app (see Editor.jsx onKeyDown and App.jsx).
export default function ShortcutsModal({ onClose }) {
  const m = mod();
  const rows = [
    ['Bold', `${m} + B`],
    ['Italic', `${m} + I`],
    ['Underline', `${m} + U`],
    ['Insert link', `${m} + K`],
    ['Undo', `${m} + Z`],
    ['Redo', `${m} + Y  /  ${m} + Shift + Z`],
    ['Find', `${m} + F`],
    ['Find and replace', `${m} + H`],
    ['Paragraph style (normal, 1–3)', `${m} + Alt + 0…3`],
    ['New document', 'Alt + Shift + N'],
    ['Duplicate document', 'Alt + Shift + D'],
    ['Rename document', 'Alt + Shift + R'],
    ['Star document', 'Alt + Shift + S'],
    ['Collapse / expand sidebar', 'Alt + Shift + O'],
    ['Close dialog or find bar', 'Esc'],
  ];
  return (
    <Modal title="Keyboard shortcuts" eyebrow="Quick reference" subtitle="Work a little faster with these shortcuts." onClose={onClose} className="shortcuts-modal">
      {rows.map(([label, keys]) => (
        <div className="shortcut-row" key={label}><span>{label}</span><kbd>{keys}</kbd></div>
      ))}
      <div className="modal-footer"><button type="button" className="primary-btn" onClick={onClose}>Done</button></div>
    </Modal>
  );
}
