// Page setup for a document: paper size, orientation, margins, columns, header / footer text,
// different first page, different odd / even pages, and a watermark.
//
// The settings are shared by everyone on the document (they live in a Yjs map, see usePageSetup.js).
// On screen they change the width, margins and columns of the page. When printing (or saving as PDF)
// they become CSS: @page size and margins, header and footer in the page margin boxes (with page
// numbers), a repeated watermark. Pure functions only, so it is tested in Node (pageSetup.test.mjs).

import { FONTS } from '../editing/viewPrefs.js';

export const SIZES = {
  a4: { label: 'A4', w: 210, h: 297 },
  a5: { label: 'A5', w: 148, h: 210 },
  a3: { label: 'A3', w: 297, h: 420 },
  letter: { label: 'Letter', w: 215.9, h: 279.4 },
  legal: { label: 'Legal', w: 215.9, h: 355.6 },
  b5: { label: 'B5 (ISO)', w: 176, h: 250 },
  executive: { label: 'Executive', w: 184.15, h: 266.7 },
  tabloid: { label: 'Tabloid', w: 279.4, h: 431.8 },
};

const sizeOrDefault = (id) => Object.hasOwn(SIZES, id) ? SIZES[id] : SIZES.a4;
export const pageSizeLabel = ({ label, w, h }) => `${label} (${w} × ${h} mm)`;

export const MARGIN_PRESETS = {
  normal: { top: 25, right: 25, bottom: 25, left: 25 },
  narrow: { top: 13, right: 13, bottom: 13, left: 13 },
  wide: { top: 25, right: 45, bottom: 25, left: 45 },
};

export const DEFAULT_SETUP = {
  size: 'a4',
  orientation: 'portrait',
  margins: { ...MARGIN_PRESETS.normal },
  columns: 1,
  columnGap: 10,
  header: '',
  footer: '',
  diffFirst: false,
  headerFirst: '',
  footerFirst: '',
  oddEven: false,
  headerEven: '',
  footerEven: '',
  watermark: '',
  // Document-wide look, shared by everyone. '' / 0 / null mean "use each person's own reading settings".
  pageColor: '',
  bodyFont: '',
  bodySize: 0,
  bodyLine: 0,
  bodyGap: null,
  customStyles: [],
};

// Light tints only: the page text stays dark.
export const PAGE_COLORS = [
  { value: '', label: 'Default' },
  { value: '#ffffff', label: 'White' },
  { value: '#fbf5e6', label: 'Cream' },
  { value: '#eceef3', label: 'Light gray' },
  { value: '#e9f1fb', label: 'Light blue' },
  { value: '#e8f5ec', label: 'Light green' },
];

export const BODY_SIZES = [14, 15, 16, 17, 18, 19, 20, 22, 24];
export const BODY_LINES = [1.15, 1.3, 1.5, 1.6, 1.75, 2];

// Ready-made default styles: one click sets the look of normal text for the whole document.
export const STYLE_PRESETS = [
  { id: 'classic', label: 'Classic', values: { bodyFont: 'serif', bodySize: 19, bodyLine: 1.75, bodyGap: null, pageColor: '' } },
  { id: 'modern', label: 'Modern', values: { bodyFont: 'sans', bodySize: 17, bodyLine: 1.6, bodyGap: null, pageColor: '' } },
  { id: 'compact', label: 'Compact', values: { bodyFont: 'sans', bodySize: 15, bodyLine: 1.3, bodyGap: 4, pageColor: '' } },
  { id: 'manuscript', label: 'Manuscript', values: { bodyFont: 'serif', bodySize: 20, bodyLine: 2, bodyGap: 0, pageColor: '#fbf5e6' } },
];

const hexLuma = (hex) => {
  const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, (c) => c + c).slice(1) : hex.slice(1);
  const n = parseInt(h, 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
/** A light #rgb / #rrggbb colour or ''. Dark colours are refused because the page text is dark. */
export function cleanPageColor(v) {
  const t = String(v ?? '').trim().toLowerCase();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(t) && hexLuma(t) >= 0.6 ? t : '';
}

const num = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : fallback;
};
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);

export function pageDims(s) {
  const size = sizeOrDefault(s.size);
  return s.orientation === 'landscape' ? { w: size.h, h: size.w } : { w: size.w, h: size.h };
}

// ---- Custom (named) styles ---------------------------------------------------------------------
// A style is a name plus a look. A paragraph uses it through data-doc-style="s-<id>". The styles live
// in the shared page setup, so everyone sees the same look. Every value is checked here because the
// result is written into a <style> element.
export const STYLE_LIMIT = 12;
export const STYLE_SIZES = [10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48];
export const STYLE_ALIGNS = ['', 'left', 'center', 'right', 'justify'];
export const styleDocValue = (id) => `s-${id}`;
export const styleIdOf = (docStyle) => (/^s-[a-z0-9]{1,8}$/.test(String(docStyle ?? '')) ? String(docStyle).slice(2) : null);

