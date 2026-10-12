import { useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Calendar, CheckSquare, Clipboard, Clock, Code,
  Copy, Eraser, Highlighter, ImageIcon, IndentIcon, Italic, LinkIcon, ListBullets, ListNumbers, Minus, OutdentIcon,
  Outline, Paint, Plus, Printer, Quote, Redo, Replace, Rtl, Rule, Scissors, Search, SelectAll, SortAZ, SortZA,
  Spaces, Strike, TableIcon, Underline, Undo, Unlink,
} from './Icons.jsx';
import { ALIGNS, FONTS, LINE_HEIGHTS, SIZES, ZOOMS } from '../editing/viewPrefs.js';

// Word-style ribbon with four tabs. It only reports what the user clicked (onAction) or
// changed (onView); Editor.jsx decides what to do. Buttons never take focus away from the
// text box, so the selection stays where it was.
const keepFocus = (e) => e.preventDefault();
const SYMBOLS = ['©', '®', '™', '°', '•', '–', '—', '…', '→', '←', '↑', '↓', '✓', '✗', '±', '×', '÷', '≠', '≤', '≥', '€', '£', '¥', '§', '¶', '½', '¼', '¾'];
const TABS = [['home', 'Home'], ['insert', 'Insert'], ['edit', 'Edit'], ['view', 'View']];
const ALIGN_ICON = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };

function Btn({ name, arg, label, shortcut, onAction, disabled, active, children }) {
  return (
    <button
      type="button"
      className={`tb-btn ${active ? 'on' : ''}`}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : !!active}
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={() => onAction(name, arg)}
    >
      {children}
    </button>
  );
}

