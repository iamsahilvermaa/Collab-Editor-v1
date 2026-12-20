import { useRef, useState } from 'react';
import { ArrowRight, BookOpen, Download, History, Lock, Mail, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { api } from '../api.js';
import { IMPORT_ACCEPT } from '../docs/importFile.js';
import PasswordRules, { isStrongPassword } from './PasswordRules.jsx';

const EMAIL_RE = /^\S+@\S+\.\S+$/;

// Sign in / create account. Modes:
//   login  - email, then password
//   signup - email, then name + password
//   code   - second step: the 6-digit authenticator code (or a backup code)
//   verify - email OTP after sign-up, with a resend button
// A file dropped on the picture is handed to the app, which imports it as a new document once
// the person is signed in (onLogin(token, file)).
export default function Login({ sharing, onLogin, verificationToken, onVerificationDone }) {
  const [mode, setMode] = useState(verificationToken ? 'legacy' : 'login');
  const [step, setStep] = useState('email'); // email | password (login and signup only)
  const [email, setEmail] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
        if (res?.user && res.user.emailVerified === false) { setMode('verify'); setCode(''); setConfirmPassword(''); return; }
        finish(await api.login(email.trim(), password));
      } else {
        finish(await api.login(email.trim(), password, mode === 'code' ? code.trim() : undefined));
      }
    } catch (err) {
      if (err.code === 'TOTP_REQUIRED') { setMode('code'); setCode(''); setInfo('Open your authenticator app and enter the 6-digit code.'); }
      else if (err.code === 'TOTP_INVALID') setError('That code is wrong or expired. Try the next one.');
      else if (err.code === 'EMAIL_NOT_VERIFIED') { setMode('verify'); setCode(''); setConfirmPassword(''); setInfo('Request an email code to verify your account.'); }
      else if (err.code === 'MAIL_SEND_FAILED') { setMode('verify'); setCode(''); setConfirmPassword(''); setError(err.message); }
      else if (['DISPOSABLE_EMAIL', 'TOO_MANY_ATTEMPTS', 'EMAIL_INVALID', 'EMAIL_DOMAIN_NOT_ALLOWED', 'EMAIL_NOT_REAL'].includes(err.code)) setError(err.message);
      else if (err.status === 401) setError('Email or password is incorrect.');
      else if (err.status === 409) setError('That email already has an account. Sign in instead.');
      else setError(err.message);
    } finally { setBusy(false); }
  };

  const resend = async () => {
    setBusy(true); setError(''); setInfo('');
    try {
      if (mode === 'reset') await api.forgotPassword(email.trim());
      else await api.resendVerification(email.trim());
      setInfo('If eligible, a code will arrive by email. Wait at least 60 seconds before requesting another.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const reset = (nextMode = 'login') => { setMode(nextMode); setStep('email'); setPassword(''); setConfirmPassword(''); setCode(''); setError(''); setInfo(''); };

  const requestReset = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setInfo('');
    try {
      await api.forgotPassword(email.trim());
      setPassword(''); setConfirmPassword(''); setCode(''); setMode('reset');
      setInfo('If this account is eligible, a 6-digit code has been sent.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const activate = async (e) => {
    e.preventDefault(); setError(''); setInfo('');
    if (!/^[0-9]{6}$/.test(code)) { setError('Enter the 6-digit email code.'); return; }
    if (!isStrongPassword(password) || password !== confirmPassword) { setError('Choose a strong password and repeat it exactly.'); return; }
    setBusy(true);
    try {
      if (mode === 'reset') await api.resetPassword(email.trim(), code, password);
      else await api.verifyEmail(email.trim(), code, password);
      const message = mode === 'reset' ? 'Password updated. Sign in with your new password.' : 'Email verified. Sign in with your password.';
      reset('login'); setStep('password'); setInfo(message);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const recover = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setInfo('');
    try {
      await api.forgotEmail(recoveryEmail.trim());
      setInfo('If a verified recovery address matches, we will send a sign-in email reminder. Check your inbox and Spam.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const heading = mode === 'legacy' ? 'Verification link replaced' : mode === 'forgot' ? 'Forgot your email?' : mode === 'verify' ? 'Verify your email'
    : mode === 'reset-request' || mode === 'reset' ? 'Reset your password'
    : mode === 'code' ? 'Two-step verification' : signup ? 'Create your account'
    : step === 'email' ? 'Welcome back' : 'Almost there';
  const subtitle = mode === 'legacy' ? 'Old verification links are no longer accepted. Sign in or sign up again to request a code.'
    : mode === 'forgot' ? 'Enter the secondary email you previously verified in your account settings.'
    : mode === 'verify' || mode === 'reset' ? `Enter the 6-digit code sent to ${email.trim()} and choose your password. You can read the code on any device.`
    : mode === 'reset-request' ? 'Enter your sign-in email to request a password reset code.'
    : mode === 'code' ? `Signing in as ${email.trim()}.`
    : step === 'email' ? (signup ? 'Start writing with your team in a calm, shared workspace.' : 'Sign in to continue to your collaborative workspace.')
    : `Continue as ${email.trim()}.`;
  const submitLabel = mode === 'code' ? 'Verify and sign in'
    : step === 'email' ? 'Continue with email'
      : signup ? 'Create account' : 'Sign in';

  return (
    <div className={sharing?"share-content":"login-screen"}>
      {!sharing && <header className="login-topbar">
        <div className="login-brand"><span className="login-brand-mark"><BookOpen size={19} /></span><span>CoDocs</span></div>
        <div className="login-top-note"><span className="login-live-dot" /> REAL-TIME WORKSPACE</div>
      </header>}
      <div className={sharing?"share-form":"login-main login-main-split"}>
        {!sharing && <section className="login-visual">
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
              <small>{dropped ? 'Sign in and it opens as a new document' : 'or click to choose a PDF, text file, Word document or image'}</small>
              <span className="dropzone-underline" />
            </button>
            <input ref={fileInputRef} type="file" accept={IMPORT_ACCEPT} className="hidden-file-input" onChange={(e) => acceptFile(e.target.files?.[0])} />
            <div className="live-chip"><span /> 3 people editing <div className="mini-avatars"><i>SV</i><i>MC</i><i>JL</i></div></div>
          </div>
        </section>}

        <section className="login-card">
          {sharing ? <>
            <div className="share-label">CoDocs · Share document</div>
            {['login','signup'].includes(mode) && <div className="share-choice">
              <button disabled={busy} aria-pressed={!signup} onClick={()=>reset('login')}>Sign in</button>
              <button disabled={busy} aria-pressed={signup} onClick={()=>reset('signup')}>Sign up</button>
            </div>}
          </> : <><div className="login-emblem"><Sparkles size={21} /></div>
          <div className="login-kicker">YOUR WORKSPACE, REIMAGINED</div></>}
          <h1>{sharing && mode==='login' && step==='email'?'Sign in to share':heading}</h1>
          <p className="login-subtitle">{sharing && step==='email' && ['login','signup'].includes(mode)?'Your draft stays in this browser until you choose to copy it to your account.':subtitle}</p>

          {mode === 'legacy' ? (
            <div className="login-form"><button className="login-continue" type="button" onClick={() => { reset('login'); onVerificationDone?.(); }}>Back to sign in</button></div>
          ) : mode === 'reset-request' ? (
            <form className="login-form" onSubmit={requestReset}>
              <label htmlFor="reset-email">Sign-in email</label>
              <div className="login-input-wrap"><Mail size={17} /><input id="reset-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={255} /></div>
              {error && <div className="login-error" role="alert">{error}</div>}
              <button className="login-continue" disabled={busy}>{busy ? 'Sending…' : 'Send verification code'}</button>
              <button type="button" className="login-link" disabled={busy} onClick={() => reset('login')}>Back to sign in</button>
            </form>
          ) : mode === 'verify' || mode === 'reset' ? (
            <form className="login-form" onSubmit={activate}>
              <label htmlFor="email-otp">Email verification code</label>
              <div className="login-input-wrap"><ShieldCheck size={17} /><input id="email-otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} required placeholder="123456" /></div>
              <label htmlFor="activate-password">{mode === 'reset' ? 'New password' : 'Choose password'}</label>
              <div className="login-input-wrap"><Lock size={17} /><input id="activate-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required maxLength={72} /></div>
              <PasswordRules value={password} />
              <label htmlFor="activate-again">Confirm password</label>
              <div className="login-input-wrap"><Lock size={17} /><input id="activate-again" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required maxLength={72} /></div>
              {info && <div className="login-ok">{info}</div>}
              {error && <div className="login-error" role="alert">{error}</div>}
              <button className="login-continue" disabled={busy}>{busy ? 'Verifying…' : mode === 'reset' ? 'Reset password' : 'Verify email'}</button>
              <button type="button" className="login-link" onClick={resend} disabled={busy || !email.trim()}>Send / resend code</button>
              <button type="button" className="login-link" disabled={busy} onClick={() => reset('login')}>Back to sign in</button>
            </form>
          ) : mode === 'forgot' ? (
            <form className="login-form" onSubmit={recover}>
              <label htmlFor="recovery-email">Verified recovery email</label>
              <div className="login-input-wrap"><Mail size={17} /><input id="recovery-email" type="email" autoComplete="email" required maxLength={255} value={recoveryEmail} onChange={e => setRecoveryEmail(e.target.value)} /></div>
              {info && <div className="login-ok">{info}</div>}
              {error && <div className="login-error" role="alert">{error}</div>}
              <button className="login-continue" disabled={busy}>{busy ? 'Sending…' : 'Send email reminder'}</button>
              <button type="button" className="login-link" onClick={() => reset('login')}>Back to sign in</button>
            </form>
          ) : (
            <form onSubmit={submit} className="login-form">
              <label htmlFor="login-email">{step === 'email' ? 'Email address' : 'Your account'}</label>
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
                  <label htmlFor="login-name" className="password-label">Name</label>
                  <div className="login-input-wrap">
                    <input id="login-name" required minLength={2} value={name} autoComplete="name" placeholder="How should teammates see you?" maxLength={50} onChange={(e) => setName(e.target.value)} />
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
                  {mode === 'login' && <button type="button" className="login-link login-recovery" disabled={busy} onClick={() => reset('reset-request')}>Forgot password?</button>}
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
                : (step === 'email' || signup) && (
                  <div className="login-account-links">
                    {!sharing && <button type="button" className="login-link" disabled={busy} onClick={() => reset(signup ? 'login' : 'signup')}>
                      {signup ? 'Already have an account? Sign in' : 'Create an account'}
                    </button>}
                    {mode === 'login' && step === 'email' && <>{!sharing && <span aria-hidden="true">·</span>}<button type="button" className="login-link" disabled={busy} onClick={() => reset('forgot')}>Forgot Gmail?</button></>}
                  </div>
                )}
            </form>
          )}
          <div className="login-terms">By continuing, you agree to our <a href="#terms" onClick={(e) => e.preventDefault()}>Terms</a> and <a href="#privacy" onClick={(e) => e.preventDefault()}>Privacy Policy</a>.</div>
        </section>

        {!sharing && <div className="login-footnote"><span className="login-status-dot" /> Thoughtful collaboration starts here.</div>}
      </div>
      {!sharing && <footer className="login-footer"><span>© 2026 CoDocs</span><span>Made for teams who think together</span></footer>}
    </div>
  );
}