const optNum = (v, min, max) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
};

export function normalizeStyles(raw) {
  const out = [];
  const ids = new Set();
  const names = new Set();
  for (const r of Array.isArray(raw) ? raw : []) {
    if (out.length >= STYLE_LIMIT) break;
    if (!r || typeof r !== 'object') continue;
    const id = String(r.id ?? '').toLowerCase();
    const name = str(r.name, 30).trim();
    if (!/^[a-z0-9]{1,8}$/.test(id) || ids.has(id) || !name || names.has(name.toLowerCase())) continue;
    ids.add(id);
    names.add(name.toLowerCase());
    out.push({
      id,
      name,
      font: FONTS.some((f) => f.id === r.font) ? r.font : '',
      size: STYLE_SIZES.includes(Number(r.size)) ? Number(r.size) : 0,
      color: /^#[0-9a-f]{6}$/i.test(String(r.color ?? '').trim()) ? String(r.color).trim().toLowerCase() : '',
      bold: r.bold === true,
      italic: r.italic === true,
      align: STYLE_ALIGNS.includes(r.align) ? r.align : '',
      line: BODY_LINES.includes(Number(r.line)) ? Number(r.line) : 0,
      before: optNum(r.before, 0, 60),
      after: optNum(r.after, 0, 60),
    });
  }
  return out;
}

/** A fresh id that is not used yet. */
export function newStyleId(existing = []) {
  const used = new Set(existing.map((e) => e.id));
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8);
    if (/^[a-z0-9]{3,8}$/.test(id) && !used.has(id)) return id;
  }
}

/** CSS rules for the custom styles. `scope` prefixes the selector (".rich-content " on screen). */
export function customStyleCss(setup, { scope = '', unit = 'px' } = {}) {
  const k = unit === 'pt' ? 0.75 : 1;
  const len = (n) => `${Math.round(n * k * 10) / 10}${unit}`;
  return normalizeStyles(setup && setup.customStyles).map((st) => {
    const d = [];
    if (st.font) d.push(`font-family:${FONTS.find((f) => f.id === st.font).css}`);
    if (st.size) d.push(`font-size:${len(st.size)}`);
    if (st.color) d.push(`color:${st.color}`);
    if (st.bold) d.push('font-weight:700');
    if (st.italic) d.push('font-style:italic');
    if (st.align) d.push(`text-align:${st.align}`);
    if (st.line) d.push(`line-height:${st.line}`);
    if (st.before !== null) d.push(`margin-top:${len(st.before)}`);
    if (st.after !== null) d.push(`margin-bottom:${len(st.after)}`);
    return d.length ? `${scope}p[data-doc-style="${styleDocValue(st.id)}"]{${d.join(';')}}` : '';
  }).join('');
}

// ---- Section breaks ----------------------------------------------------------------------------
// A section break starts a new page and can change columns, orientation and margins for the text
// that follows it, up to the next section break. What it leaves empty comes from the page setup.
// The layout appears when printing or saving as PDF; on screen the break only shows a label.
export const SECTION_MARGINS = ['normal', 'narrow', 'wide'];

export function cleanSection(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    columns: [1, 2, 3].includes(Number(r.columns)) ? Number(r.columns) : 0,
    orientation: r.orientation === 'landscape' || r.orientation === 'portrait' ? r.orientation : '',
    margins: SECTION_MARGINS.includes(r.margins) ? r.margins : '',
  };
}

export function sectionLabel(raw) {
  const sec = cleanSection(raw);
  const parts = ['Section break (next page)'];
  if (sec.columns) parts.push(`${sec.columns} column${sec.columns > 1 ? 's' : ''}`);
  if (sec.orientation) parts.push(sec.orientation);
  if (sec.margins) parts.push(`${sec.margins} margins`);
  return parts.join(' · ');
}

const SECTION_HR = /<hr\b[^>]*\bdata-page-break="section"[^>]*>/gi;
const tagAttr = (tag, name) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : '';
};
const BALANCED = ['blockquote', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'th', 'div', 'pre'];
const isBalanced = (html) => BALANCED.every((t) => (html.match(new RegExp(`<${t}[\\s>]`, 'gi')) || []).length === (html.match(new RegExp(`</${t}>`, 'gi')) || []).length);

