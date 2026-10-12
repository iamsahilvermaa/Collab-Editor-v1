// Reading preferences for the writing page: font, size, zoom, spacing, alignment, spell check.
// These only change how the page looks in THIS browser. They are not part of the
// shared document, so other people are not affected.
export const FONTS = [
  { id: 'serif', label: 'Serif', css: "'Newsreader', Georgia, 'Times New Roman', serif" },
  { id: 'sans', label: 'Sans', css: "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { id: 'mono', label: 'Mono', css: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace" },
];
export const SIZES = [14, 16, 18, 19, 20, 22, 24, 28];
export const ZOOMS = [50, 75, 90, 100, 110, 125, 150, 175, 200];
export const LINE_HEIGHTS = [1.15, 1.5, 1.75, 2, 2.5];
export const ALIGNS = ['left', 'center', 'right', 'justify'];
export const DIRS = ['ltr', 'rtl'];

const KEY = 'collab.view';
const DEFAULTS = { font: 'serif', size: 19, zoom: 100, lh: 1.75, align: 'left', spell: true, dir: 'ltr' };

export function loadView() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      font: FONTS.some((f) => f.id === s.font) ? s.font : DEFAULTS.font,
      size: SIZES.includes(s.size) ? s.size : DEFAULTS.size,
      zoom: ZOOMS.includes(s.zoom) ? s.zoom : DEFAULTS.zoom,
      lh: LINE_HEIGHTS.includes(s.lh) ? s.lh : DEFAULTS.lh,
      align: ALIGNS.includes(s.align) ? s.align : DEFAULTS.align,
      spell: typeof s.spell === 'boolean' ? s.spell : DEFAULTS.spell,
      dir: DIRS.includes(s.dir) ? s.dir : DEFAULTS.dir,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveView(view) {
  try { localStorage.setItem(KEY, JSON.stringify(view)); } catch { /* ignore */ }
}

// CSS variables read by .surface and .mirror (see styles.css).
export function viewStyle(view) {
  const font = FONTS.find((f) => f.id === view.font) || FONTS[0];
  return {
    '--doc-font': font.css,
    '--doc-size': `${Math.round(view.size * view.zoom) / 100}px`,
    '--doc-lh': view.lh,
    '--doc-align': view.align,
    '--doc-dir': view.dir || 'ltr',
  };
}
