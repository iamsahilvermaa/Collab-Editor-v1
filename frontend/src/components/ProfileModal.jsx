import { useEffect, useState } from 'react';
import PasswordRules, { isStrongPassword } from './PasswordRules.jsx';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';

const TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'password', label: 'Password' },
  { id: 'security', label: 'Security' },
  { id: 'recovery', label: 'Recovery' },
];

export default function ProfileModal({ me, onClose, onUpdated, toast }) {
  const [tab, setTab] = useState('profile');
  return (
    <Modal title="Your account" eyebrow="Profile and security" subtitle="Manage your name, password and sign-in protection." onClose={onClose} className="profile-modal">
      <div className="mtabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'profile' && <ProfileTab me={me} onUpdated={onUpdated} toast={toast} />}
      {tab === 'password' && <PasswordTab toast={toast} />}
      {tab === 'security' && <SecurityTab me={me} onUpdated={onUpdated} toast={toast} />}
      {tab === 'recovery' && <RecoveryTab me={me} onUpdated={onUpdated} toast={toast} />}
    </Modal>
  );
}

function ProfileTab({ me, onUpdated, toast }) {
  const [name, setName] = useState(me.displayName || '');
  const [bio,setBio]=useState(me.bio||'');
  const [avatar,setAvatar]=useState(me.avatar||null);
  const [processing,setProcessing]=useState(false);
  const choosePicture=async e=>{const file=e.target.files?.[0];if(!file)return;setError('');setProcessing(true);try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)throw new Error('Choose a JPEG, PNG or WebP under 10 MB.');const bitmap=await createImageBitmap(file);try{const side=Math.min(bitmap.width,bitmap.height),canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);ctx.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);setAvatar(canvas.toDataURL('image/jpeg',.82));}finally{bitmap.close();}}catch(err){setError(err.message||'Unable to read picture');}finally{setProcessing(false);e.target.value='';}};
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const updated = await api.saveProfile(name.trim(),bio,avatar);
      onUpdated(updated);
      toast('Profile saved. Other people see the new name the next time you open a document.', 'ok');
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <form className="stack" onSubmit={save}>
      <div className="profile-photo-row"><Avatar id={me.id} name={name} image={avatar} size={68}/><div><label className="profile-upload-label">{processing?'Preparing picture…':'Upload profile picture'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePicture} disabled={processing||busy}/></label>{avatar&&<button type="button" className="secondary-btn" onClick={()=>setAvatar(null)}>Remove picture</button>}</div></div>
      <label>Bio<textarea rows={3} maxLength={500} placeholder="Tell your teammates about yourself" value={bio} onChange={e=>setBio(e.target.value)}/><small className="muted">{bio.length}/500</small></label>
      <label>Email<div className="readonly-field">{me.email}{me.emailVerified === false ? ' (not verified)' : ''}</div></label>
      <label>Display name<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={50} required /></label>
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" disabled={busy || processing || (name.trim() === me.displayName && bio === (me.bio||'') && avatar === (me.avatar||null))}>{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}

