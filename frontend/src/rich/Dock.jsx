import { useEffect, useReducer, useRef, useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Code, Eraser, Highlighter, IndentDecrease, IndentIncrease,
  Image as ImageIcon, Italic, Link2, List, ListChecks, ListOrdered, Paintbrush, Palette, Plus, Quote, Redo2, Search, Strikethrough,
  Subscript, Superscript, Trash2, Type, Underline, Undo2,
} from 'lucide-react';
import { safeImageUrl } from '../editing/format.js';
import { makeSlugger } from '../editing/textutil.js';
import { PAGE_COLORS, styleDocValue, styleIdOf } from './pageSetup.js';

// The Dock: a floating pill at the bottom of the page instead of a ribbon across the top.
//   left   -> undo / redo
//   centre -> text style (opens a card), bold / italic / underline / strike, ink (colours and
//             more marks), lists
//   right  -> "+" insert card (table size picker, picture, link, symbols)
// Above it, a small chip bar appears only when it is useful: table tools while the caret is in a
// table, picture tools while a picture is selected. Selecting text also shows a tiny bubble.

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
const BORDER = ['#b9bbcb', '#1b1c25', '#c0392b', '#2b6cb0', '#2f855a', '#6b46c1'];
const CELL = ['#f1f1f6', '#fff0a0', '#ffd6d6', '#d9f2d9', '#d3e8ff', '#e9dcff'];
const SYMBOLS = ['©', '®', '™', '°', '•', '–', '—', '…', '→', '←', '↑', '↓', '✓', '✗', '±', '×', '÷', '≠', '≤', '≥', '€', '£', '¥', '§', '¶', '½', '¼', '¾'];
const SIZES = ['25%', '50%', '75%', '100%'];
const ALIGNS = [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['wrapLeft', 'Wrap L'], ['wrapRight', 'Wrap R']];

const norm = (s) => String(s || '').replace(/["'\s]/g, '').toLowerCase();

// Re-render whenever the document or selection changes, so buttons show the right state.
function useTick(editor) {
  const [, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    if (!editor) return undefined;
    let frame = 0;
    const onChange = () => { // at most one re-render per animation frame, however fast you type
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; bump(); });
    };
    editor.on('transaction', onChange);
    return () => { editor.off('transaction', onChange); if (frame) cancelAnimationFrame(frame); };
  }, [editor]);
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

// Anchored card that opens above its button.
function Anchor({ id, open, setOpen, side = 'center', button, children }) {
  return (
    <div className={`dk-anchor ${side}`}>
      {button(open === id, () => setOpen(open === id ? null : id))}
      {open === id && <div className={`dk-card ${side}`} role="dialog">{children}</div>}
    </div>
  );
}

// ---- Table and picture chips ----------------------------------------------------------------------
function TableChips({ editor }) {
  const run = (fn) => () => fn(editor.chain().focus()).run();
  const cellColor = editor.getAttributes('tableCell').backgroundColor || editor.getAttributes('tableHeader').backgroundColor;
  const borderColor = editor.getAttributes('tableCell').borderColor || editor.getAttributes('tableHeader').borderColor;
  return (
    <div className="chips" role="toolbar" aria-label="Table tools">
      <span className="chip-title">Table</span>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.addRowBefore())}>Row above</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.addRowAfter())}>Row below</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.addColumnBefore())}>Col left</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.addColumnAfter())}>Col right</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.mergeCells())}>Merge</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.splitCell())}>Split</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.toggleHeaderRow())}>Header row</button>
      <span className="chip-sep" />
      <Swatches
        colors={CELL}
        current={cellColor}
        clearLabel="No cell color"
        onPick={(c) => editor.chain().focus().setCellAttribute('backgroundColor', c).run()}
        onClear={() => editor.chain().focus().setCellAttribute('backgroundColor', null).run()}
      />
      <span className="chip-sep" />
      <span className="chip-title">Border</span>
      <Swatches
        colors={BORDER}
        current={borderColor}
        clearLabel="Default border"
        onPick={(c) => editor.chain().focus().setCellAttribute('borderColor', c).run()}
        onClear={() => editor.chain().focus().setCellAttribute('borderColor', null).run()}
      />
      <button type="button" className="cp" onMouseDown={keep} onClick={() => editor.chain().focus().setCellAttribute('borderColor', 'transparent').run()}>No border</button>
      <span className="chip-sep" />
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.deleteRow())}>Delete row</button>
      <button type="button" className="cp" onMouseDown={keep} onClick={run((c) => c.deleteColumn())}>Delete col</button>
      <button type="button" className="cp danger" onMouseDown={keep} onClick={run((c) => c.deleteTable())}><Trash2 size={13} /> Table</button>
    </div>
  );
}

