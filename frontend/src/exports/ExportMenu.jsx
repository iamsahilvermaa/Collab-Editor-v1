import { FileText, FileDown, Download, X, Code2 } from 'lucide-react';
import { useRef, useState } from 'react';
import './export.css';

function save(blob,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function filename(title){
  return String(title||'Document').replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').trim()
    .replace(/\.(txt|docx|pdf)$/i,'').slice(0,120).replace(/[. ]+$/,'')||'Document';
}
async function loadPicture(img){
  const src=img.getAttribute('src')||'';
  if(!/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(src))return;
  const probe=new Image();
  try{
    probe.src=src;await probe.decode();
    img.width=probe.naturalWidth;img.height=probe.naturalHeight;
    if(/^data:image\/webp/i.test(src)){
      const canvas=document.createElement('canvas');
      canvas.width=probe.naturalWidth;canvas.height=probe.naturalHeight;
      canvas.getContext('2d').drawImage(probe,0,0);
      img.src=canvas.toDataURL('image/png');
    }
  }catch{img.removeAttribute('src');}
}
export function useExports({doc,richEditor,buildPrintHtml,pageSetup,view,toast,setMenuOpen,setPrintPreview}){
  const [busy,setBusy]=useState(false);
  const previewFrame=useRef(null), panel=useRef(null), fileButton=useRef(null);
  const name=filename(doc.title);
  function preview(){
    panel.current.close();
    setMenuOpen(false);
    try{setPrintPreview({pdf:true,html:buildPrintHtml(),name});}
    catch{toast('Could not prepare PDF preview','warn');}
  }
  async function word(){
    if(busy)return;
    panel.current.close();setBusy(true);
    try{
      const html=buildPrintHtml();
      const template=document.createElement('template');
      template.innerHTML=html.slice(html.indexOf('<body>')+6,html.lastIndexOf('</body>'));
      const {makeWord}=await import('./word.js');
      for(const img of template.content.querySelectorAll('img'))await loadPicture(img);
      const {bytes,skipped}=makeWord(template.content,pageSetup,view);
      save(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),name+'.docx');
      toast(skipped?'Word downloaded. Some media was replaced with labels.':'Word document downloaded',skipped?'warn':'ok');
    }catch{toast('Word export failed. Try again or save as PDF.','warn');}
    finally{setBusy(false);}
  }
  function printPreviewFrame(){
    const w=previewFrame.current?.contentWindow;
    if(!w)return toast('Preview is still loading','warn');
    const title=document.title;
    const restore=()=>{if(document.title===name)document.title=title;};
    try{
      document.title=name;
      w.addEventListener('afterprint',restore,{once:true});
      w.focus();w.print();
    }catch{toast('Printing is unavailable. Try a desktop browser.','warn');}
    finally{setTimeout(restore,1500);}
  }
  const disabled=!richEditor||richEditor.isDestroyed||busy;
  function open(event){
    fileButton.current=event.currentTarget.closest('.doc-title-wrap')?.querySelector('.file-btn');
    setMenuOpen(false);
    panel.current.showModal();
  }
  function simple(kind){
    try{
      const formatted=kind==='html';
      const content=formatted?buildPrintHtml():richEditor.getText({blockSeparator:'\n\n'});
      save(new Blob([content],{type:formatted?'text/html;charset=utf-8':'text/plain;charset=utf-8'}),name+'.'+kind);
      panel.current.close();
    }catch{panel.current.close();toast('Could not export this document. Please try again.','warn');}
  }
  const trigger=<button type="button" role="menuitem" aria-haspopup="dialog" onClick={open}>
    <Download size={15}/> Export
  </button>;
  const formats=[
    ['PDF','Save as PDF',FileDown,preview],
    ['DOCX','Save as Word',FileText,word],
    ['TXT','Save as text',Download,()=>simple('txt')]
  ];
  const dialog=<dialog ref={panel} className="cd-export" aria-labelledby="cd-export-title"
      onClose={()=>fileButton.current?.focus()}
      onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}
      onClick={e=>{if(e.target===e.currentTarget)panel.current.close();}}>
    <div className="cd-export-inner">
      <button type="button" className="cd-export-close" onClick={()=>panel.current.close()} aria-label="Close export"><X size={19}/></button>
      <h2 id="cd-export-title">Save it <span>your way.</span></h2>
      <p title={name}>{name}</p>
      <div className="cd-formats">
        {formats.map(([ext,label,Icon,action])=>
          <button type="button" className="cd-choice" key={ext} data-format={ext} disabled={disabled} onClick={action}>
            <span className="cd-tile" aria-hidden="true">
              <span className="cd-paper"><i/><i/><i/><i/><b>{ext}</b></span>
            </span>
            <span className="cd-choice-label"><Icon size={19}/>{label}</span>
          </button>)}
      </div>
      <div className="cd-export-foot">
        {disabled?<span role="status">{busy?'Preparing Word document…':'Loading document…'}</span>:
          <button type="button" onClick={()=>simple('html')}><Code2 size={16}/>Save formatted HTML</button>}
      </div>
    </div>
  </dialog>;
  return {trigger,dialog,previewFrame,printPreviewFrame};
}
