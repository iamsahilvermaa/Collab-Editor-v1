import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Video,VideoOff,Mic,MicOff,MonitorUp,MonitorOff,Hand,Maximize2,Minimize2,PanelRight,PictureInPicture2,PhoneOff,MessageCircle,Users,Smile,Send,Pin,PinOff,X,GripHorizontal,Volume2,VolumeX,UserMinus,SquareDashed} from 'lucide-react';
import {api,getToken} from '../api.js';
import Avatar from '../components/Avatar.jsx';
import {Room} from './room.js';
import './meet.css';

const reactions=['👍','👏','❤️','🎉','😂'];
const initial={phase:'idle',members:[],local:{},remote:{},busy:[],messages:[],reactions:{}};
const icon=(Icon,label,click,extra={})=><button type="button" title={label} aria-label={label} onClick={click} {...extra}><Icon size={17}/></button>;
const clock=n=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
function Timer({since}){
  const [now,set]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>set(Date.now()),1000);return()=>clearInterval(timer);},[]);
  return <time>{clock(Math.max(0,Math.floor((now-since)/1000)))}</time>;
}
function Flash({event}){
  const [item,set]=useState(null);
  useEffect(()=>{
    set(event);
    const timer=setTimeout(()=>set(null),2800);
    return()=>clearTimeout(timer);
  },[event]);
  return item?<span className="meet-flash" role="status">{item.text}</span>:null;
}
function Feed({track,self,screen,fail}){
  const ref=useRef(null);
  useEffect(()=>{
    const el=ref.current;el.srcObject=new MediaStream([track]);
    el.play().catch(()=>{if(el.srcObject)fail('Video playback was blocked. Check browser permissions.');});
    return()=>{if(document.pictureInPictureElement===el)document.exitPictureInPicture().catch(()=>{});el.srcObject=null;};
  },[track]);
  return <>
    <video autoPlay playsInline muted ref={ref} className={self&&!screen?'mirror':''}/>
    {document.pictureInPictureEnabled&&icon(PictureInPicture2,'Picture in picture',async()=>{
      try{
        if(document.pictureInPictureElement===ref.current)await document.exitPictureInPicture();
        else await ref.current.requestPictureInPicture();
      }catch{fail('Picture in picture is unavailable for this video.');}
    },{className:'tile-pip'})}
  </>;
}
function Tile({person,tracks,self,screen=false,ctx,avatar,reaction,pin,pinned,fail}){
  const audio=useRef(null);
  const [blocked,setBlocked]=useState(false),[talk,setTalk]=useState(false),[quiet,setQuiet]=useState(false);
  const sound=!screen&&person.mic&&tracks.mic;
  const video=screen?tracks.screen:person.camera&&tracks.camera;
  useEffect(()=>{
    setTalk(false);setBlocked(false);
    if(!sound)return;
    const stream=new MediaStream([sound]),el=audio.current;
    if(!self){
      el.srcObject=stream;
      el.play().catch(()=>{if(el.srcObject===stream)setBlocked(true);});
    }
    let timer,source,analyser;
    if(ctx&&ctx.state!=='closed'){
      source=ctx.createMediaStreamSource(stream);
      analyser=ctx.createAnalyser();analyser.fftSize=512;source.connect(analyser);
      const samples=new Uint8Array(analyser.fftSize);
      let last=0;
      timer=setInterval(()=>{
        analyser.getByteTimeDomainData(samples);
        if(samples.some(v=>Math.abs(v-128)>12))last=Date.now();
        setTalk(Date.now()-last<400);
      },140);
    }
    return()=>{clearInterval(timer);source?.disconnect();analyser?.disconnect();if(el)el.srcObject=null;};
  },[sound,ctx,self]);
  const label=person.name+(self?' (you)':'');
  return <section className={'meet-tile'+(screen?' presenting':'')+(talk?' speaking':'')+(pinned?' pinned':'')} aria-label={screen?label+' sharing':label}>
    <audio ref={audio} autoPlay playsInline muted={quiet}/>
    {video?<Feed track={video} self={self} screen={screen} fail={fail}/>:<Avatar id={person.userId} name={person.name} image={avatar} size={52}/>}
    {!screen&&<Flash event={reaction}/>}
    {person.hand&&!screen&&<span className="raised">✋</span>}
    <div className="meet-name">
      {screen?<MonitorUp size={14}/>:person.mic?<Mic size={13}/>:<MicOff size={13}/>}
      <span>{screen?label+' · Screen':label}</span>
      {!self&&tracks.status!=='connected'&&<small>{tracks.status==='failed'?'Failed':'Connecting…'}</small>}
    </div>
    {pin&&icon(pinned?PinOff:Pin,pinned?'Unpin':'Pin '+label,pin,{className:'tile-pin'})}
    {!self&&!screen&&person.mic&&icon(quiet?VolumeX:Volume2,quiet?'Listen to '+label:'Silence '+label+' for me',()=>setQuiet(!quiet),{className:'tile-volume'})}
    {blocked&&<button className="enable-sound" onClick={()=>audio.current.play().then(()=>setBlocked(false)).catch(()=>fail('Enable audio in browser settings.'))}>Enable audio</button>}
  </section>;
}
function Drawer({kind,close,room,v,people,owner,draft,setDraft}){
  const end=useRef(null),[confirm,setConfirm]=useState('');
  useEffect(()=>{if(end.current)end.current.scrollTop=end.current.scrollHeight;},[v.messages,kind]);
  return <aside className="meet-drawer">
    <header><b>{kind==='chat'?'Meeting chat':'People · '+people.length+'/4'}</b>{icon(X,'Close panel',close)}</header>
    {kind==='chat'?<>
      <p>Only people in this call can see new messages. Chat clears when you leave.</p>
      <div className="meet-log" ref={end} role="log">
        {v.messages.map((m,i)=><div key={i}><b>{m.from===v.id?'You':m.name}</b> {m.text}</div>)}
      </div>
      <form onSubmit={e=>{e.preventDefault();if(draft.trim()&&room.send({type:'meet-chat',text:draft.trim()}))setDraft('');}}>
        <input aria-label="Meeting message" placeholder="Message the call" value={draft} maxLength={1000} onChange={e=>setDraft(e.target.value)}/>
        <button type="submit" disabled={!draft.trim()} aria-label="Send meeting message"><Send size={17}/></button>
      </form>
    </>:<div className="meet-log">{people.map(p=><div key={p.id} className="person-row">
      <Avatar name={p.name} id={p.userId} size={28}/><span>{p.name}{p.id===v.id?' (you)':''} {p.hand?'✋':''}</span>
      {p.mic?<Mic size={15}/>:<MicOff size={15}/>}
      {owner&&p.id!==v.id&&(confirm===p.id?
        <><button className="kick" onClick={()=>{room.send({type:'meet-remove',to:p.id});setConfirm('');}}>Remove</button>{icon(X,'Cancel',()=>setConfirm(''))}</>:
        icon(UserMinus,'Remove '+p.name,()=>setConfirm(p.id)))}
    </div>)}</div>}
  </aside>;
}

