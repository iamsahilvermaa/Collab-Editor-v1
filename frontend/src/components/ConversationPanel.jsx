import {useCallback,useEffect,useRef,useState} from 'react';
import {MessageCircle,Mic,MicOff,PhoneOff,Send,Volume2} from 'lucide-react';
import {api,getToken} from '../api.js';
import Avatar from './Avatar.jsx';

const merge=(old,incoming)=>Array.from(new Map([...old,...incoming].map(m=>[m.id,m])).values()).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
const time=t=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const wsUrl=id=>`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws/conversation/${id}?token=${encodeURIComponent(getToken()||'')}`;
export default function ConversationPanel({docId,meId,visible,onUnread,profiles={}}){
 const [messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[error,setError]=useState(''),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[more,setMore]=useState(false),[typing,setTyping]=useState({});
 const [voice,setVoice]=useState('idle'),[roster,setRoster]=useState([]),[muted,setMuted]=useState(false),[remote,setRemote]=useState({}),[speaking,setSpeaking]=useState({}),[selfId,setSelfId]=useState(null);
 const socket=useRef(null),state=useRef({active:false,stream:null,pcs:new Map(),ice:[],id:null,context:null,joining:false,alive:true,generation:0}),visibleRef=useRef(visible),meRef=useRef(meId),end=useRef(null),lastTyping=useRef(0),typingTimers=useRef(new Map()),scroll=useRef(null),onUnreadRef=useRef(onUnread);
 visibleRef.current=visible;meRef.current=meId;onUnreadRef.current=onUnread;
 const send=useCallback(obj=>{if(socket.current?.readyState!==WebSocket.OPEN)return false;socket.current.send(JSON.stringify(obj));return true;},[]);
 const closePeer=useCallback(id=>{const s=state.current;const peer=s.pcs.get(id);if(peer){peer.pc.ontrack=null;peer.pc.onicecandidate=null;peer.pc.close();s.pcs.delete(id);}setRemote(old=>{const n={...old};delete n[id];return n;});},[]);
 const cleanup=useCallback((notify=true)=>{const s=state.current;s.generation++;s.active=false;s.joining=false;if(notify)send({type:'voice-leave'});for(const id of s.pcs.keys())closePeer(id);s.stream?.getTracks().forEach(t=>t.stop());s.stream=null;s.context?.close().catch(()=>{});s.context=null;clearTimeout(s.joinTimer);setVoice('idle');setMuted(false);setSpeaking({});},[closePeer,send]);
 const makePeer=useCallback(id=>{
   const s=state.current;if(!s.active||!s.stream||id===s.id)return null;
   if(s.pcs.has(id))return s.pcs.get(id);
   const pc=new RTCPeerConnection({iceServers:s.ice}),peer={pc,candidates:[],chain:Promise.resolve()};s.pcs.set(id,peer);
   s.stream.getAudioTracks().forEach(t=>pc.addTrack(t,s.stream));
   pc.onicecandidate=e=>{if(e.candidate)send({type:'signal',to:id,candidate:e.candidate.toJSON()});};
   pc.ontrack=e=>{const stream=e.streams[0]||new MediaStream([e.track]);setRemote(old=>({...old,[id]:stream}));};
   pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'){setError('Audio could not connect to a participant. Rejoin voice or configure a TURN relay.');}};
   return peer;
 },[send]);
 const signal=useCallback(async msg=>{const peer=makePeer(msg.from);if(!peer)return;
   peer.chain=peer.chain.then(async()=>{if(!state.current.active||peer.pc.signalingState==='closed')return;
     if(msg.description){await peer.pc.setRemoteDescription(msg.description);for(const candidate of peer.candidates.splice(0))await peer.pc.addIceCandidate(candidate);if(msg.description.type==='offer'){await peer.pc.setLocalDescription(await peer.pc.createAnswer());send({type:'signal',to:msg.from,description:peer.pc.localDescription.toJSON()});}}
     else if(msg.candidate){if(peer.pc.remoteDescription)await peer.pc.addIceCandidate(msg.candidate);else peer.candidates.push(msg.candidate);}
   }).catch(()=>setError('Voice signalling failed. Leave and rejoin the call.'));
 },[makePeer,send]);
 useEffect(()=>{
   let alive=true,retry,heartbeat,attempt=0,stopRetry=false;const s=state.current;s.alive=true;
   const history=()=>api.messages(docId).then(rows=>{if(alive){setMessages(old=>merge(old,rows));setMore(rows.length===100);}}).catch(e=>{if(alive)setError(e.message);});
   const connect=()=>{
     if(!alive||stopRetry)return;
     if(!getToken()){setError('Sign in again to open the conversation.');return;}
     let ws;try{ws=new WebSocket(wsUrl(docId));}catch(e){setError(e.message);return;}socket.current=ws;
     ws.onopen=()=>{if(!alive||socket.current!==ws)return;setConnected(true);setError('');attempt=0;history();heartbeat=setInterval(()=>send({type:'ping'}),25000);};
     ws.onmessage=event=>{if(!alive||socket.current!==ws)return;let m;try{m=JSON.parse(event.data);}catch{return;}
       switch(m.type){
        case 'hello':s.id=m.id;setSelfId(m.id);break;
        case 'message':setMessages(old=>merge(old,[m.message]));if(!visibleRef.current&&m.message.authorId!==meRef.current)onUnreadRef.current?.();break;
        case 'typing':if(m.userId===meRef.current)break;setTyping(old=>({...old,[m.userId]:m.name}));clearTimeout(typingTimers.current.get(m.userId));typingTimers.current.set(m.userId,setTimeout(()=>{setTyping(old=>{const n={...old};delete n[m.userId];return n;});typingTimers.current.delete(m.userId);},2500));break;
        case 'voice-joined':if(!s.active){send({type:'voice-leave'});break;}clearTimeout(s.joinTimer);s.joining=false;setVoice('joined');for(const other of m.peers){const peer=makePeer(other.id);if(peer)peer.chain=peer.chain.then(async()=>{if(!s.active||peer.pc.signalingState==='closed')return;await peer.pc.setLocalDescription(await peer.pc.createOffer());send({type:'signal',to:other.id,description:peer.pc.localDescription.toJSON()});}).catch(()=>setError('Could not establish voice connection.'));}break;
        case 'voice-roster':setRoster(m.peers||[]);{const ids=new Set((m.peers||[]).map(p=>p.id));for(const id of s.pcs.keys())if(!ids.has(id))closePeer(id);}break;
        case 'signal':signal(m);break;
        case 'voice-error':cleanup();setError(m.message);break;
        case 'error':setError(m.message);break;
       }
     };
     ws.onclose=e=>{if(!alive||socket.current!==ws)return;clearInterval(heartbeat);socket.current=null;setConnected(false);cleanup(false);setRoster([]);if([4401,4403,4404,1008].includes(e.code)){stopRetry=true;setError('Session or document access expired. Close and reopen after signing in.');return;}setError('Conversation disconnected. Reconnecting…');retry=setTimeout(connect,Math.min(15000,800*2**attempt++));};
     ws.onerror=()=>{};
   };
   history();connect();
   return()=>{alive=false;s.alive=false;clearTimeout(retry);clearInterval(heartbeat);for(const timer of typingTimers.current.values())clearTimeout(timer);typingTimers.current.clear();cleanup(false);const ws=socket.current;socket.current=null;ws?.close();};
 },[docId,send,makePeer,signal,closePeer,cleanup]);
 useEffect(()=>{if(visible)end.current?.scrollIntoView({block:'nearest'});},[messages.length,visible]);
 const submit=async e=>{e.preventDefault();if(!draft.trim()||busy)return;setBusy(true);setError('');try{const message=await api.sendMessage(docId,draft.trim());setMessages(old=>merge(old,[message]));setDraft('');}catch(e){setError(e.message);}finally{setBusy(false);}};
 const older=async()=>{try{const el=scroll.current,beforeHeight=el?.scrollHeight||0;const rows=await api.messages(docId,messages[0]?.createdAt);setMessages(old=>merge(old,rows));setMore(rows.length===100);requestAnimationFrame(()=>{if(el)el.scrollTop=el.scrollHeight-beforeHeight;});}catch(e){setError(e.message);}};
 const join=async()=>{
   if(voice!=='idle'||!connected)return;setError('');const s=state.current;const generation=++s.generation;s.joining=true;setVoice('joining');
   try{if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw new Error('Microphone access needs HTTPS (or localhost) and a WebRTC browser.');
     const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
     if(!s.alive||generation!==s.generation){stream.getTracks().forEach(t=>t.stop());return;}s.stream=stream;
     s.ice=await api.voiceIce(docId);if(!s.alive||generation!==s.generation)return;
     try{s.context=new (window.AudioContext||window.webkitAudioContext)();await s.context.resume();}catch{/* speaker activity is optional */}
     if(generation!==s.generation)return;s.active=true;if(!send({type:'voice-join'}))throw new Error('Conversation is disconnected.');s.joinTimer=setTimeout(()=>{if(s.joining){cleanup();setError('Voice join timed out. Try again.');}},8000);
   }catch(e){if(generation===s.generation){cleanup();setError(e.message||'Microphone permission was denied.');}}
 };
 const toggleMute=()=>{const s=state.current;const next=!muted;s.stream?.getAudioTracks().forEach(t=>{t.enabled=!next;});setMuted(next);};
 useEffect(()=>{const s=state.current;if(voice!=='joined'||!s.context)return;const ctx=s.context,analyzers=[];
   for(const [id,stream] of [[selfId,s.stream],...Object.entries(remote)])if(id&&stream){try{const source=ctx.createMediaStreamSource(stream),an=ctx.createAnalyser();an.fftSize=256;source.connect(an);analyzers.push({id,source,an,buf:new Uint8Array(an.fftSize)});}catch{}}
   const timer=setInterval(()=>{const values={};for(const {id,an,buf} of analyzers){an.getByteTimeDomainData(buf);let sum=0;for(const x of buf)sum+=(x-128)**2;values[id]=Math.sqrt(sum/buf.length)>4;}setSpeaking(old=>JSON.stringify(old)===JSON.stringify(values)?old:values);},250);
   return()=>{clearInterval(timer);analyzers.forEach(({source,an})=>{source.disconnect();an.disconnect();});};
 },[voice,selfId,remote]);
 return <div className="conversation-panel">
   <div className="conversation-header"><MessageCircle size={16}/><strong>Team conversation</strong><span className={`conversation-status ${connected?'online':''}`}>{connected?'Live':'Offline'}</span></div>
   <section className="voice-box"><div className="voice-heading"><Mic size={15}/><b>Voice room</b><span className="muted small">{roster.length}/6</span></div><div className="voice-people">{roster.map(p=><div key={p.id} className={speaking[p.id]?'voice-person speaking':'voice-person'}><Avatar id={p.userId} name={p.name} image={profiles[p.userId]?.avatar} size={25}/><span>{p.name}{p.id===selfId?' (you)':''}</span>{speaking[p.id]&&<Volume2 size={13}/>}</div>)}{!roster.length&&<span className="muted small">Nobody in voice yet.</span>}</div>
     {voice==='idle'?<button type="button" className="secondary-btn" disabled={!connected} onClick={join}><Mic size={14}/> Join voice</button>:<div className="voice-buttons">{voice==='joined'&&<button type="button" className="secondary-btn" onClick={toggleMute}>{muted?<MicOff size={14}/>:<Mic size={14}/>} {muted?'Unmute':'Mute'}</button>}<button type="button" className="secondary-btn danger" onClick={()=>cleanup()}><PhoneOff size={14}/> {voice==='joining'?'Cancel':'Leave'}</button></div>}
     {Object.entries(remote).map(([id,stream])=><RemoteAudio key={id} stream={stream}/>)}
   </section>
   {error&&<p className="error conversation-error" role="alert">{error}</p>}
   <div className="conversation-messages" ref={scroll}>{more&&<button type="button" className="login-link chat-older" onClick={older}>Load older messages</button>}{!messages.length&&<p className="muted small pad">Start a conversation with your collaborators.</p>}{messages.map(m=><div key={m.id} className={`chat-message ${m.authorId===meId?'own':''}`}><Avatar id={m.authorId} name={m.authorName} image={profiles[m.authorId]?.avatar} size={26}/><div className="chat-message-main"><div className="chat-meta"><b>{m.authorId===meId?'You':m.authorName}</b><small>{time(m.createdAt)}</small></div><div className="chat-bubble">{m.body}</div></div></div>)}<div ref={end}/></div>
   <div className="chat-typing" aria-live="polite">{Object.values(typing).length?`${Object.values(typing).join(', ')} typing…`:''}</div>
   <form className="chat-compose" onSubmit={submit}><textarea aria-label="Message" rows={2} maxLength={4000} placeholder="Message your team…" value={draft} onChange={e=>{setDraft(e.target.value);if(e.target.value&&Date.now()-lastTyping.current>1200){lastTyping.current=Date.now();send({type:'typing'});}}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form.requestSubmit();}}}/><button className="primary-btn" title="Send message" type="submit" disabled={busy||!draft.trim()}><Send size={15}/></button></form>
 </div>;
}
function RemoteAudio({stream}){const ref=useRef(null),[blocked,setBlocked]=useState(false);useEffect(()=>{const el=ref.current;el.srcObject=stream;el.play().catch(()=>setBlocked(true));return()=>{el.srcObject=null;};},[stream]);return <><audio ref={ref} autoPlay playsInline/>{blocked&&<button type="button" className="secondary-btn" onClick={()=>ref.current.play().then(()=>setBlocked(false)).catch(()=>{})}>Enable participant audio</button>}</>;}
