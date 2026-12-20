import {useEffect,useRef} from 'react';
import {Move,MoveDiagonal2} from 'lucide-react';
import {placement} from './imagePlacement.js';

const clamp=(v,a,b)=>Math.min(Math.max(a,b),Math.max(a,v));
const selected=editor=>editor.view.dom.querySelector('img.ProseMirror-selectednode');

// Only the final drop is sent to the shared document. The preview stays outside ProseMirror.
export default function SelectionHandles({editor}){
  const layer=useRef(null),drag=useRef(null),schedule=useRef(()=>{});
  useEffect(()=>{
    const root=layer.current,scroll=root.parentElement,content=editor.view.dom;
    let frame=0;
    const place=()=>{
      frame=0;
      if(editor.isDestroyed||drag.current)return;
      const img=selected(editor);
      if(!img||!editor.isEditable){root.hidden=true;return;}
      const box=img.getBoundingClientRect(),view=scroll.getBoundingClientRect();
      root.hidden=false;
      Object.assign(root.style,{left:box.left-view.left+scroll.scrollLeft+'px',top:box.top-view.top+scroll.scrollTop+'px',
        width:box.width+'px',height:box.height+'px'});
    };
    const queue=()=>{if(!frame)frame=requestAnimationFrame(place);};
    schedule.current=queue;
    const resize=new ResizeObserver(queue);
    resize.observe(content);resize.observe(scroll);
    editor.on('transaction',queue);
    scroll.addEventListener('scroll',queue,true);
    content.addEventListener('load',queue,true);
    queue();
    return ()=>{
      cancelAnimationFrame(frame);resize.disconnect();editor.off('transaction',queue);
      scroll.removeEventListener('scroll',queue,true);content.removeEventListener('load',queue,true);
    };
  },[editor]);
  function start(e,resize,keyboard=false){
    if(drag.current||(!keyboard&&e.button!==0)||!editor.isEditable)return;
    const img=selected(editor);
    if(!img)return;
    e.preventDefault();
    const node=editor.state.selection.node,box=img.getBoundingClientRect();
    const paper=img.closest('.rich-paper').getBoundingClientRect();
    let top=paper.top,bottom=paper.bottom;
    for(const marker of editor.view.dom.querySelectorAll(':scope > hr[data-page-break]')){
      const rect=marker.getBoundingClientRect();
      const remainder=parseFloat(getComputedStyle(marker).getPropertyValue('--page-remainder'))||0;
      const gutter=parseFloat(getComputedStyle(marker).getPropertyValue('--page-gutter'))||0;
      if(marker.compareDocumentPosition(img)&Node.DOCUMENT_POSITION_FOLLOWING)top=rect.top+remainder+gutter;
      else {bottom=rect.top+remainder;break;}
    }
    if(!keyboard)e.currentTarget.setPointerCapture(e.pointerId);
    const root=layer.current;
    drag.current={keyboard,id:e.pointerId,node,box,paper,top,bottom,resize,x:e.clientX,y:e.clientY,
      width:img.offsetWidth,parent:img.parentElement.clientWidth,
      scrollTop:root.parentElement.scrollTop,scrollLeft:root.parentElement.scrollLeft};
    if(!resize&&!keyboard){
      const ghost=img.cloneNode();
      ghost.className='picture-ghost';ghost.removeAttribute('style');
      Object.assign(ghost.style,{transform:img.style.transform,width:img.offsetWidth+'px',height:img.offsetHeight+'px',borderRadius:img.style.borderRadius});
      root.appendChild(ghost);
    }
  }
  function move(e,stepX,stepY){
    const d=drag.current,root=layer.current;
    if(!d||d.id!==e.pointerId)return;
    const {box,paper,node}=d;
    let dx=d.keyboard?stepX:e.clientX-d.x+root.parentElement.scrollLeft-d.scrollLeft;
    let dy=d.keyboard?stepY:e.clientY-d.y+root.parentElement.scrollTop-d.scrollTop;
    if(!d.keyboard&&Math.abs(dx)+Math.abs(dy)<2&&!d.patch)return;
    if(d.resize){
      const width=clamp(Math.round((d.width+dx)*100/d.parent),10,100)+'%';
      d.patch={width};e.currentTarget.dataset.size=width;
      return;
    }
    if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
    const free=paper.width-box.width;
    const snap=(v,max)=>d.keyboard?clamp(v,0,max):v<8?0:v>max-8?Math.max(0,max):v;
    const x=snap(box.left+dx-paper.left,free);
    const y=snap(box.top+dy-d.top,d.bottom-d.top-box.height);
    const offsetX=paper.left+x-box.left,offsetY=d.top+y-box.top;
    root.style.transform='translate('+offsetX+'px,'+offsetY+'px)';
    root.dataset.moving='yes';
    // The layout width differs from the visible width after a quarter turn.
    const ratio=(x+(box.width-d.width)/2)/Math.max(1,paper.width-d.width);
    d.patch={placement:placement(ratio,(node.attrs.placement?.y||0)+offsetY/paper.width)};
  }
  function finish(e){
    const d=drag.current;
    if(!d||e.pointerId!==d.id)return;
    drag.current=null;
    const root=layer.current;
    root.querySelector('.picture-ghost')?.remove();
    root.style.transform='';delete root.dataset.moving;delete e.currentTarget.dataset.size;
    if((d.keyboard||e.type==='pointerup')&&d.patch&&!editor.isDestroyed&&editor.isEditable&&editor.state.selection.node===d.node){
      const chain=editor.chain();
      if(!d.keyboard)chain.focus(undefined,{scrollIntoView:false});
      chain.updateAttributes('image',d.patch).run();
    }
    schedule.current();
  }
  function nudge(e){
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||!editor.isEditable)return;
    e.preventDefault();
    const step=e.shiftKey?10:1;
    if(drag.current)return;
    start(e,false,true);
    if(!drag.current)return;
    move(e,step*({ArrowLeft:-1,ArrowRight:1}[e.key]||0),step*({ArrowUp:-1,ArrowDown:1}[e.key]||0));
    finish(e);
    e.currentTarget.focus({preventScroll:true});
  }
  const events={onPointerMove:move,onPointerUp:finish,onPointerCancel:finish,onLostPointerCapture:finish};
  return <div ref={layer} className="selection-handles image-frame" hidden>
    <button type="button" className="move-image" title="Drag to move · Shift locks direction" aria-label="Move image" onPointerDown={e=>start(e,false)} onKeyDown={nudge} {...events}><Move size={17}/></button>
    <button type="button" className="resize-image" title="Drag horizontally to resize" aria-label="Resize image" onPointerDown={e=>start(e,true)} {...events}><MoveDiagonal2 size={14}/></button>
  </div>;
}
