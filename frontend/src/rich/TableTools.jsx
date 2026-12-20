import { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ChevronDown, Rows3, Columns3, Grid3X3, PaintBucket, Trash2, Table2, Merge, Split, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { selectedRect } from '@tiptap/pm/tables';
import { paintCells, borderPattern } from './tableFormat.js';

const colors = ['#ffffff','#ede9fe','#dbeafe','#d1fae5','#fef3c7','#ffe4e6','#ddd6fe','#cbd5e1'];
const lines = ['#171827','#64748b','#cbd5e1','#7047df','#2563eb','#0f766e','#c2410c','#b91c1c'];

export default function TableTools({ editor, Anchor, open, setOpen }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setConfirm(false); }, [open]);
  useEffect(() => {
    const dom = editor.view.dom;
    function context(e) {
      const cell = e.target.closest('td,th');
      if (!cell || !editor.isEditable) return;
      e.preventDefault();
      if (!cell.classList.contains('selectedCell') && !cell.contains(editor.view.domAtPos(editor.state.selection.from).node)) {
        editor.commands.setTextSelection(editor.view.posAtDOM(cell,0) + 1);
      }
      setOpen('Table');
    }
    dom.addEventListener('contextmenu',context);
    return () => dom.removeEventListener('contextmenu',context);
  }, [editor,setOpen]);
  const rect = selectedRect(editor.state);
  const {width,height} = rect.map;
  const menu = (name,Icon,content) => (
    <Anchor id={name} open={open} setOpen={setOpen} button={(active,toggle) =>
      <button type="button" className="tool-label" aria-label={name} title={name} aria-expanded={active} onMouseDown={e=>e.preventDefault()} onClick={toggle}>
        <Icon size={16}/>{name}<ChevronDown size={13}/>
      </button>}>{content}</Anchor>
  );
  const action = (name,fn,Icon,disabled=false,danger=false) =>
    <button key={name} type="button" className={'command'+(danger?' destructive':'')} disabled={disabled} title={name}
      onMouseDown={e=>e.preventDefault()} onClick={()=>{fn();setOpen(null);}}>
      {Icon && <Icon size={16}/>}{name}
    </button>;
  const cmd = (label,method,Icon,danger=false) =>
    action(label,()=>editor.chain().focus()[method]().run(),Icon,!editor.can()[method](),danger);
  const paint = (patch,whole=false)=>paintCells(editor,patch,whole);
  const palette = (attr,choices) => <div className="cell-palette">
    {choices.map(color=><button type="button" key={color} title={color} aria-label={attr+' '+color} style={{background:color}}
      onMouseDown={e=>e.preventDefault()} onClick={()=>paint({[attr]:color})}/>)}
  </div>;
  const options = (key,values) => <div className="tool-options">{values.map(v=>action(v,()=>paint({[key]:v})))}</div>;
  const preset = (name,head,band,line) => action(name,()=>paint(cell=>({
    backgroundColor:cell.top===0?head:cell.top%2?band:'#ffffff',
    borderColor:line,borderWidth:'1px',edgeWidths:null,borderStyle:'solid',cellPadding:'10px',
  }),true));
  const removeTable = confirm ? <div className="delete-check">Delete the table and all its contents?
    {cmd('Yes, delete table','deleteTable',Trash2,true)}
    {action('Cancel',()=>setConfirm(false))}
  </div> : <button type="button" className="command destructive" onMouseDown={e=>e.preventDefault()} onClick={()=>setConfirm(true)}><Trash2 size={16}/>Delete table…</button>;
  return <div className="table-tools" role="group" aria-label="Selected table">
    {menu('Table',Table2,<>
      <div className="card-label">{height} rows × {width} columns</div>
      {cmd('Toggle header row','toggleHeaderRow',Rows3)}
      {cmd('Toggle header column','toggleHeaderColumn',Columns3)}
      {action('Equal column widths',()=>paint({colwidth:null},true),Columns3)}
      {action('Uniform row height',()=>paint({cellHeight:'48px'},true),Rows3)}
      <div className="card-label">Style entire table</div>
      {preset('Lavender','#ddd6fe','#f5f3ff','#c4b5fd')}
      {preset('Ocean','#bfdbfe','#eff6ff','#93c5fd')}
      {preset('Minimal','#e2e8f0','#ffffff','#cbd5e1')}
      {removeTable}
    </>)}
    {menu('Rows',Rows3,<>
      {cmd('Insert row above','addRowBefore',ArrowUp)}
      {cmd('Insert row below','addRowAfter',ArrowDown)}
      <div className="card-label">Minimum cell height</div>
      {options('cellHeight',['32px','48px','64px','96px'])}
      {rect.bottom-rect.top===height?removeTable:cmd('Delete selected rows','deleteRow',Trash2,true)}
    </>)}
    {menu('Columns',Columns3,<>
      {cmd('Insert column left','addColumnBefore',ArrowLeft)}
      {cmd('Insert column right','addColumnAfter',ArrowRight)}
      {action('Equal column widths',()=>paint({colwidth:null},true),Columns3)}
      {rect.right-rect.left===width?removeTable:cmd('Delete selected columns','deleteColumn',Trash2,true)}
    </>)}
    {menu('Cell',PaintBucket,<>
      {cmd('Merge cells','mergeCells',Merge)}
      {cmd('Split cell','splitCell',Split)}
      <div className="card-label">Fill</div>{palette('backgroundColor',colors)}
      {action('Clear fill',()=>paint({backgroundColor:null}))}
      <div className="card-label">Padding</div>{options('cellPadding',['3px','6px','10px','16px'])}
      <div className="card-label">Alignment</div>
      <div className="tool-options">{[AlignLeft,AlignCenter,AlignRight].map((Icon,i)=>{
        const align=['left','center','right'][i];
        return action(align,()=>editor.chain().focus().setTextAlign(align).run(),Icon);
      })}</div>
      {options('verticalAlign',['top','middle','bottom'])}
    </>)}
    {menu('Borders',Grid3X3,<>
      <div className="card-label">Colour</div>{palette('borderColor',lines)}
      <div className="card-label">Weight</div>{options('borderWidth',['1px','2px','3px','4px'])}
      <div className="card-label">Line</div>{options('borderStyle',['solid','dotted','dashed','double'])}
      <div className="card-label">Edges</div>
      <div className="tool-options">{['All','Outside','Inside','None'].map(mode=>action(mode,()=>paint(borderPattern(mode))))}</div>
      {action('Reset borders',()=>paint({borderStyle:null,borderWidth:null,edgeWidths:null,borderColor:null}))}
    </>)}
  </div>;
}
