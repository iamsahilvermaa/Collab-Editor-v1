import {useCallback,useEffect,useRef,useState} from 'react';
import {MessageCircle,Send} from 'lucide-react';
import {api,getToken} from '../api.js';
import Avatar from './Avatar.jsx';

const merge=(old,incoming)=>Array.from(new Map([...old,...incoming].map(m=>[m.id,m])).values()).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
const time=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const wsUrl=id=>`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws/conversation/${id}?token=${encodeURIComponent(getToken()||'')}`;
export default function ConversationPanel({docId,meId,visible,onUnread,profiles={}}){
 const [messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[error,setError]=useState(''),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[more,setMore]=useState(false),[typing,setTyping]=useState({});
 const socket=useRef(null),visibleRef=useRef(visible),meRef=useRef(meId),end=useRef(null),lastTyping=useRef(0),typingTimers=useRef(new Map()),scroll=useRef(null),onUnreadRef=useRef(onUnread);
 visibleRef.current=visible;meRef.current=meId;onUnreadRef.current=onUnread;
 const send=useCallback(obj=>{if(socket.current?.readyState!==WebSocket.OPEN)return false;socket.current.send(JSON.stringify(obj));return true;},[]);
 useEffect(()=>{
   let alive=true,retry,heartbeat,attempt=0,stopRetry=false;
   const history=()=>api.messages(docId).then(rows=>{if(alive){setMessages(old=>merge(old,rows));setMore(rows.length===100);}}).catch(e=>{if(alive)setError(e.message);});
   const connect=()=>{
     if(!alive||stopRetry)return;
     if(!getToken()){setError('Sign in again to open the conversation.');return;}
     let ws;try{ws=new WebSocket(wsUrl(docId));}catch(e){setError(e.message);return;}socket.current=ws;
     ws.onopen=()=>{if(!alive||socket.current!==ws)return;setConnected(true);setError('');attempt=0;history();heartbeat=setInterval(()=>send({type:'ping'}),25000);};
     ws.onmessage=event=>{if(!alive||socket.current!==ws)return;let m;try{m=JSON.parse(event.data);}catch{return;}
       switch(m.type){
        case 'message':setMessages(old=>merge(old,[m.message]));if(!visibleRef.current&&m.message.authorId!==meRef.current)onUnreadRef.current?.();break;
        case 'typing':if(m.userId===meRef.current)break;setTyping(old=>({...old,[m.userId]:m.name}));clearTimeout(typingTimers.current.get(m.userId));typingTimers.current.set(m.userId,setTimeout(()=>{setTyping(old=>{const n={...old};delete n[m.userId];return n;});typingTimers.current.delete(m.userId);},2500));break;
        case 'error':setError(m.message);break;
       }
     };
     ws.onclose=e=>{if(!alive||socket.current!==ws)return;clearInterval(heartbeat);socket.current=null;setConnected(false);if([4401,4403,4404,1008].includes(e.code)){stopRetry=true;setError('Session or document access expired. Close and reopen after signing in.');return;}setError('Conversation disconnected. Reconnecting…');retry=setTimeout(connect,Math.min(15000,800*2**attempt++));};
     ws.onerror=()=>{};
   };
   history();connect();
   return()=>{alive=false;clearTimeout(retry);clearInterval(heartbeat);for(const timer of typingTimers.current.values())clearTimeout(timer);typingTimers.current.clear();const ws=socket.current;socket.current=null;ws?.close();};
 },[docId,send]);
 useEffect(()=>{if(visible)end.current?.scrollIntoView({block:'nearest'});},[messages.length,visible]);
 const submit=async e=>{e.preventDefault();if(!draft.trim()||busy)return;setBusy(true);setError('');try{const message=await api.sendMessage(docId,draft.trim());setMessages(old=>merge(old,[message]));setDraft('');}catch(e){setError(e.message);}finally{setBusy(false);}};
 const older=async()=>{try{const el=scroll.current,beforeHeight=el?.scrollHeight||0;const rows=await api.messages(docId,messages[0]?.createdAt);setMessages(old=>merge(old,rows));setMore(rows.length===100);requestAnimationFrame(()=>{if(el)el.scrollTop=el.scrollHeight-beforeHeight;});}catch(e){setError(e.message);}};
 return <div className="conversation-panel">
   <div className="conversation-header"><MessageCircle size={16}/><strong>Team conversation</strong><span className={`conversation-status ${connected?'online':''}`}>{connected?'Live':'Offline'}</span></div>
   {error&&<p className="error conversation-error" role="alert">{error}</p>}
   <div className="conversation-messages" ref={scroll}>{more&&<button type="button" className="login-link chat-older" onClick={older}>Load older messages</button>}{!messages.length&&<p className="muted small pad">Start a conversation with your collaborators.</p>}{messages.map(m=><div key={m.id} className={`chat-message ${m.authorId===meId?'own':''}`}><Avatar id={m.authorId} name={m.authorName} image={profiles[m.authorId]?.avatar} size={26}/><div className="chat-message-main"><div className="chat-meta"><b>{m.authorId===meId?'You':m.authorName}</b><small>{time(m.createdAt)}</small></div><div className="chat-bubble">{m.body}</div></div></div>)}<div ref={end}/></div>
   <div className="chat-typing" aria-live="polite">{Object.values(typing).length?`${Object.values(typing).join(', ')} typing…`:''}</div>
   <form className="chat-compose" onSubmit={submit}><textarea aria-label="Message" rows={2} maxLength={4000} placeholder="Message your team…" value={draft} onChange={e=>{setDraft(e.target.value);if(e.target.value&&Date.now()-lastTyping.current>1200){lastTyping.current=Date.now();send({type:'typing'});}}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form.requestSubmit();}}}/><button className="primary-btn" title="Send message" type="submit" disabled={busy||!draft.trim()}><Send size={15}/></button></form>
 </div>;
}
