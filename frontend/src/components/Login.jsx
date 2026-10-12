import { useState } from 'react';
import { api } from '../api.js';
import ThemeToggle from './ThemeToggle.jsx';
import PasswordRules, { isStrongPassword } from './PasswordRules.jsx';
import { Bolt, File, History, Shield, Users } from './Icons.jsx';

const POINTS = [
  { Icon: Bolt, title: 'Live editing', text: 'Everyone types at once and sees every change as it happens.' },
  { Icon: Users, title: 'No overwritten work', text: 'Edits made at the same moment are merged, not lost.' },
  { Icon: History, title: 'Version history', text: 'Go back to an earlier version in one click.' },
  { Icon: Shield, title: 'Access you control', text: 'Invite people as editors or viewers, and remove them any time.' },
];

export default function Login({ onLogin }) {
  // login | signup | code (two-step code) | verify (check your email)
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';

  const finish = (res) => {
    if (!res?.token) throw new Error('The server did not return a token.');
    onLogin(res.token);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    try {
      if (signup) {
        if (!isStrongPassword(password)) { setError('Password needs 8+ characters with a letter, a number and a symbol.'); return; }
        const res = await api.signup(email.trim(), password, name.trim());
        if (res?.token) { finish(res); return; }
        if (res?.user && res.user.emailVerified === false) { setMode('verify'); return; }
        finish(await api.login(email.trim(), password));
      } else {
        finish(await api.login(email.trim(), password, mode === 'code' ? code.trim() : undefined));
      }
    } catch (err) {
      if (err.code === 'TOTP_REQUIRED') { setMode('code'); setCode(''); setInfo('Open your authenticator app and enter the 6-digit code.'); }
      else if (err.code === 'TOTP_INVALID') setError('That code is wrong or expired. Try the next one.');
      else if (err.code === 'EMAIL_NOT_VERIFIED') setMode('verify');
      else if (err.code === 'MAIL_SEND_FAILED') { setMode('verify'); setError(err.message); }
      else if (['DISPOSABLE_EMAIL','TOO_MANY_ATTEMPTS','EMAIL_INVALID','EMAIL_DOMAIN_NOT_ALLOWED','EMAIL_NOT_REAL'].includes(err.code)) setError(err.message);
      else if (err.status === 401) setError('Email or password is incorrect.');
      else if (err.status === 409) setError('That email already has an account. Sign in instead.');
      else setError(err.message);
    } finally { setBusy(false); }
  };

  const resend = async () => {
    setBusy(true); setError(''); setInfo('');
    try {
      await api.resendVerification(email.trim());
      setInfo('If that account needs verifying, a new link is on its way. You can ask again after a minute.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const back = () => { setMode('login'); setError(''); setInfo(''); setCode(''); };

  return (
    <main className="auth">
      <div className="auth-theme"><ThemeToggle /></div>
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
        {mode === 'verify' ? (
          <div className="stack">
            <h2>Check your email</h2>
            <p className="muted">We sent a verification link to <strong>{email.trim() || 'your email'}</strong>. Open it to activate your account, then sign in.</p>
            {info && <p className="okmsg">{info}</p>}
            {error && <p className="error">{error}</p>}
            <button type="button" className="btn-primary wide" onClick={resend} disabled={busy || !email.trim()}>{busy ? 'One moment…' : 'Send the link again'}</button>
            <button type="button" className="link" onClick={back}>Back to sign in</button>
          </div>
        ) : (
          <>
            <h2>{signup ? 'Create your account' : mode === 'code' ? 'Two-step verification' : 'Welcome back'}</h2>
            <form onSubmit={submit} className="stack">
              {signup && (
                <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" autoComplete="name" /></label>
              )}
              <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={mode !== 'code'} autoComplete="email" readOnly={mode === 'code'} /></label>
              <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={signup ? 8 : undefined} maxLength={signup ? 72 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} readOnly={mode === 'code'} /></label>
              {signup && <PasswordRules value={password} />}
              {mode === 'code' && (
                <label>Authenticator code
                  <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456 or a backup code" inputMode="text" autoComplete="one-time-code" autoFocus required />
                </label>
              )}
              {info && <p className="muted">{info}</p>}
              {error && <p className="error">{error}</p>}
              <button className="btn-primary wide" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : mode === 'code' ? 'Verify and sign in' : 'Sign in'}</button>
            </form>
            {mode === 'code' ? (
              <p className="muted switch"><button type="button" className="link" onClick={back}>Use a different account</button></p>
            ) : (
              <p className="muted switch">
                {signup ? 'Already have an account?' : 'New here?'}{' '}
                <button type="button" className="link" onClick={() => { setMode(signup ? 'login' : 'signup'); setError(''); setInfo(''); }}>
                  {signup ? 'Sign in' : 'Create an account'}
                </button>
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
