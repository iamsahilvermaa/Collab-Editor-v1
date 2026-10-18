// Page setup for a document: paper size, orientation, margins, columns, header / footer text,
// different first page, different odd / even pages, and a watermark.
//
// The settings are shared by everyone on the document (they live in a Yjs map, see usePageSetup.js).
// On screen they change the width, margins and columns of the page. When printing (or saving as PDF)
// they become CSS: @page size and margins, header and footer in the page margin boxes (with page
// numbers), a repeated watermark. Pure functions only, so it is tested in Node (pageSetup.test.mjs).

export const SIZES = {
  a4: { label: 'A4', w: 210, h: 297 },
  a5: { label: 'A5', w: 148, h: 210 },
  a3: { label: 'A3', w: 297, h: 420 },
  letter: { label: 'Letter', w: 215.9, h: 279.4 },
  legal: { label: 'Legal', w: 215.9, h: 355.6 },
};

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
};

const num = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : fallback;
};
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);

export function pageDims(s) {
  const size = SIZES[s.size] || SIZES.a4;
  return s.orientation === 'landscape' ? { w: size.h, h: size.w } : { w: size.w, h: size.h };
}

/** Anything (missing, old, hand-edited, hostile) in, a complete valid setup out. */
export function normalizeSetup(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const m = r.margins && typeof r.margins === 'object' ? r.margins : {};
  const s = {
    size: SIZES[r.size] ? r.size : DEFAULT_SETUP.size,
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
  };
  // Margins that leave no room for text are put back to normal.
  const { w, h } = pageDims(s);
  if (s.margins.left + s.margins.right > w - 60 || s.margins.top + s.margins.bottom > h - 60) {
    s.margins = { ...MARGIN_PRESETS.normal };
  }
  return s;
}

/** CSS variables for the page on screen. */
export function paperStyle(setup) {
  const s = normalizeSetup(setup);
  const { w } = pageDims(s);
  return {
    '--paper-w': `${w}mm`,
    '--m-top': `${s.margins.top}mm`,
    '--m-right': `${s.margins.right}mm`,
    '--m-bottom': `${s.margins.bottom}mm`,
    '--m-left': `${s.margins.left}mm`,
    '--cols': s.columns,
    '--col-gap': `${s.columnGap}mm`,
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
  // Page selectors: :first beats :left / :right, so a different first page wins over odd / even.
  if (s.oddEven) css += `@page:left{${boxes(s.headerEven, s.footerEven, { all: true })}}`;
  if (s.diffFirst) css += `@page:first{${boxes(s.headerFirst, s.footerFirst, { all: true })}}`;
  if (s.columns > 1) css += `.doc-body{column-count:${s.columns};column-gap:${s.columnGap}mm}`;
  if (s.watermark) {
    const size = Math.max(28, Math.min(120, Math.round(900 / Math.max(s.watermark.length, 6))));
    css += `body::before{content:${cssString(s.watermark)};position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-35deg);`
      + `font:700 ${size}px sans-serif;color:rgba(110,110,140,.16);white-space:nowrap;z-index:-1;pointer-events:none}`;
  }
  return css;
}
