import { Activity, History, ListFilter, UserPlus, Users, MessageCircle } from 'lucide-react';
import Avatar from './Avatar.jsx';
import VersionsPanel from './VersionsPanel.jsx';
import CommentsPanel from './CommentsPanel.jsx';

const TABS = [
  { id: 'versions', label: 'History', Icon: History },
  { id: 'comments', label: 'Comments', Icon: MessageCircle },
  { id: 'outline', label: 'Outline', Icon: ListFilter },
  { id: 'people', label: 'People', Icon: Users },
  { id: 'activity', label: 'Activity', Icon: Activity },
];
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');
const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Right-hand panel of the editor: version history, headings outline, who is here, and a short
// activity log (joins, leaves, role and title changes).
export default function SidePanel({ tab, setTab, docId, users, meId, events, headings, onJump, canEdit, toast, onClose, isOwner, onShare, currentText, onRestored, onBeforeVersion }) {
  return (
    <aside className="right-panel" aria-label="Document panel">
      <div className="right-panel-top">
        <div className="right-tabs" role="tablist">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>
      <div className="side-body">
        {tab === 'versions' && <VersionsPanel docId={docId} canRestore={canEdit} canCreate={canEdit} toast={toast} currentText={currentText} onRestored={onRestored} onBeforeVersion={onBeforeVersion} />}
        {tab === 'comments' && <CommentsPanel docId={docId} canEdit={canEdit} meId={meId} toast={toast} />}
        {tab === 'outline' && (
          <ul className="outline">
            {headings.length === 0 && <li className="muted small pad">Headings in this document show up here. Use Title or Heading 1–6, then click a row to jump.</li>}
            {headings.map((h, i) => (
              <li key={`${h.pos}-${i}`}>
                <button type="button" className={`outline-item lv${h.level}`} onClick={() => onJump(h.pos)}>{h.title}</button>
              </li>
            ))}
          </ul>
        )}
        {tab === 'people' && (
          <div className="people-wrap">
            <div className="share-section-title">Here now <span>{users.length} {users.length === 1 ? 'person' : 'people'}</span></div>
            <ul className="people">
              {users.map((u) => (
                <li key={u.id}>
                  <Avatar id={u.id} name={u.name} size={28} />
                  <div className="grow">
                    <div className="ellipsis">{u.name}{u.id === meId && <span className="muted"> (you)</span>}</div>
                    <div className="muted small">{cap(u.role) || 'Member'}</div>
                  </div>
                  <span className="dot ok" title="Online" />
                </li>
              ))}
              {users.length === 0 && <li className="muted small">Nobody here yet.</li>}
            </ul>
            {isOwner && <button type="button" className="secondary-btn manage-access" onClick={onShare}><UserPlus size={14} /> Manage access</button>}
          </div>
        )}
        {tab === 'activity' && (
          <div className="activity-panel">
            {events.length === 0 && <div className="muted small">Joins, leaves, renames and role changes show up here.</div>}
            {events.map((e) => (
              <div className="activity-item" key={e.id}>
                <span className="activity-line-dot" />
                <div><p>{e.t}</p><small>{hhmm(e.at)}</small></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