/** The HTML cut at its section breaks. sections[i] is the layout of parts[i]; the first is always {}. */
export function splitSections(html) {
  const src = String(html ?? '');
  const parts = [];
  const sections = [{}];
  const re = new RegExp(SECTION_HR.source, 'gi');
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    parts.push(src.slice(last, m.index));
    sections.push(cleanSection({ columns: tagAttr(m[0], 'data-columns'), orientation: tagAttr(m[0], 'data-orientation'), margins: tagAttr(m[0], 'data-margins') }));
    last = m.index + m[0].length;
  }
  parts.push(src.slice(last));
  // A break inside a list, table or quote cannot be cut cleanly: leave such a document in one piece.
  if (parts.length < 2 || !parts.every(isBalanced)) return { parts: [src], sections: [{}] };
  return { parts, sections };
}

/** CSS for a document cut into <section class="doc-section sN"> elements. */
export function sectionsCss(setup, sections) {
  const s = normalizeSetup(setup);
  let css = '.doc-section{display:block}.doc-section+.doc-section{break-before:page}';
  sections.forEach((raw, i) => {
    const sec = cleanSection(raw);
    const cols = sec.columns || s.columns;
    css += cols > 1 ? `.doc-section.s${i}{column-count:${cols};column-gap:${s.columnGap}mm}` : `.doc-section.s${i}{column-count:1}`;
    if (i > 0 && (sec.orientation || sec.margins)) {
      const size = sizeOrDefault(s.size);
      const landscape = (sec.orientation || s.orientation) === 'landscape';
      const m = sec.margins ? MARGIN_PRESETS[sec.margins] : s.margins;
      css += `@page p${i}{size:${landscape ? size.h : size.w}mm ${landscape ? size.w : size.h}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm}.doc-section.s${i}{page:p${i}}`;
    }
  });
  return css;
}

/** Anything (missing, old, hand-edited, hostile) in, a complete valid setup out. */
export function normalizeSetup(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const m = r.margins && typeof r.margins === 'object' ? r.margins : {};
  const s = {
    size: Object.hasOwn(SIZES, r.size) ? r.size : DEFAULT_SETUP.size,
    orientation: r.orientation === 'landscape' ? 'landscape' : 'portrait',
    margins: {
      top: num(m.top, 0, 60, 25),
      right: num(m.right, 0, 60, 25),
      bottom: num(m.bottom, 0, 60, 25),
      left: num(m.left, 0, 60, 25),
    },
    columns: [1, 2, 3].includes(Number(r.columns)) ? Number(r.columns) : 1,
    columnGap: num(r.columnGap, 3, 30, 10),
    header: str(r.header, 160),
    footer: str(r.footer, 160),
    diffFirst: r.diffFirst === true,
    headerFirst: str(r.headerFirst, 160),
    footerFirst: str(r.footerFirst, 160),
    oddEven: r.oddEven === true,
    headerEven: str(r.headerEven, 160),
    footerEven: str(r.footerEven, 160),
    watermark: str(r.watermark, 40).trim(),
    pageColor: cleanPageColor(r.pageColor),
    bodyFont: FONTS.some((f) => f.id === r.bodyFont) ? r.bodyFont : '',
    bodySize: BODY_SIZES.includes(Number(r.bodySize)) ? Number(r.bodySize) : 0,
    bodyLine: BODY_LINES.includes(Number(r.bodyLine)) ? Number(r.bodyLine) : 0,
    customStyles: normalizeStyles(r.customStyles),
    bodyGap: r.bodyGap !== null && r.bodyGap !== undefined && r.bodyGap !== '' && Number.isFinite(Number(r.bodyGap)) ? num(r.bodyGap, 0, 40, null) : null,
  };
  // Margins that leave no room for text are put back to normal.
  const { w, h } = pageDims(s);
  if (s.margins.left + s.margins.right > w - 60 || s.margins.top + s.margins.bottom > h - 60) {
    s.margins = { ...MARGIN_PRESETS.normal };
  }
  return s;
}

/** CSS variables for the page on screen. */
export function paperStyle(setup, zoom = 100) {
  const s = normalizeSetup(setup);
  const { w, h } = pageDims(s);
  const zoomPercent = num(zoom, 25, 400, 100) || 100;
  const scaledMm = (mm) => `${Math.round(mm * zoomPercent) / 100}mm`;
  const look = {};
  if (s.pageColor) look['--doc-page'] = s.pageColor;
  if (s.bodyFont) look['--doc-font'] = FONTS.find((f) => f.id === s.bodyFont).css;
  if (s.bodySize) look['--doc-size'] = `${Math.round(s.bodySize * zoomPercent) / 100}px`;
  if (s.bodyLine) look['--doc-lh'] = s.bodyLine;
  if (s.bodyGap !== null) { look['--doc-gap'] = `${s.bodyGap}px`; look['--doc-gap-top'] = '0px'; }
  return {
    ...look,
    '--paper-w': `${w}mm`,
    '--paper-h': `${h}mm`,
    '--paper-scaled-w': scaledMm(w),
    '--paper-scaled-h': scaledMm(h),
    '--paper-fit-h': `${Math.round(h / w * 100000) / 1000}cqw`,
    '--m-top': scaledMm(s.margins.top),
    '--m-right': scaledMm(s.margins.right),
    '--m-bottom': scaledMm(s.margins.bottom),
    '--m-left': scaledMm(s.margins.left),
    '--cols': s.columns,
    '--col-gap': scaledMm(s.columnGap),
  };
}

