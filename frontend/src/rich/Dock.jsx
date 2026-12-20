import {Banners} from './DesignShelf.jsx';
import TableTools from "./TableTools.jsx";
import { useLayoutEffect, useEffect, useReducer, useRef, useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Code, Eraser, Highlighter, IndentDecrease, IndentIncrease,
  Image as ImageIcon, Italic, Link2, List, ListChecks, ListOrdered, Paintbrush, Palette, Plus, Quote, Redo2, Search, Strikethrough,
  PanelsTopLeft, Files, Table2, Video, Music, Printer, ChevronDown, LayoutTemplate, Subscript, Superscript, Trash2, Type, Underline, Undo2,
} from 'lucide-react';
import { safeImageUrl } from '../editing/format.js';
import { makeSlugger } from '../editing/textutil.js';
import { mediaSource } from './media.js';
import { DOCUMENT_LIMIT } from '../docs/guestDrafts.js';
import { PAGE_COLORS, STYLE_PRESETS,  styleDocValue, styleIdOf } from './pageSetup.js';

const keep = (e) => e.preventDefault(); // buttons must not steal focus from the page

const FONT_FAMILIES = [
  { label: 'Newsreader (serif)', css: "'Newsreader', Georgia, serif" },
  { label: 'Jakarta (sans)', css: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { label: 'Georgia', css: 'Georgia, serif' },
  { label: 'Arial', css: 'Arial, Helvetica, sans-serif' },
  { label: 'Mono', css: "ui-monospace, Menlo, Consolas, monospace" },
];
const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const LINE_HEIGHTS = ['1', '1.15', '1.5', '2', '2.5'];
const INK = ['#1b1c25', '#c0392b', '#d35400', '#b7791f', '#2f855a', '#2b6cb0', '#6b46c1', '#b83280', '#718096'];
const MARKER = ['#fff0a0', '#ffd6d6', '#d9f2d9', '#d3e8ff', '#e9dcff', '#ffe3c2'];
const SYMBOLS = ['©', '®', '™', '°', '•', '–', '—', '…', '→', '←', '↑', '↓', '✓', '✗', '±', '×', '÷', '≠', '≤', '≥', '€', '£', '¥', '§', '¶', '½', '¼', '¾'];
const SIZES = ['25%', '50%', '75%', '100%'];
const ALIGNS = [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['wrapLeft', 'Wrap L'], ['wrapRight', 'Wrap R']];

const norm = (s) => String(s || '').replace(/["'\s]/g, '').toLowerCase();

// Only publish state that can change the toolbar. Ordinary typing inside a
// paragraph does not change its marks or its block attributes.
function formatState(editor) {
  const { selection, storedMarks } = editor.state;
  const { $from, empty } = selection;
  const path = [];
  for (let i = 1; i <= $from.depth; i++) {
    const n = $from.node(i);
    path.push(n.type.name, n.attrs);
  }
  const inTable = editor.isActive('table');
  const grid = [];
  if (inTable) for (let i=1; i <= $from.depth; i++) {
    const n=$from.node(i);
    if (n.type.name === 'table' || n.type.name === 'tableRow') grid.push($from.index(i), n.childCount);
  }
  return JSON.stringify([path, (storedMarks || $from.marks()).map(m=>m.toJSON()),
    empty, !empty ? [selection.from,selection.to,selection.node?.type.name,selection.node?.attrs.placement,selection.node?.attrs.flipX,selection.node?.attrs.flipY,selection.node?.attrs.rotation,selection.node?.attrs.width,selection.node?.attrs.align,selection.node?.attrs.radius,selection.node?.attrs.framed] : null,
    inTable, grid, editor.can().undo(), editor.can().redo()]);
}

function useTick(editor) {
  const [, bump] = useReducer(n=>n+1,0);
  useEffect(()=>{
    if (!editor || editor.isDestroyed) return;
    let last = formatState(editor), frame = 0;
    const update = () => {
      if (frame) return;
      frame = requestAnimationFrame(()=>{
        frame = 0;
        if (editor.isDestroyed) return;
        const next = formatState(editor);
        if (next !== last || !editor.state.selection.empty || (editor.isActive('table') && editor.state.selection.$from.parentOffset === 0)) {
          last = next;
          bump();
        }
      });
    };
    editor.on('transaction',update);
    return ()=>{editor.off('transaction',update); cancelAnimationFrame(frame);};
  },[editor]);
}

function Key({ label, on, off, onClick, children, className = '' }) {
  return (
    <button
      type="button"
      className={`dk ${on ? 'on' : ''} ${className}`}
      title={label}
      aria-label={label}
      aria-pressed={on === undefined ? undefined : !!on}
      disabled={off}
      onMouseDown={keep}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Swatches({ colors, current, onPick, onClear, clearLabel }) {
  return (
    <div className="swatches">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          className={`swatch ${norm(current) === norm(c) ? 'on' : ''}`}
          style={{ background: c }}
          title={c}
          aria-label={`Color ${c}`}
          onMouseDown={keep}
          onClick={() => onPick(c)}
        />
      ))}
      <button type="button" className="swatch none" title={clearLabel} aria-label={clearLabel} onMouseDown={keep} onClick={onClear}>×</button>
    </div>
  );
}

function TableGrid({ onPick }) {
  const [hot, setHot] = useState({ r: 0, c: 0 });
  return (
    <div onMouseLeave={() => setHot({ r: 0, c: 0 })}>
      <div className="tgrid">
        {Array.from({ length: 48 }).map((_, i) => {
          const r = Math.floor(i / 8) + 1;
          const c = (i % 8) + 1;
          return (
            <button
              key={i}
              type="button"
              className={`tcell ${r <= hot.r && c <= hot.c ? 'hot' : ''}`}
              aria-label={`${r} rows by ${c} columns`}
              onMouseDown={keep}
              onFocus={() => setHot({ r, c })}
              onMouseEnter={() => setHot({ r, c })}
              onClick={() => onPick(r, c)}
            />
          );
        })}
      </div>
      <div className="tlabel">{hot.r ? `${hot.r} rows × ${hot.c} columns` : 'Pick a table size'}</div>
    </div>
  );
}

function blockLabel(ed, styles = []) {
  for (let l = 1; l <= 6; l += 1) if (ed.isActive('heading', { level: l })) return `Heading ${l}`;
  if (ed.isActive('codeBlock')) return 'Code';
  if (ed.getAttributes('paragraph').docStyle === 'title') return 'Title';
  if (ed.getAttributes('paragraph').docStyle === 'subtitle') return 'Subtitle';
  if (ed.getAttributes('paragraph').docStyle === 'caption') return 'Caption';
  const custom = styles.find((st) => st.id === styleIdOf(ed.getAttributes('paragraph').docStyle));
  if (custom) return custom.name;
  if (ed.isActive('blockquote')) return 'Quote';
  return 'Body';
}

// Turn a picture file into a data URL. Big photos are shrunk so the shared text stays small.
async function fileToDataUrl(file) {
  if (!/^image\/(png|jpe?g|gif|webp)$/i.test(file.type)) throw new Error('Choose a PNG, JPG, GIF or WebP picture.');
  const raw = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error('Could not read that file.'));
    r.readAsDataURL(file);
  });
  const tooBig = () => new Error('That picture is too large. Use one under about 1 MB.');
  if (raw.length <= 900000 || file.type === 'image/gif') {
    if (raw.length > 1500000) throw tooBig();
    return raw;
  }
  const img = await new Promise((res, rej) => {
    const i = new window.Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('Could not open that picture.'));
    i.src = raw;
  });
  const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', 0.82);
  if (out.length > 1500000) throw tooBig();
  return out;
}

