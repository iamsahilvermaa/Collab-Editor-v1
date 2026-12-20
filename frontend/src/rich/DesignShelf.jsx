import {useMemo} from 'react';
import {X, Plus} from 'lucide-react';

const designs = [
  ['Project brief','Violet hour','#6544bb','Creative direction','What are we building, and who is it for?','Milestones','Outline the key dates and deliverables.'],
  ['Field notes','Evergreen','#116658','Observations','Record what stood out during the visit.','Reflections','What would you explore next?'],
  ['Launch plan','Solar pop','#b4471d','The opportunity','Describe the problem and the audience.','Rollout','Identify the launch channels and owners.']
];

// Draw once at print-friendly resolution. The embedded PNG travels with the document.
function artwork(index) {
  const canvas=document.createElement('canvas');
  canvas.width=1440;canvas.height=420;
  const c=canvas.getContext('2d');
  c.scale(2,2);
  function disc(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  }
  if(index===2){
    c.fillStyle='#ffbc75';c.fillRect(0,0,720,210);
    disc(58,210,202,'#e45435');disc(310,0,126,'#ffebbb');
    disc(720,0,224,'#402337');disc(720,0,147,'#f56e32');
    for(let i=0;i<12;i++){
      c.strokeStyle='#482032';c.lineWidth=3;c.beginPath();c.arc(282,226,84+i*9,Math.PI,2*Math.PI);c.stroke();
    }
  } else {
    const colors=index?['#7fcdbc','#ffeabb','#fffad9','#489882','#246c60','#0e403d']:['#9680ef','#ffc5ad','#fff2c3','#8665cd','#5544aa','#2c2367'];
    const sky=c.createLinearGradient(0,0,0,175);
    sky.addColorStop(0,colors[0]);sky.addColorStop(1,colors[1]);
    c.fillStyle=sky;c.fillRect(0,0,720,210);
    disc(index?190:520,91,55,colors[2]);
    for(let i=0;i<3;i++){
      c.fillStyle=colors[i+3];c.beginPath();c.moveTo(0,210);
      for(let x=0;x<=720;x++){
        const y=112+34*i+30*Math.sin(x/66+i*2)+11*Math.cos(x/34+i);
        c.lineTo(x,y);
      }
      c.lineTo(720,210);c.fill();
    }
    if(index) for(let x=0;x<720;x+=10){
      const h=26+46*Math.sin(x*8)+Math.abs(x-345)/5;
      c.beginPath();c.moveTo(x-21,210);c.lineTo(x,210-h);c.lineTo(x+21,210);c.fill();
    }
  }
  return canvas.toDataURL();
}
export default function DesignShelf({tab,choose,editor,readOnly,pages,templates}){
  const covers=useMemo(()=>designs.map((_,i)=>artwork(i)),[]);
  const close=()=>choose('');
  const done=()=>{if(window.innerWidth<=960)close();};
  const image=i=>'<img src="'+covers[i]+'" alt="'+designs[i][1]+'">';
  function insert(html,append=false){
    if(!editor?.isEditable || readOnly)return;
    const chain=editor.chain().focus();
    if(append){
      const {doc}=editor.state;
      chain.insertContentAt(editor.isEmpty?{from:0,to:doc.content.size}:doc.content.size,html);
    }else chain.insertContent(html);
    chain.scrollIntoView().run();done();
  }
  return <>
    {tab && <aside className="creative-shelf" aria-label={tab+' tools'}>
      <div className="shelf-title">{tab}<button onClick={close} aria-label="Close tools"><X size={17}/></button></div>
      {tab==='Pages' && pages}
      {tab==='Templates' && !readOnly && <fieldset disabled={!editor}>
          <small>Templates · {editor?.isEmpty?'start here':'add at end'}</small>
          {designs.map(([name,label,color,a,b,d,e],i)=>
            <button className="cover-tile" key={name} onClick={()=>insert(image(i)+'<p><strong><span style="color:'+color+'">'+label.toUpperCase()+'</span></strong></p><h1>'+name+'</h1><h2>'+a+'</h2><p>'+b+'</p><h2>'+d+'</h2><p>'+e+'</p>',true)}>
              <img src={covers[i]} alt=""/><span>{name}<Plus size={16}/></span>
            </button>)}
          <small>More layouts</small>{templates}
      </fieldset>}
    </aside>}
  </>;
}

export function Banners({editor,close}){
  const covers=useMemo(()=>designs.map((_,i)=>artwork(i)),[]);
  return designs.map(([,label],i)=><button className="ribbon-banner" key={label} onMouseDown={e=>e.preventDefault()} onClick={()=>{
    editor.chain().focus().setImage({src:covers[i],alt:label}).run();close();
  }}><img src={covers[i]} alt=""/>{label}</button>);
}
