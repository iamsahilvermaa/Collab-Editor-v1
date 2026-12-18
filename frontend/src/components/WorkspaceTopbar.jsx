import { Moon, Sun } from 'lucide-react';
import FileImport from './FileImport.jsx';

export default function WorkspaceTopbar({ view, theme, onTheme, onImport, children }) {
  return <header className="topbar">
    <div className="breadcrumbs"><span>Workspace</span><b>{view === 'all' ? 'Home' : view[0].toUpperCase() + view.slice(1)}</b></div>
    <div className="topbar-actions">
      <FileImport onImport={onImport} />
      {children}
      <button type="button" className="bare-icon theme-toggle" onClick={onTheme}
        title={`Switch to ${theme === 'dark' ? 'day' : 'night'} mode`} aria-label="Toggle theme">
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    </div>
  </header>;
}