// ---- Table of contents ------------------------------------------------------------------------------
// A "Contents" heading followed by a bulleted list of links to the headings (#id). Running it again
// refreshes the existing one instead of adding another.
function tocList(heads) {
  const root = { type: 'bulletList', content: [] };
  const stack = [{ level: heads[0].level, list: root }];
  for (const h of heads) {
    while (stack.length > 1 && h.level < stack[stack.length - 1].level) stack.pop();
    if (h.level > stack[stack.length - 1].level) {
      const cur = stack[stack.length - 1].list;
      const lastItem = cur.content[cur.content.length - 1];
      if (lastItem) {
        const sub = { type: 'bulletList', content: [] };
        lastItem.content.push(sub);
        stack.push({ level: h.level, list: sub });
      }
    }
    stack[stack.length - 1].list.content.push({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: h.text, marks: [{ type: 'link', attrs: { href: `#${h.id}` } }] }] }],
    });
  }
  return root;
}

function insertOrUpdateToc(editor) {
  const slug = makeSlugger();
  const heads = [];
  let tocAt = null; // {from, to} of an existing contents block
  const doc = editor.state.doc;
  doc.forEach((node, offset, index) => {
    if (node.type.name === 'heading') {
      const id = slug(node.textContent);
      const isToc = node.attrs.level === 2 && node.textContent.trim().toLowerCase() === 'contents';
      if (isToc) {
        const next = index + 1 < doc.childCount ? doc.child(index + 1) : null;
        const end = offset + node.nodeSize + (next && next.type.name === 'bulletList' ? next.nodeSize : 0);
        tocAt = { from: offset, to: end };
      } else if (node.textContent.trim()) {
        heads.push({ level: node.attrs.level, text: node.textContent.trim(), id });
      }
    }
  });
  const content = [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Contents' }] },
    heads.length ? tocList(heads) : { type: 'paragraph', content: [{ type: 'text', text: 'No headings yet.' }] },
  ];
  const chain = editor.chain().focus();
  if (tocAt) chain.insertContentAt(tocAt, content).run();
  else chain.insertContent(content).run();
  return !!tocAt;
}

