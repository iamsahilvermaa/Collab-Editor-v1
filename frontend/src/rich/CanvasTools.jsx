import { useEffect, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';
import { pageDims } from './pageSetup.js';

export function Ruler({setup,zoom,change,readOnly}) {
  const width=pageDims(setup).w;
  const [preview,setPreview]=useState(null);
  const m=preview||setup.margins;
  const limit=side=>Math.floor(width-60-m[side==='left'?'right':'left']);
  const apply=patch=>change({margins:{...setup.margins,...patch}});
  const drag=(e,side)=>{
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box=e.currentTarget.parentElement.getBoundingClientRect();
    const offset=side==='left'?e.clientX-box.left:box.right-e.clientX;
    const value=Math.max(5, Math.min(limit(side),Math.round(width*offset/box.width)));
    setPreview({...setup.margins,[side]:value});
  };
  return <div className="sheet-ruler" style={{width:'min(100%, '+(width*zoom/100)+'mm)'}}>
    <span className="ruler-body" style={{left:m.left/width*100+'%',right:m.right/width*100+'%'}}/>
    {Array.from({length:Math.floor((width-1)/10)},(_,i)=><span className="ruler-cm" key={i} style={{left:(i+1)*1000/width+'%'}}>{i+1}</span>)}
    {['left','right'].map(side=><button key={side} type="button" className="margin-pin"
      role="slider" aria-label={side+' margin (mm)'} aria-valuenow={m[side]} aria-valuemin={5} aria-valuemax={limit(side)}
      title={side+' margin · '+m[side]+' mm'} disabled={readOnly} style={{[side]:'calc('+m[side]/width*100+'% - 7px)'}}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e=>drag(e,side)} onPointerCancel={()=>setPreview(null)}
      onPointerUp={()=>{if(preview) apply({[side]:preview[side]});setPreview(null);}}
      onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();
        const step=(e.key==='ArrowRight'?1:-1)*(side==='left'?1:-1);
        apply({[side]:Math.max(5,Math.min(limit(side),m[side]+step))});
      }}}>{preview&&<span>{m[side]}mm</span>}</button>)}
  </div>;
}

export function CanvasStatus({editor,stats,zoom,setZoom,setup,paperRef}) {
  const [full,setFull]=useState(false);
  const [page,setPage]=useState([1,1]);
  useEffect(()=>{
    const update=()=>setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange',update);
    return ()=>document.removeEventListener('fullscreenchange',update);
  },[]);
  useEffect(()=>{
    if (!editor) return;
    let frame=0;
    const measure=()=>{
      frame=0;
      if(editor.isDestroyed)return;
      const start=editor.state.selection.from;
      let current=1,total=1;
      editor.state.doc.forEach((node,pos)=>{
        if(node.type.name==='pageBreak'){total++;if(pos<start)current++;}
      });
      setPage(old=>old[0]===current&&old[1]===total?old:[current,total]);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    schedule();editor.on('selectionUpdate',schedule);editor.on('update',schedule);
    return ()=>{editor.off('selectionUpdate',schedule);editor.off('update',schedule);cancelAnimationFrame(frame);};
  },[editor]);
  function fit(page) {
    const viewport=paperRef.current?.parentElement;
    if(!viewport)return;
    const {w,h}=pageDims(setup);
    const ratio=Math.min((viewport.clientWidth-48)/w,page?(viewport.clientHeight-64)/h:Infinity);
    setZoom(Math.max(50,Math.min(200,Math.floor(100*ratio*25.4/96))));
  }
  return <footer className="editor-status canvas-status">
    <div><span title="Cursor page, based on manual page breaks">Page {page[0]} / {page[1]}</span>
      <span>{stats.words.toLocaleString()} {stats.words===1?'word':'words'}</span>
      <span className="char-count">{stats.chars.toLocaleString()} characters</span></div>
    <div>
      <button type="button" title="Fit width" onClick={()=>fit(false)}>Fit width</button>
      <button type="button" title="Fit page" onClick={()=>fit(true)}>Fit page</button>
      <input type="range" aria-label="Zoom" min="50" max="200" step="1" value={zoom} onChange={e=>setZoom(+e.target.value)}/>
      <button type="button" title="Reset zoom" onClick={()=>setZoom(100)}>{zoom}%</button>
      {document.fullscreenEnabled&&<button type="button" title="Toggle fullscreen" onClick={()=>full?document.exitFullscreen():document.documentElement.requestFullscreen()}>{full?<Minimize size={15}/>:<Maximize size={15}/>}</button>}
    </div>
  </footer>;
}
