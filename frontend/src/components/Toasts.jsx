import { CheckCircle2, X } from 'lucide-react';

// Stack of short messages in the bottom-right corner. `kind` is ok | warn | info.
export default function Toasts({ items, onDismiss }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.kind || 'info'}`}>
          <CheckCircle2 size={16} />
          <span className="toast-text">{t.text}</span>
          {onDismiss && (
            <button type="button" className="bare-icon" onClick={() => onDismiss(t.id)} aria-label="Dismiss message"><X size={13} /></button>
          )}
        </div>
      ))}
    </div>
  );
}