export default function Meet({docId,local,myName,meId,owner,profiles,onSignIn,transport}){
  const launcher=useRef(null),box=useRef(null),engine=useRef(null),audioCtx=useRef(null),drag=useRef(null);
  const [v,setView]=useState(initial),[mode,setMode]=useState('closed'),[drawer,setDrawer]=useState(''),[emoji,setEmoji]=useState(false);
  const [pin,setPin]=useState(''),[draft,setDraft]=useState(''),[read,setRead]=useState(null),[demo,setDemo]=useState(false);
  const [position,setPosition]=useState(null);
  const open=mode!=='closed',live=v.phase==='live',lobby=mode==='lobby';
  const fail=error=>engine.current?.emit({error});
  function releaseAudio(){audioCtx.current?.close().catch(()=>{});audioCtx.current=null;}
  useEffect(()=>{
    const url=()=>new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws/conversation/'+docId+'?token='+encodeURIComponent(getToken()||''));
    const room=new Room({connect:local?null:url,ice:()=>api.voiceIce(docId),update:setView,...transport});
    engine.current=room;
    const leave=()=>room.leave();
    window.addEventListener('pagehide',leave);
    room.start();
    return()=>{window.removeEventListener('pagehide',leave);room.dispose();releaseAudio();};
  },[docId,local,transport]);
  const room=engine.current;
  const exitNative=()=>{if(document.fullscreenElement===box.current&&box.current)document.exitFullscreen().catch(()=>{});};
  function reset(){
    exitNative();releaseAudio();setDrawer('');setDraft('');setEmoji(false);setPin('');setPosition(null);setRead(null);setDemo(false);
  }
  function leave(){room.leave();reset();setMode('closed');}
  function change(next){
    box.current?.style.removeProperty('width');
    box.current?.style.removeProperty('height');
    if(next!=='full')exitNative();
    setMode(next);setPosition(null);setEmoji(false);
    if(next==='full')box.current?.requestFullscreen?.().catch(()=>{});
  }
  useEffect(()=>{
    if(live&&lobby)setMode('float');
    if(!live&&!lobby&&open&&!demo){reset();setMode('lobby');}
    if(v.phase==='idle'&&!demo)releaseAudio();
  },[v.phase,mode,demo]);
  useEffect(()=>{
    if(!open)return;
    function key(e){
      if(e.key!=='Escape')return;
      if(drawer)setDrawer('');else if(emoji)setEmoji(false);else if(lobby)leave();else if(mode==='full')change('float');
    }
    const native=()=>{if(!document.fullscreenElement&&mode==='full')setMode('float');};
    const resize=()=>setPosition(null);
    document.addEventListener('fullscreenchange',native);window.addEventListener('keydown',key);window.addEventListener('resize',resize);
    return()=>{document.removeEventListener('fullscreenchange',native);window.removeEventListener('keydown',key);window.removeEventListener('resize',resize);};
  },[mode,drawer,emoji,open]);
  useEffect(()=>{if(drawer==='chat')setRead(v.lastMessage);},[drawer,v.lastMessage]);
  function join(){
    try{
      const Context=window.AudioContext||window.webkitAudioContext;
      audioCtx.current=new Context();audioCtx.current.resume().catch(()=>{});
    }catch{/* Audio playback does not require a level meter. */}
    if(local){setDemo(true);setMode('float');}else room.join();
  }
  const people=live?v.members.filter(p=>p.id!==v.id):[];
  const me={id:v.id,userId:meId,name:local?'Guest':myName||'You',camera:!!v.local.camera,mic:!!v.local.mic,screen:!!v.local.screen,hand:v.hand};
  const all=[me,...people];
  const tiles=all.flatMap(person=>person.screen?[{person,screen:true},{person}]:[{person}]);
  const keyOf=t=>String(t.person.id)+(t.screen?':screen':'');
  const spotlight=tiles.find(t=>keyOf(t)===pin)||tiles.find(t=>t.screen);
  const togglePanel=name=>{setDrawer(drawer===name?'':name);setEmoji(false);};
  const control=(kind,On,Off,enable,disable)=>icon(v.local[kind]?On:Off,v.local[kind]?disable:enable,()=>room.toggle(kind),{
    disabled:v.busy.includes(kind),className:v.local[kind]?'device-on':'device-off','aria-pressed':!!v.local[kind]
  });
  const target=launcher.current?.closest('.main-area');
  const count=v.members.length;
  const label=live?'In call':count?'Join · '+count:'Meet';
  return <>
    <button ref={launcher} type="button" className={'meet-launch'+(live||count?' active':'')} aria-label="CoDocs Meet" title="CoDocs Meet"
      onClick={()=>open?box.current?.focus():setMode('lobby')}><Video size={16}/>{label}</button>
    {open&&target&&room&&createPortal(<>
      {lobby&&<div className="meet-shade" onClick={leave}/>}
      <section className={'meet-window meet-'+mode} ref={box} role="dialog" aria-label="CoDocs Meet" tabIndex={-1}
        onPointerDownCapture={e=>{
          if(mode!=='float'||position)return;
          const r=e.currentTarget.getBoundingClientRect();
          if(e.clientX>r.right-22&&e.clientY>r.bottom-22)setPosition({x:r.left,y:r.top});
        }}
        style={mode==='float'&&position?{left:position.x,top:position.y,maxWidth:innerWidth-position.x,maxHeight:innerHeight-position.y,right:'auto',bottom:'auto'}:undefined}>
        <header className="meet-head">
          <div className="meet-grip" onPointerDown={e=>{
            if(mode!=='float'||e.button!==0)return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const r=box.current.getBoundingClientRect();drag.current={x:e.clientX-r.left,y:e.clientY-r.top};
          }} onPointerMove={e=>{
            if(!drag.current||!e.currentTarget.hasPointerCapture(e.pointerId))return;
            const r=box.current.getBoundingClientRect();
            setPosition({x:Math.max(0,Math.min(innerWidth-r.width,e.clientX-drag.current.x)),y:Math.max(0,Math.min(innerHeight-r.height,e.clientY-drag.current.y))});
          }} onLostPointerCapture={()=>drag.current=null}>
            {mode==='float'?<GripHorizontal size={17}/>:<Video size={18}/>}<strong>CoDocs Meet</strong>
            {live&&<><i/><Timer since={v.since}/></>}{demo&&<small>Preview</small>}
          </div>
          {!lobby&&<>
            {mode!=='float'&&icon(Minimize2,'Floating window',()=>change('float'))}
            {mode!=='split'&&icon(PanelRight,'Split view',()=>change('split'),{className:'meet-split-button'})}
            {mode!=='full'&&icon(Maximize2,'Full screen',()=>change('full'))}
          </>}
          {lobby&&icon(X,'Close meeting',leave)}
        </header>
        {lobby&&<div className="meet-intro"><h2>{local?'Check your setup':count?'Join your team':'Ready to meet?'}</h2>
          <p>{local?'Try the controls here. Sign in and share this document to meet teammates.':count? v.members.map(p=>p.name).join(', ')+' · '+count+'/4':'Up to four collaborators. You can join with your camera and mic off.'}</p></div>}
        <div className="meet-body">
          <div className={'meet-grid'+(spotlight?' stage':'')} data-count={tiles.length}>
            {tiles.map(t=>{
              const p=t.person,self=p.id===v.id,key=keyOf(t);
              return <Tile key={key} self={self} person={p} tracks={self?v.local:v.remote[p.id]||{}} ctx={audioCtx.current}
                avatar={profiles?.[p.userId]?.avatar} screen={t.screen} reaction={v.reactions[p.id]} fail={fail}
                pinned={spotlight===t} pin={tiles.length>1?()=>setPin(pin===key?'':key):null}/>;
            })}
          </div>
          {drawer&&live&&<Drawer kind={drawer} close={()=>setDrawer('')} room={room} v={v} people={all} owner={owner} draft={draft} setDraft={setDraft}/>}
        </div>
        {v.error&&<div className="meet-warning" role="alert">{v.error}{icon(X,'Dismiss',()=>fail(''))}</div>}
        <Flash event={v.notice}/>
        {emoji&&live&&<div className="meet-reactions">{reactions.map(text=><button key={text} onClick={()=>{room.send({type:'meet-react',text});setEmoji(false);}}>{text}</button>)}</div>}
        <footer className="meet-controls">
          {control('mic',Mic,MicOff,'Turn on microphone','Mute microphone')}
          {control('camera',Video,VideoOff,'Turn on camera','Turn off camera')}
          {!lobby&&<>
            {control('screen',MonitorOff,MonitorUp,'Share screen','Stop sharing')}
            {live&&<>
              {icon(Hand,v.hand?'Lower hand':'Raise hand',()=>room.setHand(),{'aria-pressed':v.hand})}
              {icon(Smile,'Reactions',()=>setEmoji(!emoji),{'aria-pressed':emoji})}
              {icon(MessageCircle,'Meeting chat',()=>togglePanel('chat'),{className:v.lastMessage&&read!==v.lastMessage?'unread':'','aria-pressed':drawer==='chat'})}
              {icon(Users,'Participants',()=>togglePanel('people'),{'aria-pressed':drawer==='people'})}
            </>}
            {icon(PhoneOff,demo?'End preview':'Leave call',leave,{className:'meet-leave'})}
          </>}
          {lobby&&<button className="meet-primary" onClick={join} disabled={!local&&(!v.online||v.phase==='joining'||count>=4)}>
            {local?'Solo preview':!v.online?'Connecting…':count>=4?'Call full':v.phase==='joining'?'Joining…':count?'Join call':'Start call'}
          </button>}
        </footer>
        {local&&lobby&&<button className="meet-login" onClick={()=>{leave();onSignIn();}}>Sign in to meet your team</button>}
      </section>
    </>,target)}
  </>;
}
