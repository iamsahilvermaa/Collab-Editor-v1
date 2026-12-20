// Each pair negotiates once. Keeping separate video senders lets a presentation
// and the speaker's camera coexist without renegotiating when a device changes.
const kinds=['mic','camera','screen'];
const stop=track=>{if(track){track.onended=null;track.stop();}};
const constraints={
  mic:{audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}},
  camera:{video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:20,max:24},facingMode:'user'}},
  screen:{video:{frameRate:{ideal:12,max:20}},audio:false}
};
export class Room {
  constructor({connect,ice,update,media=navigator.mediaDevices,rtc=config=>new RTCPeerConnection(config)}){
    Object.assign(this,{connect,ice,update,media,rtc});
    this.peers=new Map();
    this.tracks={};this.pending=new Set();this.generation=0;
    this.view={phase:'idle',members:[],local:{},remote:{},busy:[],messages:[],reactions:{},hand:false,error:'',online:false};
  }
  emit(change){
    this.view={...this.view,...change};
    if(!this.disposed)this.update(this.view);
  }
  start(){
    if(this.disposed||!this.connect)return;
    let ws;
    try{ws=this.connect();}catch{this.emit({error:'Cannot open meeting. Check your connection and sign in again.'});return;}
    this.socket=ws;
    ws.onmessage=e=>{
      if(ws!==this.socket||this.disposed)return;
      let msg;
      try{msg=JSON.parse(e.data);}catch{return;}
      this.lastSeen=Date.now();
      this.receive(msg);
    };
    ws.onopen=()=>{
      if(ws!==this.socket)return;
      this.lastSeen=Date.now();
      this.pulse=setInterval(()=>{
        if(Date.now()-this.lastSeen>75000){this.leave(false);ws.close();return;}
        this.send({type:'ping'});
      },25000);
    };
    ws.onclose=e=>{
      if(this.socket!==ws)return;
      clearInterval(this.pulse);this.socket=null;
      const active=this.view.phase!=='idle';
      this.leave(false);
      const denied=[4401,4403,4404,1008].includes(e.code);
      this.emit({online:false,members:[],id:null,error:denied?'Meeting access ended. Sign in again or check document access.':active?'Call disconnected. Rejoin when connected.':''});
      if(!denied&&!this.disposed)this.retry=setTimeout(()=>this.start(),3000);
    };
  }
  send(data){
    if(this.socket?.readyState!==1)return false;
    this.socket.send(JSON.stringify(data));return true;
  }
  async join(){
    if(!this.view.online||this.view.phase!=='idle'||this.view.members.length>=4)return;
    if(!globalThis.RTCPeerConnection)return this.emit({error:'WebRTC is unavailable in this browser.'});
    const generation=this.generation;
    this.emit({phase:'joining',error:''});
    this.timeout=setTimeout(()=>{this.leave();this.emit({error:'Could not join. Please try again.'});},15000);
    try{
      const ice=await this.ice();
      if(this.generation!==generation)return;
      this.servers=ice;
      if(!this.send({type:'voice-join'}))throw new Error('Disconnected');
    }catch{
      if(this.generation===generation){this.leave();this.emit({error:'Could not join. Check your document access and network.'});}
    }
  }
  receive(m){
    if(m.type==='error'){this.emit({error:m.message});return;}
    if(m.type==='hello'){this.emit({id:m.id,online:true,error:''});return;}
    if(m.type==='voice-error'){this.leave(false);this.emit({error:m.message});return;}
    if(m.type==='voice-joined'){
      if(this.view.phase!=='joining'){this.send({type:'voice-leave'});return;}
      clearTimeout(this.timeout);
      this.emit({phase:'live',since:Date.now()});
      this.publish();
      for(const peer of m.peers)this.open(peer.id,true);
      return;
    }
    if(m.type==='voice-roster'){
      const members=m.peers||[],before=this.view.members;
      for(const id of this.peers.keys())if(!members.some(p=>p.id===id))this.drop(id);
      let notice='';
      if(this.view.phase==='live'){
        const left=before.find(p=>p.id!==this.view.id&&!members.some(a=>a.id===p.id));
        const joined=members.find(p=>p.id!==this.view.id&&!before.some(a=>a.id===p.id));
        if(left)notice=left.name+' left';
        if(joined)notice=joined.name+' joined';
      }
      this.emit(notice?{members,notice:{text:notice}}:{members});
      return;
    }
    if(this.view.phase!=='live')return;
    if(m.type==='meet-chat')this.emit({messages:[...this.view.messages.slice(-149),m],lastMessage:Date.now()});
    if(m.type==='meet-react')this.emit({reactions:{...this.view.reactions,[m.from]:{text:m.text}}});
    if(m.type==='signal'&&this.view.members.some(p=>p.id===m.from)&&m.from!==this.view.id){
      const peer=this.peers.get(m.from)||this.open(m.from,false);
      if(!peer)return;
      this.enqueue(peer,async()=>{
        const pc=peer.pc;
        if(m.description){
          await pc.setRemoteDescription(m.description);
          if(m.description.type==='offer'){
            // Remote offers create their own transceivers. Bind those in SDP order
            // instead of accidentally negotiating a second set on the answerer.
            const incoming=pc.getTransceivers();
            await Promise.all(kinds.map(async(kind,i)=>{
              const tx=incoming[i];
              if(!tx||tx.receiver.track.kind!==(i===0?'audio':'video'))throw new Error('Unsupported meeting client');
              peer.slots[kind]=tx;
              tx.direction='sendrecv';
              await tx.sender.replaceTrack(this.tracks[kind]||null);
            }));
          }
          for(const c of peer.queue.splice(0))await pc.addIceCandidate(c);
          if(m.description.type==='offer')await this.describe(peer,false);
        }else if(m.candidate){
          if(pc.remoteDescription)await pc.addIceCandidate(m.candidate);
          else if(peer.queue.length<128)peer.queue.push(m.candidate);
        }
      });
    }
  }
  enqueue(peer,task){
    peer.chain=peer.chain.then(()=>{if(this.peers.get(peer.id)===peer)return task();}).catch(()=>{
      if(this.peers.get(peer.id)===peer)this.emit({error:'Peer negotiation failed. Leave and rejoin the call.'});
    });
  }
  async describe(peer,offer,restart=false){
    const pc=peer.pc;
    const desc=offer?await pc.createOffer({iceRestart:restart}):await pc.createAnswer();
    await pc.setLocalDescription(desc);
    if(this.peers.get(peer.id)===peer)this.send({type:'signal',to:peer.id,description:pc.localDescription.toJSON()});
  }
  open(id,initiator){
    try{
      const pc=this.rtc({iceServers:this.servers,bundlePolicy:'max-bundle'});
      const peer={pc,id,slots:{},queue:[],chain:Promise.resolve()};
      this.peers.set(id,peer);
      if(initiator)for(const kind of kinds){
        const tx=pc.addTransceiver(this.tracks[kind]||(kind==='mic'?'audio':'video'),{direction:'sendrecv'});
        peer.slots[kind]=tx;
      }
      pc.onicecandidate=({candidate})=>{
        if(candidate&&this.peers.get(id)===peer)this.send({type:'signal',to:id,candidate:candidate.toJSON()});
      };
      pc.ontrack=e=>{
        if(this.peers.get(id)!==peer)return;
        const kind=kinds[pc.getTransceivers().indexOf(e.transceiver)];
        if(kind)this.remote(id,{[kind]:e.track});
      };
      peer.timer=setTimeout(()=>{
        if(this.peers.get(id)===peer&&pc.connectionState!=='connected')
          this.emit({error:'Still connecting. Check the network or configure a TURN relay.'});
      },20000);
      pc.onconnectionstatechange=()=>{
        if(this.peers.get(id)!==peer)return;
        const status=pc.connectionState;
        if(status==='connected')clearTimeout(peer.timer);
        this.remote(id,{status});
        if(status==='failed'&&initiator&&!peer.restarted){
          peer.restarted=true;
          this.enqueue(peer,()=>this.describe(peer,true,true));
        }else if(status==='failed')this.emit({error:'A connection failed. A TURN relay may be needed on this network.'});
      };
      if(initiator)this.enqueue(peer,()=>this.describe(peer,true));
      return peer;
    }catch{this.drop(id);this.emit({error:'Could not start video with this browser or ICE configuration.'});}
  }
  remote(id,patch){
    const remote=this.view.remote;
    this.emit({remote:{...remote,[id]:{...remote[id],...patch}}});
  }
  drop(id){
    const peer=this.peers.get(id);
    this.peers.delete(id);
    clearTimeout(peer?.timer);peer?.pc.close();
    const remote={...this.view.remote},reactions={...this.view.reactions};
    delete remote[id];delete reactions[id];
    this.emit({remote,reactions});
  }
  publish(){
    const {mic,camera,screen}=this.tracks;
    if(this.view.phase==='live')this.send({type:'meet-state',mic:!!mic,camera:!!camera,screen:!!screen,hand:this.view.hand});
  }
  setHand(){this.emit({hand:!this.view.hand});this.publish();}
  async toggle(kind){
    if(this.pending.has(kind)||this.disposed)return;
    if(this.tracks[kind]){this.replace(kind,null);return;}
    const generation=this.generation;
    this.pending.add(kind);this.emit({busy:[...this.pending],error:''});
    try{
      if(!this.media?.getUserMedia)throw new Error('Camera and microphone require HTTPS or localhost.');
      if(kind==='screen'&&!this.media.getDisplayMedia)throw new Error('Screen sharing is unavailable here. Try a desktop browser.');
      const stream=await (kind==='screen'?this.media.getDisplayMedia(constraints.screen):this.media.getUserMedia(constraints[kind]));
      if(generation!==this.generation){stream.getTracks().forEach(stop);return;}
      const track=stream.getTracks().find(t=>t.kind===(kind==='mic'?'audio':'video'));
      stream.getTracks().filter(t=>t!==track).forEach(stop);
      if(!track)throw new Error('No matching media device was found.');
      track.onended=()=>{if(this.tracks[kind]===track)this.replace(kind,null);};
      this.replace(kind,track);
    }catch(e){
      if(this.generation===generation)this.emit({error:e.name==='NotAllowedError'?kind==='screen'?'Screen sharing cancelled or blocked.':'Permission denied. Allow access in your browser, or join with devices off.':e.message});
    }finally{
      if(this.generation===generation){this.pending.delete(kind);this.emit({busy:[...this.pending]});}
    }
  }
  replace(kind,track){
    stop(this.tracks[kind]);this.tracks[kind]=track;
    for(const peer of this.peers.values()){
      peer.slots[kind]?.sender.replaceTrack(track).catch(()=>{
        if(this.peers.get(peer.id)===peer)this.emit({error:'Could not update a participant’s media. Please rejoin.'});
      });
    }
    this.emit({local:{...this.tracks}});this.publish();
  }
  leave(notify=true){
    this.generation++;clearTimeout(this.timeout);
    if(notify&&this.view.phase!=='idle')this.send({type:'voice-leave'});
    this.pending.clear();
    for(const id of this.peers.keys())this.drop(id);
    Object.values(this.tracks).forEach(stop);this.tracks={};
    this.emit({phase:'idle',local:{},remote:{},messages:[],lastMessage:null,reactions:{},hand:false,busy:[],notice:null,error:''});
  }
  dispose(){
    this.disposed=true;clearTimeout(this.retry);clearInterval(this.pulse);
    this.leave();this.socket?.close();this.socket=null;
  }
}