function PasswordTab({ toast }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (!isStrongPassword(next)) { setError('New password needs 8+ characters with a letter, a number and a symbol.'); return; }
    if (next !== again) { setError('The two new passwords do not match.'); return; }
    setBusy(true);
    try {
      await api.changePassword(cur, next);
      setCur(''); setNext(''); setAgain('');
      toast('Password changed', 'ok');
    } catch (err) {
      setError(err.code === 'WRONG_PASSWORD' ? 'Your current password is wrong.' : err.message);
    } finally { setBusy(false); }
  };

  return (
    <form className="stack" onSubmit={save}>
      <label>Current password<input type="password" value={cur} onChange={(e) => setCur(e.target.value)} required autoComplete="current-password" /></label>
      <label>New password<input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" /></label>
      <PasswordRules value={next} />
      <label>New password again<input type="password" value={again} onChange={(e) => setAgain(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" /></label>
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      <p className="muted small">You stay signed in on this device. Other devices keep working until their sign-in expires.</p>
    </form>
  );
}

function SecurityTab({ me, onUpdated, toast }) {
  const [setup, setSetup] = useState(null); // { secret, otpauthUrl }
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(null); // list of backup codes, shown once
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!setup) { setQr(''); return undefined; }
    let alive = true;
    import('qrcode')
      .then((m) => (m.default || m).toDataURL(setup.otpauthUrl, { margin: 1, width: 360 }))
      .then((url) => { if (alive) setQr(url); })
      .catch(() => { /* the secret key below still works */ });
    return () => { alive = false; };
  }, [setup]);

  const start = async () => {
    setBusy(true); setError('');
    try { setSetup(await api.twoFactorSetup()); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const confirm = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await api.twoFactorEnable(code.trim());
      setBackup(res.backupCodes || []);
      setSetup(null); setCode('');
      onUpdated({ ...me, totpEnabled: true });
      toast('Two-step verification is on', 'ok');
    } catch (err) {
      setError(err.code === 'TOO_MANY_ATTEMPTS' ? err.message : 'That code is wrong. Check the 6 digits in your app and try again.');
    } finally { setBusy(false); }
  };

  const disable = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.twoFactorDisable(password, code.trim());
      setPassword(''); setCode('');
      onUpdated({ ...me, totpEnabled: false });
      toast('Two-step verification is off', 'ok');
    } catch (err) {
      setError(err.code === 'WRONG_PASSWORD' ? 'Your password is wrong.' : err.code === 'TOTP_INVALID' ? 'That code is wrong or expired.' : err.message);
    } finally { setBusy(false); }
  };

  const copyCodes = () => {
    navigator.clipboard?.writeText(backup.join('\n')).then(() => toast('Backup codes copied', 'ok')).catch(() => {});
  };

  if (backup) {
    return (
      <div className="stack">
        <h3 style={{ margin: 0 }}>Save your backup codes</h3>
        <p className="muted">Each code works once if you lose your phone. This is the only time they are shown, so store them somewhere safe.</p>
        <div className="codes">{backup.map((c) => <span key={c}>{c}</span>)}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="secondary-btn" onClick={copyCodes}>Copy codes</button>
          <button type="button" className="primary-btn" onClick={() => setBackup(null)}>I saved them</button>
        </div>
      </div>
    );
  }

  if (me.totpEnabled) {
    return (
      <form className="stack" onSubmit={disable}>
        <p className="okmsg">Two-step verification is on. Signing in asks for a code from your authenticator app.</p>
        <p className="muted small">To turn it off, enter your password and a current code (or a backup code).</p>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        <label>Code<input value={code} onChange={(e) => setCode(e.target.value)} required placeholder="123456" autoComplete="one-time-code" /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn-danger" disabled={busy}>{busy ? 'Turning off…' : 'Turn off two-step verification'}</button>
      </form>
    );
  }

  if (setup) {
    return (
      <form className="stack" onSubmit={confirm}>
        <p className="muted">1. Scan this with Google Authenticator, Authy or any authenticator app.</p>
        <div className="qr">
          {qr ? <img src={qr} alt="QR code for your authenticator app" /> : <span className="muted small">Making the QR code…</span>}
          <span className="secret">{setup.secret}</span>
        </div>
        <p className="muted small">Can’t scan? Type the key above into your app instead.</p>
        <label>2. Enter the 6-digit code it shows<input value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" placeholder="123456" autoComplete="one-time-code" /></label>
        {error && <p className="error">{error}</p>}
        <button className="primary-btn" disabled={busy}>{busy ? 'Checking…' : 'Turn on'}</button>
      </form>
    );
  }

  return (
    <div className="stack">
      <p className="muted">Add a second step when you sign in: a 6-digit code from an authenticator app on your phone. A stolen password alone is then not enough.</p>
      {me.emailVerified === false && <p className="muted small">Your email is not verified yet.</p>}
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" onClick={start} disabled={busy}>{busy ? 'One moment…' : 'Set up two-step verification'}</button>
    </div>
  );
}

function RecoveryTab({ me, onUpdated, toast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.startRecoveryEmail(email.trim(), password, code.trim()); setPending(true); setPassword(''); setCode(''); toast('Check your recovery mailbox for a confirmation code.', 'ok'); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const confirm = async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { onUpdated(await api.confirmRecoveryEmail(token.trim())); setPending(false); setToken(''); setEmail(''); toast('Recovery email verified.', 'ok'); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <div className="stack">
    <p className="muted">A verified secondary address lets you recover your sign-in email. It does not reset your password or bypass two-step verification.</p>
    <label>Current recovery email<div className="readonly-field">{me.recoveryEmail || 'Not set'}</div></label>
    {!pending ? <form className="stack" onSubmit={send}>
      <label>Secondary email<input type="email" required maxLength={255} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label>Current password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
      {me.totpEnabled && <label>Two-step code<input required autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} /></label>}
      <button className="primary-btn" disabled={busy}>{busy ? 'Sending…' : 'Send confirmation code'}</button>
    </form> : <form className="stack" onSubmit={confirm}>
      <p>Copy the one-time code from {email} and paste it below.</p>
      <label>Confirmation code<input required maxLength={128} value={token} onChange={e => setToken(e.target.value)} /></label>
      <button className="primary-btn" disabled={busy}>{busy ? 'Verifying…' : 'Verify recovery email'}</button>
      <button type="button" className="secondary-btn" onClick={() => { setPending(false); setToken(''); setError(''); }}>Change email / resend code</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}
