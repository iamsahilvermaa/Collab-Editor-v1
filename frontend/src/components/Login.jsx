import { useState } from 'react';
import { api } from '../api.js';
import { Bolt, File, History, Shield, Users } from './Icons.jsx';

const POINTS = [
  { Icon: Bolt, title: 'Live editing', text: 'Everyone types at once and sees every change as it happens.' },
  { Icon: Users, title: 'No overwritten work', text: 'Edits made at the same moment are merged, not lost.' },
  { Icon: History, title: 'Version history', text: 'Go back to an earlier version in one click.' },
  { Icon: Shield, title: 'Access you control', text: 'Invite people as editors or viewers, and remove them any time.' },
];

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login'); // login | signup
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (signup) await api.signup(email.trim(), password, name.trim());
      const res = await api.login(email.trim(), password);
      if (!res?.token) throw new Error('The server did not return a token.');
      onLogin(res.token);
    } catch (err) {
      if (err.status === 401) setError('Email or password is incorrect.');
      else if (err.status === 409) setError('That email already has an account. Sign in instead.');
      else setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <main className="auth">
      <section className="auth-hero">
        <div className="brand"><span className="logo"><File /></span>Collab Editor</div>
        <h1>Write together, without stepping on each other.</h1>
        <ul>
          {POINTS.map(({ Icon, title, text }) => (
            <li key={title}><Icon /><div><strong>{title}</strong><span>{text}</span></div></li>
          ))}
        </ul>
      </section>
      <section className="auth-card">
        <h2>{signup ? 'Create your account' : 'Welcome back'}</h2>
        <form onSubmit={submit} className="stack">
          {signup && (
            <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" autoComplete="name" /></label>
          )}
          <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} /></label>
          {error && <p className="error">{error}</p>}
          <button className="btn-primary wide" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}</button>
        </form>
        <p className="muted switch">
          {signup ? 'Already have an account?' : 'New here?'}{' '}
          <button type="button" className="link" onClick={() => { setMode(signup ? 'login' : 'signup'); setError(''); }}>
            {signup ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </section>
    </main>
  );
}
