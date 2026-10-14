import { useRef, useState } from 'react';
import { ArrowRight, BookOpen, Download, History, Lock, Mail, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { api } from '../api.js';
import PasswordRules, { isStrongPassword } from './PasswordRules.jsx';

const EMAIL_RE = /^\S+@\S+\.\S+$/;

// Sign in / create account. Modes:
//   login  - email, then password
//   signup - email, then name + password
//   code   - second step: the 6-digit authenticator code (or a backup code)
//   verify - "check your email" after sign-up, with a resend button
// A text file dropped on the picture is handed to the app, which imports it as a new document once
// the person is signed in (onLogin(token, file)).
export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [step, setStep] = useState('email'); // email | password (login and signup only)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [dropped, setDropped] = useState(null);
  const fileInputRef = useRef(null);
  const signup = mode === 'signup';

  const acceptFile = (file) => { if (file) { setDropped(file); setError(''); } };

  const finish = (res) => {
    if (!res?.token) throw new Error('The server did not return a token.');
    onLogin(res.token, dropped);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setInfo('');
    if (mode !== 'code' && step === 'email') {
      if (!EMAIL_RE.test(email.trim())) { setError('Enter a valid email address to continue.'); return; }
      setStep('password');
      return;
    }
    setBusy(true);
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
      else if (['DISPOSABLE_EMAIL', 'TOO_MANY_ATTEMPTS', 'EMAIL_INVALID', 'EMAIL_DOMAIN_NOT_ALLOWED', 'EMAIL_NOT_REAL'].includes(err.code)) setError(err.message);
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

  const reset = (nextMode = 'login') => { setMode(nextMode); setStep('email'); setPassword(''); setCode(''); setError(''); setInfo(''); };

  const heading = mode === 'verify' ? 'Check your email'
    : mode === 'code' ? 'Two-step verification'
      : signup ? 'Create your account'
        : step === 'email' ? 'Welcome back' : 'Almost there';
  const subtitle = mode === 'verify' ? `We sent a verification link to ${email.trim() || 'your email'}. Open it to activate your account, then sign in.`
    : mode === 'code' ? `Signing in as ${email.trim()}.`
      : step === 'email' ? (signup ? 'Start writing with your team in a calm, shared workspace.' : 'Sign in to continue to your collaborative workspace.')
        : `Continue as ${email.trim()}.`;
  const submitLabel = mode === 'code' ? 'Verify and sign in'
    : step === 'email' ? 'Continue with email'
      : signup ? 'Create account' : 'Sign in';

  return (
    <div className="login-screen">
      <header className="login-topbar">
        <div className="login-brand"><span className="login-brand-mark"><BookOpen size={19} /></span><span>collab<span className="login-brand-dot">.</span></span></div>
        <div className="login-top-note"><span className="login-live-dot" /> REAL-TIME WORKSPACE</div>
      </header>
      <main className="login-main login-main-split">
        <section className="login-visual">
          <div className="login-visual-copy">
            <span className="login-kicker">WRITE TOGETHER · BUILD TOGETHER</span>
            <h2>Ideas move<br /><span>better together.</span></h2>
            <p>One calm workspace for your team's documents, notes, and next big idea.</p>
            <div className="login-feature-pills">
              <span><Users size={14} /> Live collaboration</span>
              <span><History size={14} /> Version history</span>
              <span><ShieldCheck size={14} /> Share with control</span>
            </div>
          </div>
          <div
            className={`animated-workspace ${dragActive ? 'drag-active' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => { e.preventDefault(); setDragActive(false); acceptFile(e.dataTransfer.files?.[0]); }}
          >
            <div className="float-doc float-doc-back"><span /><span /><span /><span /></div>
            <div className="float-doc float-doc-front">
              <div className="float-doc-head"><span /><span /><span /></div>
              <div className="float-doc-title">Team project</div>
              <span /><span /><span />
              <div className="float-collaborator avatar-a">SV</div>
              <div className="float-collaborator avatar-b">MC</div>
            </div>
            <div className="float-cursor cursor-a">↖ <b>Sahil</b></div>
            <div className="float-cursor cursor-b">↖ <b>Maya</b></div>
            <button type="button" className="demo-dropzone" onClick={() => fileInputRef.current?.click()}>
              <span className="drop-icon"><Download size={19} /></span>
              <b>{dropped ? dropped.name : 'Drop a document here'}</b>
              <small>{dropped ? 'Sign in and it opens as a new document' : 'or click to choose a text file (.txt, .md)'}</small>
              <span className="dropzone-underline" />
            </button>
            <input ref={fileInputRef} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="hidden-file-input" onChange={(e) => acceptFile(e.target.files?.[0])} />
            <div className="live-chip"><span /> 3 people editing <div className="mini-avatars"><i>SV</i><i>MC</i><i>JL</i></div></div>
          </div>
        </section>

        <section className="login-card">
          <div className="login-emblem"><Sparkles size={21} /></div>
          <div className="login-kicker">YOUR WORKSPACE, REIMAGINED</div>
          <h1>{heading}</h1>
          <p className="login-subtitle">{subtitle}</p>

          {mode === 'verify' ? (
            <div className="login-form">
              {info && <div className="login-ok">{info}</div>}
              {error && <div className="login-error">{error}</div>}
              <button type="button" className="login-continue" onClick={resend} disabled={busy || !email.trim()}>{busy ? 'One moment…' : 'Send the link again'}</button>
              <button type="button" className="login-link" onClick={() => reset('login')}>Back to sign in</button>
            </div>
          ) : (
            <form onSubmit={submit} className="login-form">
              <label htmlFor="login-email">Email address</label>
              <div className="login-input-wrap">
                <Mail size={17} />
                <input
                  id="login-email" type="email" autoComplete="email" value={email} placeholder="you@example.com" required
                  autoFocus={mode === 'login' && step === 'email'}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  disabled={step === 'password' || mode === 'code'}
                />
                {step === 'password' && mode !== 'code' && (
                  <button type="button" className="login-edit-email" onClick={() => { setStep('email'); setPassword(''); setError(''); }}>Edit</button>
                )}
              </div>

              {step === 'password' && signup && (
                <>
                  <label htmlFor="login-name" className="password-label">Name <span className="login-optional">(optional)</span></label>
                  <div className="login-input-wrap">
                    <input id="login-name" value={name} autoComplete="name" placeholder="How should teammates see you?" maxLength={50} onChange={(e) => setName(e.target.value)} />
                  </div>
                </>
              )}

              {step === 'password' && (
                <>
                  <label htmlFor="login-password" className="password-label">Password</label>
                  <div className="login-input-wrap">
                    <Lock size={17} />
                    <input
                      id="login-password" type={showPassword ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'}
                      value={password} placeholder={signup ? 'Create a strong password' : 'Your password'} required autoFocus={mode !== 'code'}
                      minLength={signup ? 8 : undefined} maxLength={signup ? 72 : undefined}
                      onChange={(e) => { setPassword(e.target.value); setError(''); }}
                      disabled={mode === 'code'}
                    />
                    {mode !== 'code' && (
                      <button type="button" className="login-edit-email" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button>
                    )}
                  </div>
                  {signup && <PasswordRules value={password} />}
                </>
              )}

              {mode === 'code' && (
                <>
                  <label htmlFor="login-code" className="password-label">Authenticator code</label>
                  <div className="login-input-wrap">
                    <ShieldCheck size={17} />
                    <input id="login-code" value={code} onChange={(e) => { setCode(e.target.value); setError(''); }} placeholder="123456 or a backup code" autoComplete="one-time-code" autoFocus required />
                  </div>
                </>
              )}

              {info && <div className="login-ok">{info}</div>}
              {error && <div className="login-error" role="alert">{error}</div>}
              <button className="login-continue" type="submit" disabled={busy}>{busy ? 'One moment…' : submitLabel} <ArrowRight size={16} /></button>
              {mode === 'code'
                ? <button type="button" className="login-link" onClick={() => reset('login')}>Use a different account</button>
                : (
                  <button type="button" className="login-link" onClick={() => reset(signup ? 'login' : 'signup')}>
                    {signup ? 'Already have an account? Sign in' : 'New here? Create an account'}
                  </button>
                )}
            </form>
          )}
          <div className="login-terms">By continuing, you agree to our <a href="#terms" onClick={(e) => e.preventDefault()}>Terms</a> and <a href="#privacy" onClick={(e) => e.preventDefault()}>Privacy Policy</a>.</div>
        </section>
        <div className="login-footnote"><span className="login-status-dot" /> Thoughtful collaboration starts here.</div>
      </main>
      <footer className="login-footer"><span>© 2026 Collab Editor</span><span>Made for teams who think together</span></footer>
    </div>
  );
}
