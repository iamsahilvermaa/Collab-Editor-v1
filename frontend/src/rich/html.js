import {mediaSource} from './media.js';
// Helpers between the stored text and the rich editor.
// The shared document text is now HTML produced by the editor. Documents written before that are
// Markdown; they are converted the first time they are opened (nothing is saved until you edit).
import { safeHref, safeImageUrl } from '../editing/format.js';
import { renderMarkdown } from '../editing/render.js';

// Editor output starts with a block tag; the old toolbar's Markdown never starts with one of these
// (its images end in " />", the editor's end in ">").
export const looksLikeHtml = (t) => /^\s*<(?:p|h[1-6]|ul|ol|table|blockquote|pre|hr|video|audio)[\s>/]|^\s*<img\b[^>]*[^/]>/i.test(String(t ?? ''));

export function toEditorHtml(value) {
  const v = String(value ?? '');
  if (!v.trim()) return '<p></p>';
  return looksLikeHtml(v) ? v : renderMarkdown(v, { editor: true });
}

// Allow-list sanitiser for HTML that comes from other people or from old versions. Only the tags
// and attributes the editor itself produces survive; everything else is unwrapped or dropped, and
// links / picture addresses / inline styles are re-checked. (The editor's own schema filters again.)
const KEEP = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike', 'code', 'pre',
  'blockquote', 'hr', 'br', 'a', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col', 'mark', 'sub', 'sup', 'span', 'div', 'label', 'input']);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'link', 'meta', 'form', 'base', 'noscript', 'template', 'textarea', 'select', 'button', 'title', 'head']);
const PLAIN_ATTRS = new Set(['dir', 'data-type', 'data-checked', 'data-indent', 'data-bg', 'data-border', 'data-first-line', 'data-doc-style', 'data-page-break', 'data-footnote', 'data-endnote', 'data-equation', 'data-cite', 'data-year', 'data-ctitle', 'data-source',
  'data-keep-together', 'data-keep-next', 'data-indent-right', 'data-border-width', 'data-padding', 'data-border-style', 'data-height', 'data-vertical-align', 'data-edges', 'data-placement','data-flip-x','data-flip-y','data-rotation', 'data-radius', 'data-framed', 'start', 'data-width', 'data-align', 'title', 'colspan', 'rowspan', 'colwidth',
  'data-columns', 'data-orientation', 'data-margins', 'data-attachment', 'data-attach-name', 'data-attach-size', 'data-attach-type', 'data-attach-src', 'id', 'data-bookmark']);
const STYLE_OK = new Set(['color', 'background-color', 'border-color', 'border-width', 'border-style', 'padding', 'text-indent', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-align', 'text-decoration', 'line-height',
  'margin', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'width', 'max-width', 'min-width', 'height', 'float', 'vertical-align']);

export function filterStyle(style) {
  return String(style ?? '')
    .split(';')
    .map((d) => d.trim())
    .filter((d) => {
      const i = d.indexOf(':');
      if (i < 1) return false;
      return STYLE_OK.has(d.slice(0, i).trim().toLowerCase()) && !/url\s*\(|expression|javascript|@import|behavior|\\|</i.test(d.slice(i + 1));
    })
    .join(';');
}

export function cleanHtml(html) {
  const src = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
  const out = document.implementation.createHTMLDocument('');
  const copy = (from, into) => {
    for (const node of [...from.childNodes]) {
      if (node.nodeType === 3) { into.appendChild(out.createTextNode(node.nodeValue)); continue; }
      if (node.nodeType !== 1) continue;
      const tag = node.tagName.toLowerCase();
      if (DROP.has(tag)) continue;
      if(tag==='video'||tag==='audio'){
        const url=mediaSource(tag,node.getAttribute('src'));
        if(url){
          const clip=out.createElement(tag);
          clip.setAttribute('src',url);clip.setAttribute('controls','');clip.setAttribute('preload','none');
          into.appendChild(clip);
        }
        continue;
      }
      if (!KEEP.has(tag)) { copy(node, into); continue; } // unknown tag: keep its text, lose the tag
      const el = out.createElement(tag);
      for (const attr of [...node.attributes]) {
        const name = attr.name.toLowerCase();
        const value = attr.value;
        if (PLAIN_ATTRS.has(name)) el.setAttribute(name, value);
        else if (name === 'style') { const st = filterStyle(value); if (st) el.setAttribute('style', st); }
        else if (name === 'id' && /^h[1-6]$/.test(tag) && /^[\p{L}\p{N}_-]{1,100}$/u.test(value)) el.setAttribute('id', value);
        else if (tag === 'a' && name === 'href') { const h = safeHref(value); if (h) el.setAttribute('href', h); }
        else if (tag === 'img' && name === 'src') { const h = safeImageUrl(value); if (h) el.setAttribute('src', h); }
        else if (tag === 'img' && name === 'alt') el.setAttribute('alt', value);
        else if (tag === 'input' && name === 'type' && value === 'checkbox') el.setAttribute('type', 'checkbox');
        else if (tag === 'input' && (name === 'checked' || name === 'disabled')) el.setAttribute(name, '');
      }
      if (tag === 'a' && el.hasAttribute('href') && !el.getAttribute('href').startsWith('#')) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
      if (tag === 'img' && !el.hasAttribute('src')) continue;
      copy(node, el);
      into.appendChild(el);
    }
  };
  const box = out.createElement('div');
  copy(src.body, box);
  return box.innerHTML;
}

// The readable text of some HTML, one line per block (for comparing versions).
export function htmlText(html) {
  const doc = new DOMParser().parseFromString(String(html ?? ''), 'text/html');
  return [...doc.body.querySelectorAll(BLOCK)]
    .filter((el) => !el.querySelector(BLOCK))
    .map((el) => el.textContent.trim())
    .filter(Boolean)
    .join('\n');
}

// Headings for the outline panel. `pos` is the heading's index among all h1-h6 in the page, which
// is what RichEditor.jumpToHeading expects.
export function headingsFromHtml(html) {
  if (!html || !looksLikeHtml(html)) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  [...doc.body.querySelectorAll('h1,h2,h3,h4,h5,h6')].forEach((h, i) => {
    const title = h.textContent.trim();
    if (title) {
      // Use the heading's id if it exists, otherwise generate a slug from the title
      const id = h.id || (title ? title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');
      out.push({ level: Number(h.tagName[1]), title, pos: i, line: i, slug: id });
    }
  });
  return out;
}

const BLOCK = 'p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,pre';

// Words / characters / paragraphs / reading time of what a reader sees.
export function htmlStats(html) {
  if (!html || !looksLikeHtml(html)) return { words: 0, chars: 0, paragraphs: 0, minutes: 0 };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const texts = [...doc.body.querySelectorAll(BLOCK)]
    .filter((el) => !el.querySelector(BLOCK)) // only the innermost block, so a list item is not counted twice
    .map((el) => el.textContent.trim())
    .filter(Boolean);
  const words = texts.reduce((n, t) => n + t.split(/\s+/).length, 0);
  const chars = texts.reduce((n, t) => n + t.length, 0);
  return { words, chars, paragraphs: texts.length, minutes: words ? Math.max(1, Math.round(words / 200)) : 0 };
}
