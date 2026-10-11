import Avatar from './Avatar.jsx';
import VersionsPanel from './VersionsPanel.jsx';
import { Close, History, Pulse, Users } from './Icons.jsx';

const TABS = [
  { id: 'versions', label: 'History', Icon: History },
  { id: 'people', label: 'People', Icon: Users },
  { id: 'activity', label: 'Activity', Icon: Pulse },
];
const cap = (r) => (r ? r[0] + r.slice(1).toLowerCase() : '');
const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function SidePanel({ tab, setTab, docId, users, meId, events, canEdit, toast, onClose }) {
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
        {tab === 'people' && (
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
