import { useEffect, useState } from 'react';
import { BookOpen, CircleHelp, Clock3, FolderOpen, Home, PanelLeftClose, PanelLeftOpen, Plus, Star, Trash2, Users } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { Logout, Pencil } from './Icons.jsx';

// Navigation only: which slice of the document list the workspace page shows.
// The ids are the same ones docs/listing.js understands (all, recent, modified, starred, mine, shared, trash).
const MAIN = [['all', 'Home', Home], ['recent', 'Recent', Clock3], ['starred', 'Starred', Star]];
const MORE = [['modified', 'Modified', Pencil], ['mine', 'Owned by me', FolderOpen], ['shared', 'Shared with me', Users]];

function Item({ icon: Icon, label, active, onClick }) {
  return (
    <button type="button" className={`side-nav-item ${active ? 'active' : ''}`} onClick={onClick} title={label} aria-current={active ? 'page' : undefined}>
      <Icon size={16} /><span>{label}</span>
    </button>
  );
}

// Below this width the design shrinks the sidebar to an icon strip on its own.
const NARROW = '(max-width: 1020px)';
const useNarrow = () => {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
};

export default function Sidebar({ view, inEditor, onView, onNew, onHelp, me, onLogout, onProfile, collapsed: wantCollapsed, onToggle, guest = false }) {
  // On narrow screens always use the icon strip, because it also carries Trash, Help, Profile and
  // Sign out (the full layout hides those there).
  const narrow = useNarrow();
  const collapsed = wantCollapsed || narrow;
  const myName = me ? me.displayName || me.name || me.email || 'You' : 'You';
  const accountLabel = guest ? 'Sign in / Sign up' : 'Sign out';
  const accountAction = guest ? onProfile : onLogout;
  const pick = (v) => onView(v);
  const isActive = (v) => !inEditor && view === v;
  return (
    <aside className={`left-sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Workspace navigation">
      <div className="brand-row">
        <div className="brand-icon"><BookOpen size={20} /></div>
        {!collapsed && <div className="brand-copy"><b>CoDocs</b><small>WORKSPACE</small></div>}
        {!narrow && <button type="button" className="bare-icon side-collapse" title={collapsed ? 'Expand sidebar (Alt+Shift+O)' : 'Collapse sidebar (Alt+Shift+O)'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={onToggle}>
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>}
      </div>

      {!collapsed && (
        <>
          <button type="button" className="create-btn" onClick={onNew} title="New document (Alt+Shift+N)"><Plus size={16} /> New document <span>Alt ⇧ N</span></button>
          <div className="side-label">WORKSPACE</div>
          <nav className="side-nav">
            {MAIN.map(([id, label, Icon]) => <Item key={id} icon={Icon} label={label} active={isActive(id)} onClick={() => pick(id)} />)}
          </nav>
          <div className="side-label">DOCUMENTS</div>
          <nav className="side-nav">
            {MORE.map(([id, label, Icon]) => <Item key={id} icon={Icon} label={label} active={isActive(id)} onClick={() => pick(id)} />)}
          </nav>
          <div className="sidebar-bottom">
            <Item icon={Trash2} label="Trash" active={isActive('trash')} onClick={() => pick('trash')} />
            <Item icon={CircleHelp} label="Help & shortcuts" onClick={onHelp} />
            <Item icon={Logout} label={accountLabel} onClick={() => accountAction()} />
            {!guest && <button type="button" className="profile-row" onClick={onProfile} title="Profile and security" aria-label="Open profile and security">
              <Avatar id={me?.id ?? myName} name={myName} image={me?.avatar} size={25} />
              <span><b>{myName}</b><small>{me?.email || 'Your account'}</small></span>
            </button>}
          </div>
        </>
      )}

      {collapsed && (
        <div className="collapsed-nav">
          {[...MAIN, ['new', 'New document', Plus], ...MORE, ['trash', 'Trash', Trash2], ['help', 'Help & shortcuts', CircleHelp]].map(([id, label, Icon]) => (
            <button
              key={id} type="button" title={label} aria-label={label}
              aria-current={isActive(id) ? 'page' : undefined}
              className={id === 'new' ? 'quick-new' : isActive(id) ? 'active' : ''}
              onClick={() => (id === 'new' ? onNew() : id === 'help' ? onHelp() : pick(id))}
            >
              <Icon size={18} />
            </button>
          ))}
          {!guest && <button type="button" title="Profile and security" aria-label="Profile and security" onClick={onProfile}><Avatar id={me?.id ?? myName} name={myName} image={me?.avatar} size={24} /></button>}
          <button type="button" title={accountLabel} aria-label={accountLabel} onClick={() => accountAction()}><Logout size={18} /></button>
        </div>
      )}
    </aside>
  );
}