function ImageChips({ editor }) {
  const attrs = editor.getAttributes('image');
  const set = (patch) => editor.chain().focus().updateAttributes('image', patch).run();
  return (
    <div className="chips" role="toolbar" aria-label="Picture tools">
      <span className="chip-title">Picture</span>
      {SIZES.map((w) => (
        <button key={w} type="button" className={`cp ${attrs.width === w ? 'on' : ''}`} onMouseDown={keep} onClick={() => set({ width: w })}>{w}</button>
      ))}
      <span className="chip-sep" />
      {ALIGNS.map(([id, label]) => (
        <button key={id} type="button" className={`cp ${attrs.align === id ? 'on' : ''}`} onMouseDown={keep} onClick={() => set({ align: id })}>{label}</button>
      ))}
      <span className="chip-sep" />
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
export function SelectionBubble({ editor, onLink }) {
  useTick(editor);
  return (
    <div className="bubble" role="toolbar" aria-label="Quick format">
      <Key label="Bold" on={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={15} /></Key>
      <Key label="Italic" on={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={15} /></Key>
      <Key label="Underline" on={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline size={15} /></Key>
      <Key label="Highlight" on={editor.isActive('highlight')} onClick={() => editor.chain().focus().toggleHighlight({ color: MARKER[0] }).run()}><Highlighter size={15} /></Key>
      <Key label="Link" on={editor.isActive('link')} onClick={onLink}><Link2 size={15} /></Key>
    </div>
  );
}

// ---- The Dock -------------------------------------------------------------------------------------
export default function Dock({ editor, canEdit, styles = [], pageColor = '', onPage, onLink, onInsert, onAddComment, toast }) {
  useTick(editor);
  const [open, setOpen] = useState(null); // which card is open: 'style' | 'ink' | 'insert' | null
  const [imgUrl, setImgUrl] = useState('');
  const [painter, setPainter] = useState(null); // formatting picked up by the format painter
  const [crop, setCrop] = useState(null); // { src, name, img, rect: {x,y,w,h}, natural: {w,h}, scale }
  const wrap = useRef(null);
  const fileRef = useRef(null);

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
    const safe = safeImageUrl(src);
    if (!safe) { toast?.('Use an address that starts with https:// or pick a file from your device.', 'warn'); return; }
    chain().setImage({ src: safe, alt }).run();
    setOpen(null);
    setImgUrl('');
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const src = await fileToDataUrl(file);
      const img = await new Promise((res, rej) => {
        const i = new window.Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('Could not open that picture.'));
        i.src = src;
      });
      const natural = { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
      const scale = Math.min(1, 600 / Math.max(natural.w, natural.h));
      setCrop({ src, name: file.name.replace(/\.[^.]+$/, ''), img, natural, scale,
        rect: { x: 0, y: 0, w: natural.w, h: natural.h } });
      setOpen(null);
    } catch (err) {
      toast?.(err.message, 'warn');
    }
  };

  const inTable = editor.isActive('table');
  const onImage = editor.isActive('image');

  return (
    <div className={`dock-wrap ${off ? 'is-off' : ''}`} ref={wrap}>
      {!off && inTable && <TableChips editor={editor} />}
      {!off && onImage && <ImageChips editor={editor} />}

      <div className="dock" role="toolbar" aria-label="Formatting dock">
        <div className="dk-group">
          <Key label="Undo (Ctrl+Z)" off={off || !editor.can().undo()} onClick={() => chain().undo().run()}><Undo2 size={16} /></Key>
          <Key label="Redo (Ctrl+Y)" off={off || !editor.can().redo()} onClick={() => chain().redo().run()}><Redo2 size={16} /></Key>
        </div>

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

            <div className="card-label">Font</div>
            <div className="card-row">
              <select aria-label="Font" value={familyValue} onChange={(e) => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}>
                <option value="">Default font</option>
                {FONT_FAMILIES.map((f) => <option key={f.css} value={f.css}>{f.label}</option>)}
              </select>
              <button type="button" className="step" aria-label="Smaller text" onMouseDown={keep} onClick={() => stepSize(-1)}>−</button>
              <select aria-label="Font size" value={sizeNow || ''} onChange={(e) => (e.target.value ? chain().setFontSize(`${e.target.value}px`).run() : chain().unsetFontSize().run())}>
                <option value="">Auto</option>
                {FONT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button type="button" className="step" aria-label="Larger text" onMouseDown={keep} onClick={() => stepSize(1)}>+</button>
            </div>

            <div className="card-label">Paragraph</div>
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

            <div className="card-label">Page color (whole document)</div>
            <div className="swatches">
              {PAGE_COLORS.map((p) => (
                <button key={p.value || 'default'} type="button" className={`swatch ${pageColor === p.value ? 'on' : ''}`} style={{ background: p.value || '#ffffff' }} title={p.label} aria-label={`${p.label} page`} onMouseDown={keep} onClick={() => onPage(p.value)} />
              ))}
            </div>
            <button type="button" className="cp" onMouseDown={keep} onClick={() => window.print()}>
              <Search size={14} /> Print preview
            </button>
          </Anchor>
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
              <Key label="Code block" on={editor.isActive('codeBlock')} onClick={() => chain().toggleCodeBlock().run()}><Code size={15} /></Key>
              <Key label="Clear formatting" onClick={() => chain().unsetAllMarks().run()}><Eraser size={15} /></Key>
              <Key label="Comment" onClick={onAddComment}><span className="tb">!</span></Key>
            </div>
          </Anchor>
        </div>

        <div className="dk-group">
          <Key label="Bulleted list" on={editor.isActive('bulletList')} off={off} onClick={() => chain().toggleBulletList().run()}><List size={16} /></Key>
          <Key label="Numbered list" on={editor.isActive('orderedList')} off={off} onClick={() => chain().toggleOrderedList().run()}><ListOrdered size={16} /></Key>
          <Key label="Restart numbering at…" off={off || !editor.isActive('orderedList')} onClick={() => { const n = window.prompt('Start the numbered list at:', String(listStart)); const v = Math.max(1, parseInt(n, 10) || 1); if (!Number.isNaN(v)) chain().updateAttributes('orderedList', { start: v }).run(); }}><span className="tb">#{listStart}</span></Key>
          <Key label="Checklist" on={editor.isActive('taskList')} off={off} onClick={() => chain().toggleTaskList().run()}><ListChecks size={16} /></Key>
        </div>

        <div className="dk-group">
          <Anchor
            id="insert"
            open={open}
            setOpen={setOpen}
            side="right"
            button={(isOpen, toggle) => (
              <button type="button" className={`dk-plus ${isOpen ? 'on' : ''}`} disabled={off} title="Insert" aria-label="Insert" aria-expanded={isOpen} onMouseDown={keep} onClick={toggle}>
                <Plus size={17} /> <span>Insert</span>
              </button>
            )}
          >
            <div className="card-label">Table</div>
            <TableGrid onPick={(r, c) => { chain().insertTable({ rows: r, cols: c, withHeaderRow: true }).run(); setOpen(null); }} />

            <div className="card-label">Picture</div>
            <div className="card-row">
              <button type="button" className="cp" onMouseDown={keep} onClick={() => fileRef.current?.click()}><ImageIcon size={14} /> From this device</button>
            </div>
            <div className="card-row">
              <input
                className="chip-input grow"
                aria-label="Picture address"
                placeholder="https://… picture address"
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addImage(imgUrl); } }}
              />
              <button type="button" className="cp" disabled={!imgUrl.trim()} onMouseDown={keep} onClick={() => addImage(imgUrl)}>Add</button>
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={onFile} />

            <div className="card-label">Other</div>
            <div className="card-row wrap">
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onLink(); }}><Link2 size={14} /> Link</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('bookmark'); }}>Bookmark</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { const updated = insertOrUpdateToc(editor); setOpen(null); toast?.(updated ? 'Table of contents updated.' : 'Table of contents inserted.', 'ok'); }}>Contents</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { chain().setHorizontalRule().run(); setOpen(null); }}>Divider</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { chain().toggleBlockquote().run(); setOpen(null); }}><Quote size={14} /> Quote</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => chain().insertContent(new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })).run()}>Date</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => chain().insertContent(new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })).run()}>Time</button>
            </div>

            <div className="card-label">Page layout and references</div>
            <div className="card-row wrap">
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { chain().insertPageBreak('page').run(); setOpen(null); }}>Page break</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('section'); }}>{editor.isActive('pageBreak') && editor.getAttributes('pageBreak').kind === 'section' ? 'Section settings…' : 'Section break…'}</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('footnote'); }}>Footnote</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('endnote'); }}>Endnote</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('citation'); }}>Citation</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('bibliography'); }}>References list</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('equation'); }}>Equation</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('attachment'); }}>Attachment</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('pageNumber'); }}>Page numbers</button>
              <button type="button" className="cp" onMouseDown={keep} onClick={() => { setOpen(null); onInsert?.('pageSetup'); }}>Page setup…</button>
            </div>

            <div className="card-label">Symbols</div>
            <div className="symbols">
              {SYMBOLS.map((s) => <button key={s} type="button" onMouseDown={keep} onClick={() => chain().insertContent(s).run()}>{s}</button>)}
            </div>
          </Anchor>
        </div>
      </div>
      {crop && <CropDialog crop={crop} onChange={setCrop} onCrop={(url, name) => { addImage(url, name); setCrop(null); }} onCancel={() => setCrop(null)} />}
    </div>
  );
}