// "Left | Center | Right": one part is centred, two go left and right, three fill all places.
export function splitBand(text) {
  const parts = String(text ?? '').split('|').map((p) => p.trim()).slice(0, 3);
  if (!parts.some(Boolean)) return { left: '', center: '', right: '' };
  if (parts.length === 1) return { left: '', center: parts[0], right: '' };
  if (parts.length === 2) return { left: parts[0], center: '', right: parts[1] };
  return { left: parts[0], center: parts[1], right: parts[2] };
}

/** The text of a header or footer as shown on screen (the first page). */
export function previewBand(text, page = 1, pages = 1) {
  const fill = (t) => t.replace(/\{pages\}/g, String(pages)).replace(/\{page\}/g, String(page));
  const b = splitBand(text);
  return { left: fill(b.left), center: fill(b.center), right: fill(b.right) };
}

// A CSS string literal. "<" is escaped so text can never close the <style> element it is printed into.
const cssString = (t) => `"${String(t).replace(/[\\"]/g, '\\$&').replace(/</g, '\\3c ').replace(/[\u0000-\u001f\u007f]/g, ' ')}"`;

function contentValue(text) {
  if (!text) return '""';
  const out = [];
  for (const piece of String(text).split(/(\{pages\}|\{page\})/)) {
    if (piece === '{page}') out.push('counter(page)');
    else if (piece === '{pages}') out.push('counter(pages)');
    else if (piece) out.push(cssString(piece));
  }
  return out.length ? out.join(' ') : '""';
}

const BOX_STYLE = 'font-family:sans-serif;font-size:9pt;color:#666;';
function boxes(header, footer, { all = false } = {}) {
  let css = '';
  for (const [prefix, text] of [['top', header], ['bottom', footer]]) {
    const b = splitBand(text);
    for (const pos of ['left', 'center', 'right']) {
      if (b[pos] || all) css += `@${prefix}-${pos}{${BOX_STYLE}content:${contentValue(b[pos])};}`;
    }
  }
  return css;
}

/** Everything printing needs: paper, margins, header / footer, columns, watermark. */
export function printCss(setup) {
  const s = normalizeSetup(setup);
  const { w, h } = pageDims(s);
  const m = s.margins;
  let css = `@page{size:${w}mm ${h}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;${boxes(s.header, s.footer)}}`;
  css += `:root{--sheet-width:${w}mm;--page-edge-left:${m.left}mm}`;
  // Page selectors: :first beats :left / :right, so a different first page wins over odd / even.
  if (s.oddEven) css += `@page:left{${boxes(s.headerEven, s.footerEven, { all: true })}}`;
  if (s.diffFirst) css += `@page:first{${boxes(s.headerFirst, s.footerFirst, { all: true })}}`;
  if (s.pageColor) css += `:root{--page:${s.pageColor}}`;
  if (s.bodyFont) css += `:root{--font:${FONTS.find((f) => f.id === s.bodyFont).css.replace(/[<>{};"]/g, '')}}`;
  if (s.bodySize) css += `body{font-size:${Math.round(s.bodySize * 0.75 * 10) / 10}pt}`; // px on screen -> pt on paper
  if (s.bodyLine) css += `body{line-height:${s.bodyLine}}`;
  if (s.bodyGap !== null) css += `p{margin-top:0;margin-bottom:${s.bodyGap * 0.75}pt}`;
  css += customStyleCss(s, { unit: 'pt' });
  if (s.columns > 1) css += `.doc-body{column-count:${s.columns};column-gap:${s.columnGap}mm}`;
  if (s.watermark) {
    const size = Math.max(28, Math.min(120, Math.round(900 / Math.max(s.watermark.length, 6))));
    css += `body::before{content:${cssString(s.watermark)};position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-35deg);`
      + `font:700 ${size}px sans-serif;color:rgba(110,110,140,.16);white-space:nowrap;z-index:-1;pointer-events:none}`;
  }
  return css;
}