export default function Toolbar({ canEdit, heading, view, canUndo, canRedo, painter, onAction, onView }) {
  const [tab, setTab] = useState('home');
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const off = !canEdit;
  const common = { onAction, disabled: off };
  const zi = ZOOMS.indexOf(view.zoom);

  return (
    <div className="ribbon">
      <div className="tb-tabs" role="tablist" aria-label="Toolbar sections">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`tb-tab ${tab === id ? 'on' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="toolbar" role="toolbar" aria-label={`${TABS.find((t) => t[0] === tab)[1]} tools`}>
        {tab === 'home' && (
          <>
            <div className="tb-group">
              <Btn onAction={onAction} disabled={off || !canUndo} name="undo" label="Undo" shortcut={`${mod}+Z`}><Undo /></Btn>
              <Btn onAction={onAction} disabled={off || !canRedo} name="redo" label="Redo" shortcut={`${mod}+Y`}><Redo /></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="cut" label="Cut" shortcut={`${mod}+X`}><Scissors /></Btn>
              <Btn onAction={onAction} name="copy" label="Copy" shortcut={`${mod}+C`}><Copy /></Btn>
              <Btn {...common} name="paste" label="Paste" shortcut={`${mod}+V`}><Clipboard /></Btn>
            </div>
            <div className="tb-group">
              <select
                className="tb-select tb-style"
                aria-label="Paragraph style"
                title={`Paragraph style (${mod}+Alt+0 to 6)`}
                value={heading}
                disabled={off}
                onChange={(e) => {
                  const v = e.target.value;
                  onAction(v === 'title' ? 'docTitle' : v === 'subtitle' ? 'subtitle' : `h${v}`);
                }}
              >
                <option value={0}>Normal text</option>
                <option value="title">Title</option>
                <option value="subtitle">Subtitle</option>
                <option value={1}>Heading 1</option>
                <option value={2}>Heading 2</option>
                <option value={3}>Heading 3</option>
                <option value={4}>Heading 4</option>
                <option value={5}>Heading 5</option>
                <option value={6}>Heading 6</option>
              </select>
            </div>
            <div className="tb-group">
              <Btn {...common} name="bold" label="Bold" shortcut={`${mod}+B`}><Bold /></Btn>
              <Btn {...common} name="italic" label="Italic" shortcut={`${mod}+I`}><Italic /></Btn>
              <Btn {...common} name="underline" label="Underline" shortcut={`${mod}+U`}><Underline /></Btn>
              <Btn {...common} name="strike" label="Strikethrough"><Strike /></Btn>
              <Btn {...common} name="highlight" label="Highlight"><Highlighter /></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="superscript" label="Superscript"><span className="tb-text">x<sup>2</sup></span></Btn>
              <Btn {...common} name="subscript" label="Subscript"><span className="tb-text">x<sub>2</sub></span></Btn>
              <Btn {...common} name="code" label="Code"><Code /></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="bullets" label="Bulleted list"><ListBullets /></Btn>
              <Btn {...common} name="numbers" label="Numbered list"><ListNumbers /></Btn>
              <Btn {...common} name="checklist" label="Checklist"><CheckSquare /></Btn>
              <Btn {...common} name="quote" label="Quote"><Quote /></Btn>
              <Btn {...common} name="outdent" label="Decrease indent"><OutdentIcon /></Btn>
              <Btn {...common} name="indent" label="Increase indent"><IndentIcon /></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="painter" label="Format painter" active={!!painter}><Paint /></Btn>
              <Btn {...common} name="clear" label="Clear formatting"><Eraser /></Btn>
            </div>
          </>
        )}

        {tab === 'insert' && (
          <>
            <div className="tb-group">
              <Btn {...common} name="link" label="Insert link" shortcut={`${mod}+K`}><LinkIcon /></Btn>
              <Btn {...common} name="unlink" label="Remove link"><Unlink /></Btn>
              <Btn {...common} name="image" label="Insert image"><ImageIcon /></Btn>
              <Btn {...common} name="table" label="Insert table"><TableIcon /></Btn>
              <Btn {...common} name="rule" label="Horizontal line"><Rule /></Btn>
              <Btn {...common} name="codeblock" label="Code block"><Code /></Btn>
              <Btn {...common} name="toc" label="Insert table of contents"><Outline /></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="date" label="Insert today's date"><Calendar /></Btn>
              <Btn {...common} name="time" label="Insert current time"><Clock /></Btn>
            </div>
            <div className="tb-group">
              <select
                className="tb-select"
                aria-label="Insert symbol"
                title="Insert symbol"
                value=""
                disabled={off}
                onChange={(e) => e.target.value && onAction('symbol', e.target.value)}
              >
                <option value="">Symbol…</option>
                {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </>
        )}

        {tab === 'edit' && (
          <>
            <div className="tb-group">
              <Btn onAction={onAction} name="find" label="Find" shortcut={`${mod}+F`}><Search /></Btn>
              <Btn onAction={onAction} name="replace" label="Find and replace" shortcut={`${mod}+H`}><Replace /></Btn>
              <Btn onAction={onAction} name="selectAll" label="Select all" shortcut={`${mod}+A`}><SelectAll /></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="upper" label="UPPERCASE"><span className="tb-text">AA</span></Btn>
              <Btn {...common} name="lower" label="lowercase"><span className="tb-text">aa</span></Btn>
              <Btn {...common} name="title" label="Capitalize Each Word"><span className="tb-text">Aa</span></Btn>
              <Btn {...common} name="sentence" label="Sentence case"><span className="tb-text">A.</span></Btn>
              <Btn {...common} name="toggleCase" label="tOGGLE cASE"><span className="tb-text">aA</span></Btn>
            </div>
            <div className="tb-group">
              <Btn {...common} name="sortAsc" label="Sort lines A to Z (selection, or whole document)"><SortAZ /></Btn>
              <Btn {...common} name="sortDesc" label="Sort lines Z to A (selection, or whole document)"><SortZA /></Btn>
              <Btn {...common} name="spaces" label="Remove extra spaces (selection, or whole document)"><Spaces /></Btn>
            </div>
          </>
        )}

        {tab === 'view' && (
          <>
            <div className="tb-group">
              <select className="tb-select" aria-label="Font" title="Font (only for you)" value={view.font} onChange={(e) => onView({ font: e.target.value })}>
                {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              <select className="tb-select tb-size" aria-label="Font size" title="Font size (only for you)" value={view.size} onChange={(e) => onView({ size: Number(e.target.value) })}>
                {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="tb-group">
              <Btn onAction={() => onView({ zoom: ZOOMS[Math.max(0, zi - 1)] })} disabled={zi <= 0} name="zoomOut" label="Zoom out"><Minus /></Btn>
              <span className="tb-zoom" aria-live="polite">{view.zoom}%</span>
              <Btn onAction={() => onView({ zoom: ZOOMS[Math.min(ZOOMS.length - 1, zi + 1)] })} disabled={zi >= ZOOMS.length - 1} name="zoomIn" label="Zoom in"><Plus /></Btn>
            </div>
            <div className="tb-group">
              <select className="tb-select tb-size" aria-label="Line spacing" title="Line spacing (only for you)" value={view.lh} onChange={(e) => onView({ lh: Number(e.target.value) })}>
                {LINE_HEIGHTS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="tb-group">
              {ALIGNS.map((a) => {
                const Icon = ALIGN_ICON[a];
                return (
                  <Btn key={a} onAction={() => onView({ align: a })} name={`align-${a}`} label={`Align ${a} (only for you)`} active={view.align === a}><Icon /></Btn>
                );
              })}
            </div>
            <div className="tb-group">
              <Btn onAction={() => onView({ dir: view.dir === 'rtl' ? 'ltr' : 'rtl' })} name="rtl" label={`Text direction: ${view.dir === 'rtl' ? 'right to left' : 'left to right'}`} active={view.dir === 'rtl'}>
                <Rtl />
              </Btn>
              <Btn onAction={() => onView({ spell: !view.spell })} name="spell" label={`Spell check: ${view.spell ? 'on' : 'off'}`} active={view.spell}>
                <span className="tb-text">ABC</span>
              </Btn>
              <Btn onAction={onAction} name="print" label="Print"><Printer /></Btn>
            </div>
            <div className="tb-group">
              <span className="tb-note" title="This editor is a flowing web document: one continuous page, not a paginated Word layout.">Flowing web doc</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

