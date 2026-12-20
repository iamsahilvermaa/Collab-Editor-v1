import {yUndoPluginKey} from 'y-prosemirror';
import {useState,useEffect} from 'react';
import {Trash2} from 'lucide-react';
import {closeHistory} from '@tiptap/pm/history';
import {manualSheets,removeSheet} from './pageRanges.js';

export default function Pages({editor,readOnly,close,toast}){
  const [doc,setDoc]=useState(editor.state.doc);
  const [pending,setPending]=useState(null);
  useEffect(()=>{
    const refresh=()=>{setDoc(editor.state.doc);setPending(null);};
    refresh();
    editor.on('update',refresh);
    return ()=>editor.off('update',refresh);
  },[editor]);
  const sheets=manualSheets(doc);
  function remove(i){
    if(readOnly||editor.isDestroyed||!editor.isEditable||doc!==editor.state.doc)return;
    const tr=removeSheet(closeHistory(editor.state.tr),i);
    if(!tr)return;
    const history=yUndoPluginKey.getState(editor.state)?.undoManager;
    history?.stopCapturing();
    editor.view.dispatch(tr);
    history?.stopCapturing();
    setPending(null);
    toast?.('Page '+(i+1)+' removed. Use Undo to restore it.','ok');
  }
  return <div className="sheet-cards" onKeyDown={e=>{if(e.key==='Escape')setPending(null);}}>
    {sheets.map(({label},i)=><div key={i} className="sheet-card">
      <button className="sheet-jump" onClick={()=>{
        const content=editor.view.dom;
        const marker=content.querySelectorAll(':scope > hr[data-page-break]')[i-1];
        (marker?.nextElementSibling||marker||content).scrollIntoView({block:'start'});
        if(window.innerWidth<=960)close();
      }}><b>Page {i+1}</b><span>{label||'Blank page'}</span></button>
      {!readOnly && sheets.length>1 && (pending===i?
        <div className="sheet-confirm" role="group" aria-label="Confirm page removal">
          <p>Remove page {i+1} and its contents?</p>
          <button onClick={()=>setPending(null)}>Cancel</button>
          <button className="remove-confirm" onClick={()=>remove(i)}>Remove</button>
        </div>:
        <button className="sheet-trash" aria-label={'Remove page '+(i+1)} title="Remove page" onClick={()=>setPending(i)}><Trash2 size={16}/></button>)}
    </div>)}
  </div>;
}
