import Avatar from './Avatar.jsx';
import VersionsPanel from './VersionsPanel.jsx';
import MembersPanel from './MembersPanel.jsx';
import { Close, History, Outline, Pulse, Users } from './Icons.jsx';

const TABS = [
  { id: 'versions', label: 'History', Icon: History },
  { id: 'outline', label: 'Outline', Icon: Outline },
  { id: 'people', label: 'People', Icon: Users },
  { id: 'activity', label: 'Activity', Icon: Pulse },
];
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');
const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function SidePanel({ tab, setTab, docId, users, meId, events, headings, onJump, canEdit, toast, onClose, isOwner }) {
  return (
    <aside className="side">
      <div className="tabs" role="tablist">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <Icon width={15} height={15} /> {label}
          </button>
        ))}
        <button className="icon-btn side-close" onClick={onClose} aria-label="Close side panel" title="Close"><Close width={16} height={16} /></button>
      </div>
      <div className="side-body">
        {tab === 'versions' && <VersionsPanel docId={docId} canRestore={canEdit} canCreate={canEdit} toast={toast} />}
        {tab === 'outline' && (
          <ul className="outline">
            {headings.length === 0 && <li className="muted">Headings in this document show up here. Use Title or Heading 1–6, then click a row to jump.</li>}
            {headings.map((h, i) => (
              <li key={`${h.pos}-${i}`}>
                <button type="button" className={`outline-item lv${h.level}`} onClick={() => onJump(h.pos)}>
                  {h.title}
                </button>
              </li>
            ))}
          </ul>
        )}
        {tab === 'people' && (
          <>
          <ul className="people">
            {users.map((u) => (
              <li key={u.id}>
                <Avatar id={u.id} name={u.name} size={34} />
                <div className="grow">
                  <div>{u.name}{u.id === meId && <span className="muted"> (you)</span>}</div>
                  <div className="muted small">{cap(u.role) || 'Member'}</div>
                </div>
                <span className="dot ok" title="Online" />
              </li>
            ))}
            {users.length === 0 && <li className="muted">Nobody here yet.</li>}
          </ul>
          {isOwner && <MembersPanel docId={docId} toast={toast} />}
          </>
        )}
        {tab === 'activity' && (
          <ul className="activity">
            {events.length === 0 && <li className="muted">Joins, leaves and role changes show up here.</li>}
            {events.map((e) => (
              <li key={e.id}><span className="muted small">{hhmm(e.at)}</span>{e.t}</li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
