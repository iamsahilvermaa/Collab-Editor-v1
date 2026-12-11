// Renders the editor's text (Markdown plus the small HTML subset the toolbar writes) to HTML for
// the formatted preview and for printing. The output is safe to inject: all text is escaped and only
// a fixed set of tags is ever produced; anything else the user typed is shown as plain text.

import { normalizeSetup, printCss, sectionsCss, splitSections } from '../rich/pageSetup.js';
import { ALIGN_CSS, safeHref, safeImageUrl } from './format.js';
import { makeSlugger } from './textutil.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const OPEN = '\uE000';
const CLOSE = '\uE001';
const PLACEHOLDER = /\uE000(\d+)\uE001/g;
// The only raw HTML we accept from the text: images, bookmarks, underline, super/subscript.
const TAG_RE = /<img\s[^>]*?\/>|<a id="[\w-]{1,60}"(?:\s+data-bookmark="[\w-]{1,60}")?\s*><\/a>|<\/?(?:u|sup|sub)>/g;

function tagHtml(tag, depth) {
  const pair = /^<(\/?)(u|sup|sub)>$/.exec(tag);
  if (pair) {
    // Keep <u>/<sup>/<sub> balanced inside one text run: an unclosed one would otherwise bleed
    // into the paragraphs after it, and a stray closer is dropped.
    const name = pair[2];
    if (!pair[1]) { depth[name] += 1; return tag; }
    if (depth[name] === 0) return '';
    depth[name] -= 1;
    return tag;
  }
  if (tag.startsWith('<img')) {
    const attr = (name) => {
      const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
      return m ? unesc(m[1]) : '';
    };
    const src = safeImageUrl(attr('src'));
    if (!src) return esc(tag);
    const style = attr('style');
    const width = (/(?<![-\w])width:(25|50|75|100)%/.exec(style) || [])[1] || '100';
    const align = Object.entries(ALIGN_CSS).find(([, css]) => style.includes(css));
    const css = align ? align[1] : ALIGN_CSS.center;
    const alignKey = align ? align[0] : 'center';
    return `<img src="${esc(src)}" alt="${esc(attr('alt'))}" data-width="${width}%" data-align="${alignKey}" style="max-width:100%;width:${width}%;${css}" loading="lazy">`;
  }
  return tag; // <a id="x"></a>, <u>, </u>, <sup>, ... already matched the strict pattern above
}

function convert(raw, hold) {
  let s = raw.replace(TAG_RE, (t) => hold(tagHtml(t, hold.depth)));
  s = s.replace(/`([^`\n]+)`/g, (_, code) => hold(`<code>${esc(code)}</code>`));
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]*)\)/g, (whole, label, url) => {
    const href = safeHref(url);
    if (!href) return convert(label, hold);
    const external = href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"';
    return hold(`<a href="${esc(href)}"${external}>${convert(label, hold)}</a>`);
  });
  s = esc(s);
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/==(.+?)==/g, '<mark>$1</mark>')
    .replace(/(^|[^\w*])_(.+?)_(?=$|[^\w])/g, '$1<em>$2</em>')
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
}

function inline(raw) {
  const store = [];
  const hold = (html) => {
    store.push(html);
    return `${OPEN}${store.length - 1}${CLOSE}`;
  };
  hold.depth = { u: 0, sup: 0, sub: 0 };
  let out = convert(String(raw).replace(/[\uE000\uE001]/g, ''), hold);
  for (let pass = 0; pass < 6 && out.includes(OPEN); pass++) out = out.replace(PLACEHOLDER, (_, i) => store[Number(i)] ?? '');
  for (const name of Object.keys(hold.depth)) out += `</${name}>`.repeat(hold.depth[name]);
  return out;
}

const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const RULE = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const LIST = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
const width = (s) => s.replace(/\t/g, '    ').length;

const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

function tableHtml(head, sep, rows, editor = false) {
  const aligns = cells(sep).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''));
  const cell = (tag, text, i) => `<${tag}${aligns[i] ? ` style="text-align:${aligns[i]}"` : ''}>${inline(text)}</${tag}>`;
  const th = cells(head).map((c, i) => cell('th', c, i)).join('');
  const body = rows.map((r) => `<tr>${cells(r).map((c, i) => cell('td', c, i)).join('')}</tr>`).join('');
  const table = `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
  return editor ? table : `<div class="tbl">${table}</div>`;
}

