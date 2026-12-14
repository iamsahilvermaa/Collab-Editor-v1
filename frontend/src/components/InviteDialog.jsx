import {useEffect,useState} from 'react';
import {Users,ArrowRight} from 'lucide-react';
import {api} from '../api.js';
import Modal from './Modal.jsx';
export default function InviteDialog({invite,onClose,onAccepted,onDeclined,onAuthLost}){
 const [preview,setPreview]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let alive=true;setPreview(null);setError('');api.previewInvite(invite).then(p=>{if(alive)setPreview(p);}).catch(e=>{if(!alive)return;if(e.status===401)onAuthLost();else setError(e.message);});return()=>{alive=false;};},[invite,onAuthLost]);
 const accept=async()=>{setBusy(true);try{const res=await api.acceptInvite(invite);onAccepted(res);}catch(e){if(e.status===401)onAuthLost();else setError(e.message);}finally{setBusy(false);}};
 const decline=async()=>{setBusy(true);try{await onDeclined();}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <Modal title="You're invited" eyebrow="Collaboration invitation" onClose={()=>!busy&&onClose()}>
  {preview?<div className="invite-preview"><Users size={30}/><h3>{preview.title}</h3><p>{preview.ownerName} invited you to collaborate as {preview.role.toLowerCase()}.</p><p className="muted">{preview.alreadyMember?'This document is already in your workspace.':'Accept to add this document to your dashboard.'}</p></div>:!error&&<p className="muted">Checking invitation…</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="modal-footer"><button className="secondary-btn" disabled={busy} onClick={preview&&!preview.alreadyMember?decline:onClose}>{preview&&!preview.alreadyMember?'Decline':'Close'}</button>{preview&&<button className="primary-btn" disabled={busy} onClick={accept}>{busy?'Joining…':preview.alreadyMember?'Go to workspace':'Accept invitation'} <ArrowRight size={15}/></button>}</div>
 </Modal>;
}
