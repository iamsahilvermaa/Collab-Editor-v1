import { useState, useEffect, useCallback } from 'react';
import { Mail, Link, UserPlus, Copy, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import MembersPanel from './MembersPanel.jsx';

const inviteUrl = (token) => `${window.location.origin}/app/index.html#invite=${token}`;
const roleNames = {EDITOR:'Can edit',COMMENTER:'Can comment',VIEWER:'Can view'};
export default function ShareModal({ doc, onClose, toast }) {
  const [email,setEmail]=useState('');const [role,setRole]=useState('EDITOR');
  const [days,setDays]=useState('7');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const [links,setLinks]=useState([]);const [refreshKey,setRefreshKey]=useState(0);
  const refresh=useCallback(async()=>{try{setLinks(await api.listInvites(doc.id));}catch(e){setError(e.status===401?'Your session expired. Sign in again to share.':e.message);}},[doc.id]);
  useEffect(()=>{refresh();},[refresh]);
  useEffect(()=>{if(!links.some(l=>l.deliveryStatus==='QUEUED'))return;const timer=setInterval(refresh,3000);return()=>clearInterval(timer);},[links,refresh]);
  const create=async(e,recipient)=>{
    e?.preventDefault();setBusy(true);setError('');
    try{
      const l=await api.createInvite(doc.id,{role,expiresInDays:Number(days),email:recipient||null});
      setLinks(old=>[l,...old]);if(recipient)setEmail('');
      toast(recipient?'Invitation queued. The recipient must accept.':'Invitation link created. Copy it below.','ok');
      setRefreshKey(k=>k+1);
    }catch(e){setError(e.status===401?'Your session expired. Sign in again to share.':e.message);}finally{setBusy(false);}
  };
  const revoke=async(id)=>{try{await api.revokeInvite(doc.id,id);setLinks(old=>old.filter(x=>x.id!==id));toast('Invitation revoked','ok');}catch(e){setError(e.message);}};
  const copy=async(token)=>{try{await navigator.clipboard.writeText(inviteUrl(token));toast('Invitation copied','ok');}catch{window.prompt('Copy the invitation URL:',inviteUrl(token));}};
  return <Modal title="Share document" eyebrow="Collaboration" subtitle={`Invite people to “${doc.title||'Untitled'}”. They join after accepting.`} onClose={onClose} className="share-modal">
    <div className="invite-options"><label>Access<select value={role} onChange={e=>setRole(e.target.value)}>{Object.entries(roleNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Expires<select value={days} onChange={e=>setDays(e.target.value)}><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option></select></label></div>
    <form onSubmit={e=>create(e,email.trim())}>
      <label className="invite-email-label" htmlFor="invite-recipient-email">Recipient email</label>
      <div className="invite-email-controls">
        <div className="share-input-row invite-email-field">
          <Mail size={16} aria-hidden="true"/>
          <input id="invite-recipient-email" name="recipientEmail" type="email" autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="Enter email address" maxLength={255}/>
        </div>
        <button type="submit" className="primary-btn invite-send" disabled={busy||!email.trim()}><UserPlus size={15}/> {busy?'Please wait…':'Send invite'}</button>
      </div>
      <div className="share-role-hint">Email invitations can only be accepted by the matching verified account.</div>
    </form>
    <div className="share-section-title"><span>Invitation links</span><button type="button" className="secondary-btn" onClick={e=>create(e,null)} disabled={busy}><Link size={14}/> Create link</button></div>
    {['localhost','127.0.0.1'].includes(window.location.hostname)&&<p className="muted small">Localhost links only work on this computer. Deploy CoDocs to a public HTTPS address before inviting remote users.</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="share-links-list">{links.length===0&&<p className="muted-note">No invitations yet.</p>}{links.map(l=>{
      const expired=l.expiresAt&&new Date(l.expiresAt)<=new Date();return <div key={l.id} className="invite-record"><div className="invite-record-main"><strong>{l.recipientEmail||'Anyone with the link'}</strong><small>{roleNames[l.role]||l.role} · {expired?'Expired':l.acceptedAt?'Accepted':l.declinedAt?'Declined':l.deliveryStatus==='QUEUED'?'Email queued':l.deliveryStatus==='SENT'?'Email sent':l.deliveryStatus==='FAILED'?'Email failed — copy link':'Ready to share'}{l.expiresAt&&!expired?' · '+new Date(l.expiresAt).toLocaleDateString():''}</small></div><button className="bare-icon" title="Copy invite" type="button" disabled={expired} onClick={()=>copy(l.token)}><Copy size={15}/></button><button className="bare-icon danger" type="button" title="Revoke invite" onClick={()=>revoke(l.id)}><Trash2 size={15}/></button></div>;
    })}</div>
    <p className="muted small">Revoking an invite blocks new joins. Remove existing members below to revoke their access too.</p>
    <MembersPanel docId={doc.id} toast={toast} refreshKey={refreshKey}/>
    <div className="modal-footer"><button type="button" className="secondary-btn" onClick={onClose}>Done</button></div>
  </Modal>;
}