// Nested lists from consecutive list lines, grouped by indent. Numbered items keep the number that
// is written in the text (so "restart numbering" is visible), via <li value="n">.
function listHtml(lines, editor = false) {
  const root = { kids: [] };
  const stack = [{ indent: -1, node: root }];
  for (const line of lines) {
    const m = LIST.exec(line);
    const indent = width(m[1]);
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    const ordered = /\d/.test(m[2]);
    const node = { ordered, num: ordered ? parseInt(m[2], 10) : 0, text: m[3], kids: [] };
    stack[stack.length - 1].node.kids.push(node);
    stack.push({ indent, node });
  }
  const render = (kids) => {
    let out = '';
    const isTask = (k) => /^\[([ xX])\]\s+/.test(k.text);
    for (let i = 0; i < kids.length; ) {
      const { ordered } = kids[i];
      const task = editor && isTask(kids[i]);
      let j = i;
      while (j < kids.length && kids[j].ordered === ordered && (!editor || isTask(kids[j]) === task)) j++;
      const run = kids.slice(i, j);
      const items = run
        .map((k) => {
          const m = /^\[([ xX])\]\s+(.*)$/.exec(k.text);
          const nested = k.kids.length ? render(k.kids) : '';
          if (editor && m) { // the markup Tiptap's task list reads back
            return `<li data-type="taskItem" data-checked="${m[1] === ' ' ? 'false' : 'true'}"><p>${inline(m[2])}</p>${nested}</li>`;
          }
          const label = m ? `<input type="checkbox" disabled${m[1] === ' ' ? '' : ' checked'}> ${inline(m[2])}` : inline(k.text);
          if (editor) return `<li><p>${label}</p>${nested}</li>`;
          const attrs = `${ordered ? ` value="${k.num}"` : ''}${m ? ' class="task"' : ''}`;
          return `<li${attrs}>${label}${nested}</li>`;
        })
        .join('');
      if (task) out += `<ul data-type="taskList">${items}</ul>`;
      else if (ordered) {
        const start = run[0].num || 1;
        out += start === 1 ? `<ol>${items}</ol>` : `<ol start="${start}">${items}</ol>`;
      }
      else out += `<ul>${items}</ul>`;
      i = j;
    }
    return out;
  };
  return render(root.kids);
}

function blocks(lines, slug, ids, editor = false) {
  const out = [];
  let para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flush(); i++; continue; }
    const h = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (h) {
      flush();
      const n = h[1].length;
      out.push(`<h${n}${ids ? ` id="${slug(h[2])}"` : ''}>${inline(h[2])}</h${n}>`);
      i++;
      continue;
    }
    if (RULE.test(line)) { flush(); out.push('<hr>'); i++; continue; }
    if (/^\s{0,3}>/.test(line)) {
      flush();
      const inner = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) inner.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
      out.push(`<blockquote>${blocks(inner, slug, false, editor)}</blockquote>`);
      continue;
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('|')) {
      flush();
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) rows.push(lines[j++]);
      out.push(tableHtml(line, lines[i + 1], rows, editor));
      i = j;
      continue;
    }
    if (LIST.test(line)) {
      flush();
      const items = [];
      while (i < lines.length && LIST.test(lines[i]) && !RULE.test(lines[i])) items.push(lines[i++]);
      out.push(listHtml(items, editor));
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return out.join('\n');
}

// opts.editor = true: produce the shape the rich editor (Tiptap) reads, used to convert old
// Markdown documents the first time they are opened in it.
export function renderMarkdown(text, opts = {}) {
  return blocks(String(text ?? '').replace(/\r\n?/g, '\n').split('\n'), makeSlugger(), true, !!opts.editor);
}