// Keep dropdowns inside the viewport even when the toolbar scrolls sideways.
function Anchor({ id, open, setOpen, side = 'center', button, children }) {
  const anchor = useRef(null);
  const panel = useRef(null);
  const active = open === id;
  useLayoutEffect(()=>{
    if (!active) return;
    const place = () => {
      const box = anchor.current.getBoundingClientRect();
      const el = panel.current;
      const left = Math.min(window.innerWidth-el.offsetWidth-10,box.left+box.width/2-el.offsetWidth/2);
      Object.assign(el.style,{left:Math.max(10,left)+'px',top:box.bottom+9+'px',
        maxHeight:Math.max(100,window.innerHeight-box.bottom-24)+'px'});
    };
    place();
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return ()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[active]);
  return <div className={'dk-anchor '+side} ref={anchor}>
    {button(active,()=>setOpen(active?null:id))}
    {active && <div ref={panel} className="dk-card" role="dialog" aria-label={id}>{children}</div>}
  </div>;
}

function ImageChips({ editor, replace, cropImage }) {
  const attrs = editor.getAttributes('image');
  const set = (patch) => editor.chain().focus().updateAttributes('image', patch).run();
  return (
    <div className="chips" role="group" aria-label="Picture tools">
      {attrs.placement && <button type="button" className="cp" onMouseDown={keep} onClick={()=>set({placement:null,align:'center'})}>Reset position</button>}
      <button type="button" className="cp" onMouseDown={keep} onClick={replace}>Replace</button>
      {attrs.src?.startsWith('data:image/') && <button type="button" className="cp" onMouseDown={keep} onClick={cropImage}>Crop</button>}
      <button type="button" className="cp" onMouseDown={keep} onClick={()=>set({rotation:((attrs.rotation||0)+90)%360})}>Rotate 90°</button>
      {['flipX','flipY'].map((axis,i)=><button key={axis} className="cp" aria-pressed={!!attrs[axis]} onMouseDown={keep} onClick={()=>set({[axis]:!attrs[axis]})}>{i?'Flip vertical':'Flip horizontal'}</button>)}
      <select aria-label="Picture corners"  value={attrs.radius||'4px'} onChange={e=>set({radius:e.target.value})}>
        {['0px','4px','12px','24px'].map(r=><option key={r} value={r}>Corners {r}</option>)}
      </select>
      <button type="button" className="cp" aria-pressed={!!attrs.framed} onMouseDown={keep} onClick={()=>set({framed:!attrs.framed})}>Border</button>
      <select aria-label="Picture width" value={attrs.width||'100%'} onChange={e=>set({width:e.target.value})}>
        {[...new Set([attrs.width,...SIZES])].filter(Boolean).map(w=><option key={w} value={w}>Width {w}</option>)}
      </select>
      <select aria-label="Picture alignment" value={attrs.placement?(attrs.placement.x===0?'edgeLeft':attrs.placement.x===1?'edgeRight':'free'):attrs.align||'center'} onChange={e=>{
        const align=e.target.value;
        if(align==='edgeLeft'||align==='edgeRight')set({placement:{x:align==='edgeLeft'?0:1,y:attrs.placement?.y||0}});
        else set({align,placement:null});
      }}>
        <option value="free" disabled>Free position</option>
        <option value="edgeLeft">Left page edge</option>
        <option value="edgeRight">Right page edge</option>
        {ALIGNS.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
      <input
        key={`${attrs.src}|${attrs.alt}`}
        className="chip-input"
        aria-label="Alt text (describes the picture for screen readers)"
        placeholder="Alt text"
        defaultValue={attrs.alt || ''}
        onBlur={(e) => { if (e.target.value !== (attrs.alt || '')) set({ alt: e.target.value }); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      />
      <button type="button" className="cp danger" onMouseDown={keep} onClick={() => editor.chain().focus().deleteSelection().run()}><Trash2 size={13} /> Remove</button>
    </div>
  );
}

// ---- Image crop ------------------------------------------------------------
// Draws the selected rectangle of an image to a canvas and returns a JPEG data URL.
function cropImageToUrl(src, rect, natural) {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scaleX = natural.w / img.naturalWidth;
      const scaleY = natural.h / img.naturalHeight;
      const cw = Math.max(1, Math.round(rect.w * scaleX));
      const ch = Math.max(1, Math.round(rect.h * scaleY));
      canvas.width = cw;
      canvas.height = ch;
      const cx = Math.max(0, Math.round(rect.x * scaleX));
      const cy = Math.max(0, Math.round(rect.y * scaleY));
      const sw = Math.min(cw, img.naturalWidth - cx);
      const sh = Math.min(ch, img.naturalHeight - cy);
      canvas.getContext('2d').drawImage(img, cx, cy, sw, sh, 0, 0, cw, ch);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.src = src;
  });
}

// Crop dialog: the user trims an image picked from their device before it is inserted.
function CropDialog({ crop, onChange, onCrop, onCancel }) {
  const [drag, setDrag] = useState(null); // 'move' | 'nw' | 'ne' | 'sw' | 'se' | null
  const [start, setStart] = useState(null); // {clientX, clientY, rect}

  const containerStyle = {
    maxWidth: '640px',
    maxHeight: '520px',
    overflow: 'auto',
    border: '1px solid var(--line2)',
    borderRadius: '10px',
    background: 'var(--panel2)',
    position: 'relative',
    display: 'inline-block',
  };

  const imageStyle = {
    maxWidth: '100%',
    maxHeight: '100vh',
    display: 'block',
  };

  const dispScale = Math.min(1, 640 / crop.natural.w, 520 / crop.natural.h);
  const dispW = crop.natural.w * dispScale;
  const dispH = crop.natural.h * dispScale;

  // Clamp the crop rect inside the image.
  const clamp = (r) => ({
    x: Math.max(0, Math.min(r.x, crop.natural.w - r.w)),
    y: Math.max(0, Math.min(r.y, crop.natural.h - r.h)),
    w: Math.max(40, Math.min(r.w, crop.natural.w - r.x)),
    h: Math.max(40, Math.min(r.h, crop.natural.h - r.y)),
  });

  const rect = clamp(crop.rect);
  const rx = rect.x * dispScale;
  const ry = rect.y * dispScale;
  const rw = rect.w * dispScale;
  const rh = rect.h * dispScale;

  const handleSize = 10;
  const cursorFor = (d) => ({ nw: 'nw-resize', ne: 'ne-resize', sw: 'sw-resize', se: 'se-resize', move: 'move' }[d] || 'default');

  const onMouseDown = (e, mode) => {
    e.preventDefault();
    setDrag(mode);
    setStart({ clientX: e.clientX, clientY: e.clientY, rect: { ...rect } });
  };

  useEffect(() => {
    if (!drag) return undefined;
    const onMove = (e) => {
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      let next = { ...start.rect };
      const sdx = dx / dispScale;
      const sdy = dy / dispScale;
      if (drag === 'move') {
        next.x += sdx; next.y += sdy;
      } else if (drag === 'nw') { next.x += sdx; next.y += sdy; next.w -= sdx; next.h -= sdy; }
      else if (drag === 'ne') { next.y += sdy; next.w += sdx; next.h -= sdy; }
      else if (drag === 'sw') { next.x += sdx; next.w -= sdx; next.h += sdy; }
      else if (drag === 'se') { next.w += sdx; next.h += sdy; }
      onChange((c) => (c ? { ...c, rect: clamp(next) } : c));
    };
    const onUp = () => { setDrag(null); setStart(null); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [drag, start, dispScale]);

  const handleConfirm = async () => {
    const url = await cropImageToUrl(crop.src, rect, crop.natural);
    onCrop(url, crop.name);
  };

  const handles = [
    { d: 'nw', l: 0, t: 0 },
    { d: 'ne', l: rw - handleSize, t: 0 },
    { d: 'sw', l: 0, t: rh - handleSize },
    { d: 'se', l: rw - handleSize, t: rh - handleSize },
  ];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.stopPropagation()}>
      <div className="modal" style={{ width: 'min(700px, 92vw)', maxHeight: '90vh', overflow: 'auto' }}>
        <div className="modal-head">
          <h2>Crop picture</h2>
          <button type="button" onClick={onCancel} className="bare-icon"><span>×</span></button>
        </div>
        <div className="stack" style={{ gap: '12px' }}>
          <div style={{ ...containerStyle, position: 'relative', margin: '0 auto' }}>
            <img src={crop.src} alt="picture to crop" style={imageStyle} />
            <div
              style={{
                position: 'absolute', left: rx, top: ry, width: rw, height: rh,
                border: '2px solid rgba(139,125,255,.9)', background: 'rgba(139,125,255,.14)',
                pointerEvents: 'none', boxSizing: 'border-box',
              }}
            />
            {handles.map((h) => (
              <div
                key={h.d}
                style={{
                  position: 'absolute', left: h.l, top: h.t, width: handleSize, height: handleSize,
                  background: '#fff', border: '1px solid #9a8cff', borderRadius: '2px',
                  cursor: cursorFor(h.d), touchAction: 'none',
                }}
                onMouseDown={(e) => onMouseDown(e, h.d)}
              />
            ))}
            <div
              style={{
                position: 'absolute', left: rx, top: ry, width: rw, height: rh,
                cursor: cursorFor('move'), touchAction: 'none',
              }}
              onMouseDown={(e) => onMouseDown(e, 'move')}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '6px' }}>
            <button type="button" className="chip" onClick={onCancel}>Cancel</button>
            <button type="button" className="primary-btn" onClick={handleConfirm}>Crop & insert</button>
          </div>
        </div>
      </div>
    </div>
  );
}
export default function Dock({ setup, change, choose, preview, print, ruler, toggleRuler, addPage, showStyles, editor, canEdit, styles = [], onLink, onInsert, toast }) {
  useTick(editor);
  const [open, setOpen] = useState(null); // which card is open: 'style' | 'ink' | 'insert' | null
  const [imgUrl, setImgUrl] = useState('');
  const [painter, setPainter] = useState(null); // formatting picked up by the format painter
  const [crop, setCrop] = useState(null); // { src, name, img, rect: {x,y,w,h}, natural: {w,h}, scale }
  const wrap = useRef(null);
  const fileRef = useRef(null);
  const replacing = useRef(null);
  const [tab,setTab]=useState('Text');
  const [clipUrl,setClipUrl]=useState('');
  const clipFile=useRef(null);
  const row=useRef(null);
  const picture=editor?.isActive('image');
  const table=editor?.isActive('table');
  const context=picture||editor?.isActive('mediaClip')?'Media':table?'Table':'';
  const selectTab=name=>{setTab(name);setOpen(null);choose('');setPainter(null);};
  useEffect(()=>{
    if(context){setTab(context);setOpen(null);setPainter(null);}
    else setTab(current=>['Media','Table'].includes(current)?'Text':current);
  },[context]);
  useLayoutEffect(()=>{
    if(row.current)row.current.scrollLeft=0;
    wrap.current?.querySelector('.ribbon-tabs [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[tab,context]);
  useEffect(()=>{if(!canEdit){setPainter(null);setCrop(null);setOpen(null);}},[canEdit]);

  // Format painter: after picking up a look, the next text you select with the mouse gets it.
  useEffect(() => {
    if (!painter || !editor) return undefined;
    const dom = editor.view.dom;
    dom.classList.add('painting');
    const apply = () => {
      if (editor.state.selection.empty) return;
      let c = editor.chain().focus().unsetAllMarks();
      if (painter.bold) c = c.setBold();
      if (painter.italic) c = c.setItalic();
      if (painter.underline) c = c.setUnderline();
      if (painter.strike) c = c.setStrike();
      if (painter.sub) c = c.setSubscript();
      if (painter.sup) c = c.setSuperscript();
      if (painter.code) c = c.setCode();
      if (painter.color) c = c.setColor(painter.color);
      if (painter.fontFamily) c = c.setFontFamily(painter.fontFamily);
      if (painter.fontSize) c = c.setFontSize(painter.fontSize);
      if (painter.highlight) c = c.setHighlight({ color: painter.highlight });
      c.run();
      setPainter(null);
    };
    const esc = (e) => { if (e.key === 'Escape') setPainter(null); };
    dom.addEventListener('mouseup', apply);
    document.addEventListener('keydown', esc);
    return () => {
      dom.classList.remove('painting');
      dom.removeEventListener('mouseup', apply);
      document.removeEventListener('keydown', esc);
    };
  }, [painter, editor]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(null); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!editor) return null;
  const off = !canEdit;
  const chain = () => editor.chain().focus();
  const inList = editor.isActive('listItem') || editor.isActive('taskItem');
  const listStart = editor.getAttributes('orderedList').start || 1;
  const text = editor.getAttributes('textStyle');
  const para = editor.isActive('heading') ? editor.getAttributes('heading') : editor.getAttributes('paragraph');
  const familyValue = FONT_FAMILIES.find((f) => norm(f.css) === norm(text.fontFamily))?.css || '';
  const sizeNow = parseInt(text.fontSize, 10) || 0;

  const stepSize = (dir) => {
    const base = sizeNow || 16;
    const i = FONT_SIZES.findIndex((s) => s >= base);
    const next = FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, dir > 0 ? (FONT_SIZES[i] === base ? i + 1 : i) : (i <= 0 ? 0 : i - 1)))];
    chain().setFontSize(`${next}px`).run();
  };

  const indent = (dir) => {
    if (inList) {
      const type = editor.isActive('taskItem') ? 'taskItem' : 'listItem';
      if (dir > 0) chain().sinkListItem(type).run(); else chain().liftListItem(type).run();
    } else {
      chain().changeIndent(dir).run();
    }
  };

  const addImage = (src, alt = '') => {
    if (!crop) replacing.current=null;
    const safe = safeImageUrl(src);
    if (!safe) { toast?.('Use an address that starts with https:// or pick a file from your device.', 'warn'); return; }
    if (!editor.isEditable) return;
    if (replacing.current) {
      if (editor.state.selection.node !== replacing.current) {
        toast?.('The selected image changed. Please select it again.', 'warn');
        return;
      }
      chain().updateAttributes('image',{src:safe,alt,rotation:0,flipX:false,flipY:false}).run();
    } else chain().setImage({ src: safe, alt }).run();
    replacing.current=null;
    setOpen(null);
    setImgUrl('');
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await prepareCrop(file);
  };
  const prepareCrop = async (file) => {
    try {
      const src = file ? await fileToDataUrl(file) : replacing.current.attrs.src;
      const img = await new Promise((res, rej) => {
        const i = new window.Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('Could not open that picture.'));
        i.src = src;
      });
      const natural = { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
      const scale = Math.min(1, 600 / Math.max(natural.w, natural.h));
      setCrop({ src, name: !file ? replacing.current.attrs.alt || "" : file.name.replace(/\.[^.]+$/, ''), img, natural, scale,
        rect: { x: 0, y: 0, w: natural.w, h: natural.h } });
      setOpen(null);
    } catch (err) {
      toast?.(err.message, 'warn');
    }
  };

  const active=off?'Layout':tab;
  const action=(label,run,icon)=> <button key={label} type="button" className="cp ribbon-action" onMouseDown={keep} onClick={()=>{setOpen(null);run();}}>{icon}{label}</button>;
  const menu=(label,children)=> <Anchor id={label} open={open} setOpen={setOpen}
    button={(expanded,toggle)=><button type="button" className="cp ribbon-action" aria-expanded={expanded} onMouseDown={keep} onClick={toggle}>{label}<ChevronDown size={13}/></button>}>
    <div className="ribbon-menu">{children}</div>
  </Anchor>;
  const addClip=(kind,url)=>{
    if(editor.isDestroyed||!editor.isEditable)return;
    const src=mediaSource(kind,url);
    if(!src)return toast?.('Use a direct HTTPS media URL or a supported clip.','warn');
    if(editor.getHTML().length+src.length+150>DOCUMENT_LIMIT)return toast?.('This clip exceeds the document limit. Use an HTTPS link.','warn');
    chain().insertContent([{type:'mediaClip',attrs:{kind,src}},{type:'paragraph'}]).run();
    setClipUrl('');setOpen(null);
  };
  function loadClip(e){
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    if(file.size>600000)return toast?.('For clips over 600 KB use a direct HTTPS link.','warn');
    const reader=new FileReader();
    reader.onload=()=>addClip(file.type.split('/')[0],reader.result);
    reader.onerror=()=>toast?.('Cannot read this file.','warn');
    reader.readAsDataURL(file);
  }
  return (<div ref={wrap} className="ribbon">
    {!off && <nav className="ribbon-tabs" aria-label="Editor tools">
      {[['Text',Type],['Insert',Plus],['Media',ImageIcon],['Table',Table2],['Layout',PanelsTopLeft],['Themes',Palette]].map(([name,Icon])=>
        <button type="button" key={name} aria-pressed={active===name} onMouseDown={keep} onClick={()=>selectTab(name)}><Icon size={16}/>{name}</button>)}
    </nav>}
    <div className="dock-wrap">
      <div className="dock" ref={row} role="toolbar" aria-label={active+' tools'}>
        {!off &&         <div className="dk-group">
          <Key label="Undo (Ctrl+Z)" off={off || !editor.can().undo()} onClick={() => chain().undo().run()}><Undo2 size={16} /></Key>
          <Key label="Redo (Ctrl+Y)" off={off || !editor.can().redo()} onClick={() => chain().redo().run()}><Redo2 size={16} /></Key>
        </div>}
        {active==='Text' && <>
        <div className="dk-group">
          <Anchor
            id="style"
            open={open}
            setOpen={setOpen}
            side="left"
            button={(isOpen, toggle) => (
              <button type="button" className={`dk-style ${isOpen ? 'on' : ''}`} disabled={off} title="Text style" aria-label="Text style" aria-expanded={isOpen} onMouseDown={keep} onClick={toggle}>
                <Type size={15} /> <span>{blockLabel(editor, styles)}</span>
              </button>
            )}
          >
            <div className="card-label">Block</div>
            <div className="block-list">
              <button type="button" className={`blk ${blockLabel(editor, styles) === 'Body' ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().setParagraph().setDocStyle(null).run()}>Body text</button>
              <button type="button" className={`blk ${blockLabel(editor, styles) === 'Title' ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().setParagraph().setDocStyle('title').run()}>Title</button>
              <button type="button" className={`blk ${blockLabel(editor, styles) === 'Subtitle' ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().setParagraph().setDocStyle('subtitle').run()}>Subtitle</button>
              <button type="button" className={`blk ${blockLabel(editor, styles) === 'Caption' ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().setParagraph().setDocStyle('caption').run()}>Caption</button>
              {styles.map((st) => (
                <button key={st.id} type="button" className={`blk ${blockLabel(editor, styles) === st.name ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().setParagraph().setDocStyle(styleDocValue(st.id)).run()}>{st.name}</button>
              ))}
              {[1, 2, 3, 4, 5, 6].map((l) => (
                <button key={l} type="button" className={`blk h${l} ${editor.isActive('heading', { level: l }) ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().toggleHeading({ level: l }).run()}>Heading {l}</button>
              ))}
              <button type="button" className={`blk ${editor.isActive('blockquote') ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().toggleBlockquote().run()}>Quote</button>
              <button type="button" className={`blk mono ${editor.isActive('codeBlock') ? 'on' : ''}`} onMouseDown={keep} onClick={() => chain().toggleCodeBlock().run()}>Code block</button>
            </div>

            </Anchor>
        </div>
        <div className="dk-group">
          <Anchor id="Paragraph" open={open} setOpen={setOpen} button={(expanded,toggle)=><button className="cp ribbon-action" aria-expanded={expanded} onMouseDown={keep} onClick={toggle}>Paragraph <ChevronDown size={13}/></button>}>
            <div className="card-label">Alignment and spacing</div>
            <div className="card-row">
              {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]].map(([a, Icon]) => (
                <Key key={a} label={`Align ${a}`} on={editor.isActive({ textAlign: a })} onClick={() => chain().setTextAlign(a).run()}><Icon size={15} /></Key>
              ))}
              <span className="chip-sep" />
              <Key label="Decrease indent" onClick={() => indent(-1)}><IndentDecrease size={15} /></Key>
              <Key label="Increase indent" onClick={() => indent(1)}><IndentIncrease size={15} /></Key>
              <Key label="First-line indent" on={!!para.firstLine} onClick={() => chain().setFirstLine(!para.firstLine).run()}><span className="tb">¶→</span></Key>
              <Key label="Keep lines together (do not split this paragraph across printed pages)" on={!!para.keepTogether} onClick={() => chain().setKeepTogether(!para.keepTogether).run()}><span className="tb">Keep</span></Key>
              <Key label="Keep with next paragraph (print)" on={!!para.keepNext} onClick={() => chain().setKeepNext(!para.keepNext).run()}><span className="tb">+Next</span></Key>
              <Key label="Prevent page breaks inside paragraph" on={!!para.preventPageBreakInside} onClick={() => chain().setPreventPageBreakInside(!para.preventPageBreakInside).run()}><span className="tb">¶∥</span></Key>
              <Key label="Right-to-left text" on={para.dir === 'rtl'} onClick={() => chain().setDirection(para.dir === 'rtl' ? null : 'rtl').run()}><span className="tb">RTL</span></Key>
              <select aria-label="Line spacing" value={para.lineHeight || ''} onChange={(e) => chain().setLineHeight(e.target.value || null).run()}>
                <option value="">Spacing</option>
                {LINE_HEIGHTS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <span className="chip-sep" />
              <div className="inline-row">
                <span>Space before:</span>
                <select aria-label="Space before paragraph" value={para.marginTop || ''} onChange={(e) => chain().setMarginTop(e.target.value || null).run()}>
                  <option value="">Default</option>
                  <option value="4px">4px</option>
                  <option value="8px">8px</option>
                  <option value="12px">12px</option>
                  <option value="16px">16px</option>
                  <option value="20px">20px</option>
                </select>
              </div>
              <div className="inline-row">
                <span>Space after:</span>
                <select aria-label="Space after paragraph" value={para.marginBottom || ''} onChange={(e) => chain().setMarginBottom(e.target.value || null).run()}>
                  <option value="">Default</option>
                  <option value="4px">4px</option>
                  <option value="8px">8px</option>
                  <option value="12px">12px</option>
                  <option value="16px">16px</option>
                  <option value="20px">20px</option>
                </select>
              </div>
            </div>

          </Anchor>
        </div>

            <div className="dk-group font-controls">
              <select aria-label="Font" value={familyValue} onChange={(e) => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}>
                <option value="">Default font</option>
                {FONT_FAMILIES.map((f) => <option style={{fontFamily:f.css}} key={f.css} value={f.css}>{f.label}</option>)}
              </select>
              <button type="button" className="step" aria-label="Smaller text" onMouseDown={keep} onClick={() => stepSize(-1)}>−</button>
              <select aria-label="Font size" value={sizeNow || ''} onChange={(e) => (e.target.value ? chain().setFontSize(`${e.target.value}px`).run() : chain().unsetFontSize().run())}>
                <option value="">Auto</option>
                {FONT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" className="step" aria-label="Larger text" onMouseDown={keep} onClick={() => stepSize(1)}>+</button>
            </div>

        <div className="dk-group">
          <Key label="Bold (Ctrl+B)" on={editor.isActive('bold')} off={off} onClick={() => chain().toggleBold().run()}><Bold size={16} /></Key>
          <Key label="Italic (Ctrl+I)" on={editor.isActive('italic')} off={off} onClick={() => chain().toggleItalic().run()}><Italic size={16} /></Key>
          <Key label="Underline (Ctrl+U)" on={editor.isActive('underline')} off={off} onClick={() => chain().toggleUnderline().run()}><Underline size={16} /></Key>
          <Key label="Strikethrough" on={editor.isActive('strike')} off={off} onClick={() => chain().toggleStrike().run()}><Strikethrough size={16} /></Key>
          <Key
            label={painter ? 'Format painter is on: select text to apply (Esc cancels)' : 'Format painter: copy this look, then select text to apply it'}
            on={!!painter}
            off={off}
            onClick={() => setPainter(painter ? null : {
              bold: editor.isActive('bold'),
              italic: editor.isActive('italic'),
              underline: editor.isActive('underline'),
              strike: editor.isActive('strike'),
              sub: editor.isActive('subscript'),
              sup: editor.isActive('superscript'),
              code: editor.isActive('code'),
              color: text.color || null,
              fontFamily: text.fontFamily || null,
              fontSize: text.fontSize || null,
              highlight: editor.isActive('highlight') ? editor.getAttributes('highlight').color || MARKER[0] : null,
            })}
          ><Paintbrush size={16} /></Key>
          <Anchor
            id="ink"
            open={open}
            setOpen={setOpen}
            button={(isOpen, toggle) => (
              <Key label="Ink: colors and more marks" on={isOpen || !!text.color || editor.isActive('highlight')} off={off} onClick={toggle}><Palette size={16} /></Key>
            )}
          >
            <div className="card-label">Text color</div>
            <Swatches colors={INK} current={text.color} clearLabel="Default color" onPick={(c) => chain().setColor(c).run()} onClear={() => chain().unsetColor().run()} />
            <div className="card-label">Highlight</div>
            <Swatches
              colors={MARKER}
              current={editor.getAttributes('highlight').color}
              clearLabel="No highlight"
              onPick={(c) => chain().setHighlight({ color: c }).run()}
              onClear={() => chain().unsetHighlight().run()}
            />
            <div className="card-label">More</div>
            <div className="card-row">
              <Key label="Subscript" on={editor.isActive('subscript')} onClick={() => chain().toggleSubscript().run()}><Subscript size={15} /></Key>
              <Key label="Superscript" on={editor.isActive('superscript')} onClick={() => chain().toggleSuperscript().run()}><Superscript size={15} /></Key>
              <Key label="Inline code" on={editor.isActive('code')} onClick={() => chain().toggleCode().run()}><Code size={15} /></Key>
              <Key label="Clear formatting" onClick={() => chain().unsetAllMarks().run()}><Eraser size={15} /></Key>
            </div>
          </Anchor>
        </div>

        <div className="dk-group">
          <Key label="Bulleted list" on={editor.isActive('bulletList')} off={off} onClick={() => chain().toggleBulletList().run()}><List size={16} /></Key>
          <Key label="Numbered list" on={editor.isActive('orderedList')} off={off} onClick={() => chain().toggleOrderedList().run()}><ListOrdered size={16} /></Key>
          <Key label="Restart numbering at…" off={off || !editor.isActive('orderedList')} onClick={() => { const n = window.prompt('Start the numbered list at:', String(listStart)); const v = Math.max(1, parseInt(n, 10) || 1); if (!Number.isNaN(v)) chain().updateAttributes('orderedList', { start: v }).run(); }}><span className="tb">#{listStart}</span></Key>
          <Key label="Checklist" on={editor.isActive('taskList')} off={off} onClick={() => chain().toggleTaskList().run()}><ListChecks size={16} /></Key>
        </div>

        </>}
        {active==='Insert' && <>
          {action('Templates',()=>choose('Templates'),<LayoutTemplate size={16}/>)}
          {action('Link',onLink,<Link2 size={15}/>)}
          {action('Divider',()=>chain().setHorizontalRule().run())}
          {action('Equation',()=>onInsert('equation'))}
          {menu('References',<>
            {action('Bookmark',()=>onInsert('bookmark'))}
            {action('Table of contents',()=>insertOrUpdateToc(editor))}
            {action('Footnote',()=>onInsert('footnote'))}
            {action('Endnote',()=>onInsert('endnote'))}
            {action('Citation',()=>onInsert('citation'))}
            {action('References list',()=>onInsert('bibliography'))}
          </>)}
          {menu('Fields',<>
            {action('Date',()=>chain().insertContent(new Date().toLocaleDateString()).run())}
            {action('Time',()=>chain().insertContent(new Date().toLocaleTimeString()).run())}
          </>)}
          {menu('Symbols',<div className="symbols">{SYMBOLS.map(s=>action(s,()=>chain().insertContent(s).run()))}</div>)}
        </>}
        {active==='Media' && (picture ?
          <ImageChips editor={editor} replace={()=>{replacing.current=editor.state.selection.node;fileRef.current?.click();}}
            cropImage={()=>{replacing.current=editor.state.selection.node;prepareCrop(null);}}/>
          : <>
            {action('Photo',()=>{replacing.current=null;fileRef.current?.click();},<ImageIcon size={16}/>)}
            {menu('Image URL',<>
              <input className="chip-input" aria-label="Picture address" placeholder="https://… image" value={imgUrl} onChange={e=>setImgUrl(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')addImage(imgUrl)}}/>
              {action('Insert image',()=>addImage(imgUrl))}
            </>)}
            {menu('Video & audio',<>
              <small>MP4, WebM, Ogg, MP3, M4A or WAV · up to 600 KB per clip, subject to document space.</small>
              {action('Choose clip',()=>clipFile.current?.click(),<Video size={16}/>)}
              <small>For larger files, use a direct HTTPS link.</small>
              <input className="chip-input" aria-label="Media address" placeholder="https://…" value={clipUrl} onChange={e=>setClipUrl(e.target.value)}/>
              {action('Insert video',()=>addClip('video',clipUrl.trim()),<Video size={16}/>)}
              {action('Insert audio',()=>addClip('audio',clipUrl.trim()),<Music size={16}/>)}
            </>)}
            {action('Attachment',()=>onInsert('attachment'))}
            {menu('Banners',<Banners editor={editor} close={()=>setOpen(null)}/>)}
          </>)}
        {active==='Table' && (table?
          <TableTools editor={editor} Anchor={Anchor} open={open} setOpen={setOpen}/>
          : <>
            {menu('Insert table',<TableGrid onPick={(rows,cols)=>{chain().insertTable({rows,cols,withHeaderRow:true}).run();setOpen(null);}}/>)}
            {[
              ['Roadmap','#e7dfff',['Milestone','Owner','Due date']],
              ['Budget','#d5f2eb',['Item','Quantity','Cost','Total']],
              ['Comparison','#ffe3cb',['Feature','Option A','Option B']]
            ].map(([name,color,cols])=>action(name,()=>{
              const row='<tr>'+cols.map(()=>'<td><p></p></td>').join('')+'</tr>';
              chain().insertContent('<table><tbody><tr>'+cols.map(col=>'<th data-bg="'+color+'"><p>'+col+'</p></th>').join('')+'</tr>'+row.repeat(3)+'</tbody></table>').run();
            },<span className="table-sample" style={{backgroundColor:color}}/>))}
          </>)}
        {active==='Layout' && <>
          {action('Pages',()=>choose('Pages'),<Files size={15}/>)}
          {!off && <>
            {action('Add page',addPage,<Plus size={15}/>)}
            {action('Margins & setup',()=>onInsert('pageSetup'))}
            {menu('Page color',<div className="paper-palette">
              {[...PAGE_COLORS,{value:'#f4efff',label:'Lavender'},{value:'#ffe7df',label:'Peach'}].map(c=>
                <button key={c.label} aria-pressed={setup.pageColor===c.value} onClick={()=>{change({pageColor:c.value});setOpen(null);}}><i style={{background:c.value||'#fff'}}/>{c.label}</button>)}
            </div>)}
            {menu('Breaks',<>
              {action('Page break',()=>chain().insertPageBreak('page').run())}
              {action('Section break',()=>onInsert('section'))}
            </>)}
            {action('Page numbers',()=>onInsert('pageNumber'))}
          </>}
          <button className="cp ruler-toggle" aria-pressed={ruler} onClick={toggleRuler}>Ruler</button>
          {action('Print preview',preview)}
          {action('Print',print,<Printer size={15}/>)}
        </>}
        {active==='Themes' && <>
          {STYLE_PRESETS.map(({id,label,values})=>{
            const tint={classic:'#ffffff',modern:'#e9f1fb',compact:'#e8f5ec',manuscript:'#fbf5e6'}[id];
            return action(label,()=>change({...values,pageColor:tint}),<span className="theme-sample" style={{background:tint,fontFamily:values.bodyFont==='sans'?'sans-serif':'Georgia'}}>Aa</span>);
          })}
          {action('Typography & styles',showStyles)}
          {action('Reset theme',()=>change({bodyFont:'',bodySize:0,bodyLine:0,bodyGap:null,pageColor:''}))}
        </>}
      </div>
    </div>
    <input hidden ref={clipFile} type="file" accept="video/mp4,video/webm,video/ogg,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm" onChange={loadClip}/>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={onFile} />
      {crop && <CropDialog crop={crop} onChange={setCrop} onCrop={(url, name) => { addImage(url, name); setCrop(null); }} onCancel={() => setCrop(null)} />}
    </div>
  );
}
