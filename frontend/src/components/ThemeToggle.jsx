import { useState } from 'react';
import { getTheme, setTheme } from '../theme.js';
import { Moon, Sun } from './Icons.jsx';

export default function ThemeToggle({ className = 'icon-btn' }) {
  const [theme, setLocal] = useState(getTheme);
  const next = theme === 'dark' ? 'light' : 'dark';
  const flip = () => { setTheme(next); setLocal(next); };
  return (
    <button type="button" className={className} onClick={flip} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      {theme === 'dark' ? <Sun /> : <Moon />}
    </button>
  );
}