// Typography shared by the print window. (The on-screen preview styles live in styles.css.)
const PRINT_CSS = `
*{box-sizing:border-box}
html,body{margin:0}
body{font-family:var(--font);font-size:12pt;line-height:1.6;color:#1b1c25;background:var(--page);padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:2em;margin:0 0 .5em;line-height:1.2}h2{font-size:1.5em;margin:1.2em 0 .4em}h3{font-size:1.25em;margin:1.1em 0 .4em}h4,h5,h6{font-size:1em;margin:1em 0 .3em}
p{margin:.6em 0}a{color:#4b3fb5}
blockquote{margin:1em 0;padding:.1em 0 .1em 1em;border-left:3px solid #9c8be9;color:#555a6e}
code{font-family:ui-monospace,Consolas,monospace;font-size:.9em;background:rgba(120,120,150,.15);padding:.1em .3em;border-radius:3px}
pre{background:#f1f1f6;padding:.8em 1em;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere}pre code{background:none;padding:0}
mark{background:#fff0a0}hr{border:0;border-top:1px solid #c9cad6;margin:1.4em 0}
ul,ol{padding-left:1.6em;margin:.5em 0}li{margin:.2em 0}li.task{list-style:none;margin-left:-1.2em}
.tbl{overflow:hidden;margin:1em 0}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #b9bbcb;padding:.35em .6em;text-align:left;vertical-align:top}th{background:rgba(120,120,160,.14)}
ul[data-type=taskList]{list-style:none;padding-left:0}ul[data-type=taskList] li{display:flex;gap:.5em}ul[data-type=taskList] li>label{margin-top:.15em}ul[data-type=taskList] li>div{flex:1}
li>p{margin:.1em 0}.selectedCell:after{display:none}
img{max-width:100%;height:auto}h1,h2,h3,h4,h5,h6{break-after:avoid}tr,img,pre,blockquote{break-inside:avoid}
@page{margin:18mm}
`;

const PRINT_EXTRA = [
  'p[data-doc-style=title]{font-size:2.4em;line-height:1.15;font-weight:800;margin:.3em 0 .15em}',
  'p[data-doc-style=subtitle]{font-size:1.25em;line-height:1.4;color:#666;margin:.1em 0 .8em}',
  'p[data-doc-style=caption]{font-size:.85em;font-style:italic;text-align:center;color:#666;margin:.2em 0 1em}',
  'p[data-doc-style=bibtitle]{font-size:1.3em;font-weight:700;margin:1.4em 0 .4em;break-after:avoid}',
  'p[data-doc-style=bib]{padding-left:2em;text-indent:-2em;margin:.35em 0}',
  'hr[data-page-break]{border:0;margin:0;height:0;break-after:page;visibility:hidden}',
  'body{counter-reset:fn en}sup[data-footnote]{counter-increment:fn;font-size:.75em;vertical-align:super}sup[data-footnote]::after{content:counter(fn)}sup[data-endnote]{counter-increment:en;font-size:.75em;vertical-align:super}sup[data-endnote]::after{content:counter(en)}',
  '[data-keep-together]{break-inside:avoid}[data-keep-next]{break-after:avoid}',
  '.equation{font-family:ui-monospace,Consolas,monospace;font-size:.9em;background:rgba(120,120,150,.15);padding:.1em .3em;border-radius:3px;white-space:pre-wrap}',
  '.attachment{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border:1px solid #bbb;border-radius:4px;text-decoration:none;color:#4b3fb5;background:rgba(120,120,160,.1);font-size:.9em}',
  '.attachment::before{content:"📎"}',
  '.notes{margin-top:2em;border-top:1px solid #bbb;padding-top:.6em;font-size:10pt}.notes h2{font-size:1.1em;margin:.2em 0 .4em}.notes ol{margin:0}',
].join('');
export function buildPrintDocument({ title, html, page = '#ffffff', font = 'Georgia, serif', dir = 'ltr', setup = null }) {
  const safeColor = /^#[0-9a-f]{3,8}$/i.test(page) ? page : '#ffffff';
  const safeFont = String(font).replace(/[<>{};]/g, '');
  // Section breaks cut the text into sections that can have their own columns, orientation and margins.
  const { parts, sections } = setup ? splitSections(html) : { parts: [html], sections: [{}] };
  const sectioned = parts.length > 1;
  const body = sectioned
    ? parts.map((p, i) => `<section class="doc-section s${i}">${p}</section>`).join('')
    : (setup && normalizeSetup(setup).columns > 1 ? `<div class="doc-body">${html}</div>` : html);
  return `<!doctype html><html dir="${dir === 'rtl' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(title || 'Document')}</title>`
    + `<style>:root{--page:${safeColor};--font:${safeFont}}${PRINT_CSS}${PRINT_EXTRA}${setup ? printCss(setup) : ''}${sectioned ? sectionsCss(setup, sections) : ''}</style></head><body>${body}</body></html>`;
}
