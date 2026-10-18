// Pure text-formatting helpers for the toolbar.
// Every function takes (text, start, end, ...args), where start/end is the current
// selection (UTF-16 indexes, start <= end), and returns { text, start, end }:
// the new full text and the new selection. Nothing here touches the DOM, so it is
// easy to test and it works with the plain-text OT model (the Editor turns the
// before/after difference into insert/delete ops).

import { makeSlugger, plainTitle, visibleText } from './textutil.js';

const result = (text, start, end = start) => ({ text, start, end });

// Start and end index of the lines touched by the selection.
function lineRange(text, start, end) {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  // A selection that ends right after a line break should not include the next line.
  const lastChar = end > start ? end - 1 : end;
  const nl = text.indexOf('\n', lastChar);
  return { from, to: nl === -1 ? text.length : nl };
}

// Expand an empty selection to the word around the caret (like Word does).
function wordAt(text, start, end) {
  if (end > start) return { start, end };
  const isWord = (c) => c !== undefined && /[\p{L}\p{N}_']/u.test(c);
  let s = start;
  let e = end;
  while (s > 0 && isWord(text[s - 1])) s--;
  while (e < text.length && isWord(text[e])) e++;
  return { start: s, end: e };
}

// Bold / italic / strike / code: wrap the selection, or remove the markers if present.
export function wrap(text, start, end, left, right = left, placeholder = 'text') {
  const sel = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);

  // Markers sit just outside the selection -> remove them.
  if (sel && before.endsWith(left) && after.startsWith(right)) {
    const s = start - left.length;
    return result(text.slice(0, s) + sel + after.slice(right.length), s, s + sel.length);
  }
  // Markers are inside the selection -> remove them.
  if (sel.length >= left.length + right.length && sel.startsWith(left) && sel.endsWith(right)) {
    const inner = sel.slice(left.length, sel.length - right.length);
    return result(before + inner + after, start, start + inner.length);
  }
  // Nothing selected -> insert markers around a placeholder and select the placeholder.
  const body = sel || placeholder;
  const out = before + left + body + right + after;
  return result(out, start + left.length, start + left.length + body.length);
}

// Add or remove a prefix on every line in the selection (bullets, quotes, numbers).
// `make(index)` returns the prefix for line `index`; `has` is a regex tested on the line
// without its indentation. Indentation is kept. With `replaceLists`, an existing list mark
// is swapped (bullets -> numbers) instead of stacked.
const LIST_ANY = /^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)/;

function togglePrefix(text, start, end, make, has, replaceLists = false) {
  const { from, to } = lineRange(text, start, end);
  const lines = text.slice(from, to).split('\n');
  const filled = lines.filter((l) => l.trim() !== '');
  const allHave = filled.length > 0 && filled.every((l) => has.test(l.trimStart()));
  let n = 0;
  const out = lines.map((line) => {
    if (line.trim() === '') return line;
    const indent = /^\s*/.exec(line)[0];
    const rest = line.slice(indent.length);
    if (allHave) return indent + rest.replace(has, '');
    const idx = n++;
    return indent + make(idx) + (replaceLists ? rest.replace(LIST_ANY, '') : rest);
  });
  const body = out.join('\n');
  return result(text.slice(0, from) + body + text.slice(to), from, from + body.length);
}

const BULLET = /^[-*+]\s+(?!\[[ xX]\]\s)/;
const NUMBER = /^\d+\.\s+/;
const QUOTE = /^>\s?/;
const CHECK = /^[-*+]\s+\[[ xX]\]\s+/;

export const bulletList = (t, s, e) => togglePrefix(t, s, e, () => '- ', BULLET, true);
export const numberedList = (t, s, e) => togglePrefix(t, s, e, (i) => `${i + 1}. `, NUMBER, true);
export const checklist = (t, s, e) => togglePrefix(t, s, e, () => '- [ ] ', CHECK, true);
export const quote = (t, s, e) => togglePrefix(t, s, e, () => '> ', QUOTE);

// Lines touched by the selection; with nothing selected, the WHOLE document.
function linesOrAll(text, start, end) {
  return end > start ? lineRange(text, start, end) : { from: 0, to: text.length };
}

function mapLines(text, from, to, fn) {
  const body = text.slice(from, to).split('\n').map(fn).join('\n');
  return result(text.slice(0, from) + body + text.slice(to), from, from + body.length);
}

export function indent(text, start, end) {
  const { from, to } = lineRange(text, start, end);
  return mapLines(text, from, to, (l) => (l.trim() === '' ? l : `    ${l}`));
}

export function outdent(text, start, end) {
  const { from, to } = lineRange(text, start, end);
  return mapLines(text, from, to, (l) => l.replace(/^( {1,4}|\t)/, ''));
}

export function sortLines(text, start, end, dir = 'asc') {
  const { from, to } = linesOrAll(text, start, end);
  const lines = text.slice(from, to).split('\n');
  lines.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  if (dir === 'desc') lines.reverse();
  const body = lines.join('\n');
  return result(text.slice(0, from) + body + text.slice(to), from, from + body.length);
}

export function removeExtraSpaces(text, start, end) {
  const { from, to } = linesOrAll(text, start, end);
  return mapLines(text, from, to, (l) => l.replace(/(\S) {2,}/g, '$1 ').replace(/[ \t]+$/, ''));
}

// Heading level 0 = normal text, 1..6 = "#".. "######".
export function heading(text, start, end, level) {
  const n = Math.max(0, Math.min(6, Number(level) || 0));
  const { from, to } = lineRange(text, start, end);
  const body = text
    .slice(from, to)
    .split('\n')
    .map((line) => {
      const plain = line.replace(/^#{1,6}\s+/, '');
      return n > 0 && plain.trim() !== '' ? `${'#'.repeat(n)} ${plain}` : plain;
    })
    .join('\n');
  return result(text.slice(0, from) + body + text.slice(to), from, from + body.length);
}

// Which heading level does the line at the caret have? (0 = normal)
export function headingAt(text, pos) {
  const from = text.lastIndexOf('\n', pos - 1) + 1;
  const nl = text.indexOf('\n', from);
  const m = /^(#{1,6})\s/.exec(text.slice(from, nl === -1 ? undefined : nl));
  return m ? m[1].length : 0;
}

export function listAt(text, pos) {
  const from = text.lastIndexOf('\n', pos - 1) + 1;
  const nl = text.indexOf('\n', from);
  const rest = text.slice(from, nl === -1 ? undefined : nl).trimStart();
  if (CHECK.test(rest)) return 'checklist';
  if (BULLET.test(rest)) return 'bullets';
  if (NUMBER.test(rest)) return 'numbers';
  if (QUOTE.test(rest)) return 'quote';
  return null;
}

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s\-_("'])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
const sentenceCase = (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
const toggleCase = (s) => Array.from(s).map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('');
const CASES = {
  upper: (s) => s.toUpperCase(),
  lower: (s) => s.toLowerCase(),
  title: titleCase,
  sentence: sentenceCase,
  toggle: toggleCase,
};

// Change case of the selection. With nothing selected: the word at the caret
// (the current line for "sentence").
export function changeCase(text, start, end, mode) {
  let range;
  if (mode === 'sentence' && end === start) range = lineRange(text, start, end);
  else range = wordAt(text, start, end);
  const from = range.from ?? range.start;
  const to = range.to ?? range.end;
  if (from === to) return result(text, start, end);
  const next = CASES[mode](text.slice(from, to));
  return result(text.slice(0, from) + next + text.slice(to), from, from + next.length);
}

// Replace the selection with `str`; the caret ends up after it.
export function insertText(text, start, end, str) {
  const pos = start + str.length;
  return result(text.slice(0, start) + str + text.slice(end), pos);
}

// [label](https://) with the address selected so the user can type or paste it.
export function link(text, start, end) {
  const label = text.slice(start, end) || 'link text';
  const url = 'https://';
  const md = `[${label}](${url})`;
  const urlStart = start + label.length + 3;
  return result(text.slice(0, start) + md + text.slice(end), urlStart, urlStart + url.length);
}

// A horizontal rule on its own line.
export function rule(text, start, end) {
  const needsBefore = start > 0 && text[start - 1] !== '\n';
  return insertText(text, start, end, `${needsBefore ? '\n' : ''}---\n`);
}

// Remove formatting markers from the selection (or from the current line if nothing is selected).
export function clearFormatting(text, start, end) {
  const { from, to } = end > start ? { from: start, to: end } : lineRange(text, start, end);
  return mapLines(text, from, to, (line) =>
    line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s?/, '')
      .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/^\s*\d+\.\s+/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/~~(.+?)~~/g, '$1')
      .replace(/==(.+?)==/g, '$1')
      .replace(/`(.+?)`/g, '$1')
      .replace(/<\/?(?:u|sup|sub)>/g, '')
      .replace(/(^|[^\w])_(.+?)_(?=$|[^\w])/g, '$1$2'),
  );
}

const WRAPS = [
  { id: 'bold', left: '**', right: '**' },
  { id: 'italic', left: '_', right: '_' },
  { id: 'strike', left: '~~', right: '~~' },
  { id: 'highlight', left: '==', right: '==' },
  { id: 'code', left: '`', right: '`' },
  { id: 'underline', left: '<u>', right: '</u>' },
  { id: 'superscript', left: '<sup>', right: '</sup>' },
  { id: 'subscript', left: '<sub>', right: '</sub>' },
];

function hasWrap(text, start, end, left, right) {
  if (start >= left.length && text.slice(start - left.length, start) === left && text.slice(end, end + right.length) === right) {
    return 'outside';
  }
  const sel = text.slice(start, end);
  if (sel.length >= left.length + right.length && sel.startsWith(left) && sel.endsWith(right)) return 'inside';
  return null;
}

// Marks on the selection (or the word at the caret) plus heading/list of that line.
export function sampleFormat(text, start, end) {
  const w = wordAt(text, start, end);
  let s = w.start;
  let e = w.end;
  const marks = [];
  let guard = 0;
  while (guard++ < 12) {
    let hit = false;
    for (const wrap of WRAPS) {
      const where = hasWrap(text, s, e, wrap.left, wrap.right);
      if (!where || marks.includes(wrap.id)) continue;
      marks.push(wrap.id);
      if (where === 'outside') {
        s -= wrap.left.length;
        e += wrap.right.length;
      }
      hit = true;
    }
    if (!hit) break;
  }
  return { marks, heading: headingAt(text, s), list: listAt(text, s) };
}

export function applyFormat(text, start, end, fmt) {
  if (!fmt) return result(text, start, end);
  let t = text;
  let s = start;
  let e = end;
  const cleared = clearFormatting(t, s, e);
  t = cleared.text;
  s = cleared.start;
  e = cleared.end;
  for (const id of fmt.marks || []) {
    const fn = ACTIONS[id];
    if (!fn) continue;
    const out = fn(t, s, e);
    t = out.text;
    s = out.start;
    e = out.end;
  }
  if (fmt.heading > 0) {
    const out = heading(t, s, e, fmt.heading);
    t = out.text;
    s = out.start;
    e = out.end;
  }
  if (fmt.list && ACTIONS[fmt.list]) {
    const out = ACTIONS[fmt.list](t, s, e);
    t = out.text;
    s = out.start;
    e = out.end;
  }
  return result(t, s, e);
}

function escAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function safeImageUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u) || /^data:image\//i.test(u) || u.startsWith('/')) return u;
  return '';
}

export const ALIGN_CSS = {
  left: 'display:block;margin:0 auto 0 0;',
  center: 'display:block;margin:0 auto;',
  right: 'display:block;margin:0 0 0 auto;',
  wrapLeft: 'float:left;margin:0 1em 0.6em 0;',
  wrapRight: 'float:right;margin:0 0 0.6em 1em;',
};

// Shared HTML image so collaborators see the same URL, alt, size, alignment and caption.
export function insertImage(text, start, end, opts = {}) {
  const url = safeImageUrl(opts.url);
  if (!url) return result(text, start, end);
  const alt = (opts.alt || 'image').replace(/[\r\n]+/g, ' ').slice(0, 200);
  const width = ['25%', '50%', '75%', '100%'].includes(opts.width) ? opts.width : '100%';
  const align = ALIGN_CSS[opts.align] ? opts.align : 'center';
  const caption = String(opts.caption || '').replace(/[\r\n]+/g, ' ').trim();
  const img = `<img src="${escAttr(url)}" alt="${escAttr(alt)}" style="max-width:100%;width:${width};${ALIGN_CSS[align]}" />`;
  const body = caption ? `${img}\n*${caption}*` : img;
  const before = start > 0 && text[start - 1] !== '\n' ? '\n' : '';
  const after = end < text.length && text[end] !== '\n' ? '\n' : '\n';
  return insertText(text, start, end, `${before}${body}${after}`);
}

// Headings outside code blocks, in document order. `slug` is the anchor the renderer puts on the
// heading and the table of contents links to.
export function headingsIn(text) {
  const out = [];
  const slug = makeSlugger();
  let pos = 0;
  let fenced = false;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) fenced = !fenced;
    else if (!fenced) {
      const m = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
      if (m) out.push({ level: m[1].length, title: m[2], pos, line: i, slug: slug(m[2]) });
    }
    pos += line.length + 1;
  }
  return out;
}

// ---- Table of contents -------------------------------------------------------------------------
// A TOC is a "## Contents" heading followed by link items ("- [Title](#slug)", indented by level).
const TOC_HEAD = /^##\s+Contents\s*$/;
const TOC_ITEM = /^\s*- \[[^\]]*\]\(#[^)]*\)\s*$|^_No headings yet\._\s*$/;

function tocRange(text) {
  const lines = text.split('\n');
  let pos = 0;
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```/.test(lines[i])) fenced = !fenced;
    else if (!fenced && TOC_HEAD.test(lines[i])) {
      let end = pos + lines[i].length + 1;
      for (let j = i + 1; j < lines.length && TOC_ITEM.test(lines[j]); j++) end += lines[j].length + 1;
      return { from: pos, to: Math.min(end, text.length) };
    }
    pos += lines[i].length + 1;
  }
  return null;
}

export const hasToc = (text) => tocRange(text) !== null;

function tocBlock(text) {
  const items = headingsIn(text)
    .filter((h) => h.title.toLowerCase() !== 'contents')
    .map((h) => {
      const label = plainTitle(h.title).replace(/[[\]]/g, '') || 'Untitled';
      return `${'  '.repeat(Math.max(0, h.level - 1))}- [${label}](#${h.slug})`;
    });
  return `## Contents\n${items.length ? `${items.join('\n')}\n` : '_No headings yet._\n'}`;
}

// Rebuild the existing table of contents from the current headings. No TOC -> text unchanged.
export function updateToc(text, start, end = start) {
  const r = tocRange(text);
  if (!r) return result(text, start, end);
  const block = tocBlock(text);
  const delta = block.length - (r.to - r.from);
  const map = (p) => (p >= r.to ? p + delta : p > r.from ? r.from : p);
  return result(text.slice(0, r.from) + block + text.slice(r.to), map(start), map(end));
}

// Insert a table of contents at the caret; if the document already has one, refresh it instead
// of adding a second.
export function insertToc(text, start, end) {
  if (hasToc(text)) return updateToc(text, start, end);
  const needsBefore = start > 0 && text[start - 1] !== '\n';
  return insertText(text, start, end, `${needsBefore ? '\n' : ''}${tocBlock(text)}`);
}

export function codeBlock(text, start, end) {
  const sel = text.slice(start, end) || 'code';
  const before = start > 0 && text[start - 1] !== '\n' ? '\n' : '';
  const inner = `${before}\`\`\`\n${sel}\n\`\`\`\n`;
  const s = start + before.length + 4;
  return result(text.slice(0, start) + inner + text.slice(end), s, s + sel.length);
}

const MD_LINK = /\[([^\]]+)\]\(([^)]*)\)/g;

export function linkAt(text, pos) {
  MD_LINK.lastIndex = 0;
  let m;
  while ((m = MD_LINK.exec(text))) {
    const from = m.index;
    const to = from + m[0].length;
    if (pos >= from && pos <= to) return { from, to, label: m[1], url: m[2] };
  }
  return null;
}

export function unlink(text, start, end) {
  const hit = linkAt(text, start === end ? start : start + 1) || linkAt(text, start);
  if (!hit) return result(text, start, end);
  return result(text.slice(0, hit.from) + hit.label + text.slice(hit.to), hit.from, hit.from + hit.label.length);
}

// Counts what a reader sees: markers such as "#", "**" or list bullets are not words or characters.
export function counts(text) {
  const vis = visibleText(text);
  const trimmed = vis.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = vis.replace(/\n/g, '').length;
  const all = text.trim();
  const paragraphs = all ? all.split(/\n\s*\n/).filter((p) => visibleText(p).trim()).length : 0;
  const minutes = words === 0 ? 0 : Math.max(1, Math.round(words / 200));
  return { words, chars, paragraphs, minutes };
}

// ---- Links and bookmarks -------------------------------------------------------------------------
// Only these address types may become a link. javascript:, data: and the like are refused.
export function safeHref(url) {
  const u = String(url ?? '').trim();
  if (!u) return '';
  if (/^(?:https?:\/\/|mailto:|tel:|#)/i.test(u) || /^\/(?!\/)/.test(u)) return u;
  if (/^\/\//.test(u) || /^[a-z][a-z0-9+.-]*:/i.test(u)) return '';
  return /^[\w-]+(\.[\w-]+)+(?:[/?#].*)?$/.test(u) ? `https://${u}` : '';
}

// What the link dialog should show: the link under the caret, or the selected text.
export function linkInfoAt(text, start, end) {
  const hit = linkAt(text, start === end ? start : start + 1) || linkAt(text, start);
  if (hit) return { existing: true, label: hit.label, url: hit.url };
  return { existing: false, label: text.slice(start, end).replace(/[\r\n]+/g, ' '), url: '' };
}

// Create a link on the selection, or edit the link under the caret. `opts.fresh` skips the
// "edit existing link" lookup (used when the text moved while the dialog was open).
export function setLink(text, start, end, label, url, opts = {}) {
  const href = safeHref(url);
  if (!href) return result(text, start, end);
  const clean = (v) => String(v ?? '').replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const hit = opts.fresh ? null : linkAt(text, start === end ? start : start + 1) || linkAt(text, start);
  const from = hit ? hit.from : start;
  const to = hit ? hit.to : end;
  const shown = clean(label) || clean(hit ? hit.label : text.slice(start, end)) || href;
  const md = `[${shown}](${href.replace(/\s/g, '%20').replace(/\)/g, '%29')})`;
  return result(text.slice(0, from) + md + text.slice(to), from + md.length);
}

const BOOKMARK_RE = /<a id="([\w-]{1,60})"><\/a>/g;

export function bookmarksIn(text) {
  const out = [];
  const re = new RegExp(BOOKMARK_RE.source, 'g');
  let m;
  while ((m = re.exec(text))) out.push({ name: m[1], pos: m.index });
  return out;
}

export const cleanBookmarkName = (s) => String(s ?? '').trim().replace(/\s+/g, '-').replace(/[^\w-]/g, '').slice(0, 60);

// Drop an invisible anchor at the caret. Link to it with [text](#name). Names are unique.
export function bookmark(text, start, end, name) {
  const id = cleanBookmarkName(name);
  if (!id || bookmarksIn(text).some((b) => b.name === id)) return result(text, start, end);
  const ls = text.lastIndexOf('\n', start - 1) + 1;
  const le = text.indexOf('\n', ls);
  const prefix = /^(?:#{1,6}\s+|(?:>\s?)+|\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/.exec(text.slice(ls, le === -1 ? undefined : le));
  const at = Math.max(start, ls + (prefix ? prefix[0].length : 0)); // never break a "# " or "- " prefix
  const tag = `<a id="${id}"></a>`;
  const next = text.slice(0, at) + tag + text.slice(at);
  return at === start ? result(next, start + tag.length, end + tag.length) : result(next, at + tag.length);
}

// ---- Numbered lists: restart / continue numbering ----------------------------------------------
const NUM_ITEM = /^(\s*)(\d+)\.(\s+)/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+\.)\s+/;
const indentWidth = (s) => s.replace(/\t/g, '    ').length;

// End of the run of list lines that contains the line starting at `lineStart`.
function listBlockEnd(text, lineStart) {
  const lines = text.slice(lineStart).split('\n');
  if (!LIST_ITEM.test(lines[0])) return null;
  let n = 0;
  while (n + 1 < lines.length && LIST_ITEM.test(lines[n + 1])) n++;
  let end = lineStart;
  for (let i = 0; i <= n; i++) end += lines[i].length + (i < n ? 1 : 0);
  return end;
}

// The number the nearest numbered item above `from` (same indent level) has; 0 if there is none
// or a parent item comes first (a nested list never continues a different parent's list).
function previousNumber(text, from, width) {
  const above = text.slice(0, from).split('\n');
  above.pop();
  for (let i = above.length - 1; i >= 0; i--) {
    const m = NUM_ITEM.exec(above[i]);
    if (m) {
      const w = indentWidth(m[1]);
      if (w === width) return Number(m[2]);
      if (w < width) return 0;
    } else if (LIST_ITEM.test(above[i]) && indentWidth(/^\s*/.exec(above[i])[0]) < width) {
      return 0;
    }
  }
  return 0;
}

// Number every numbered item in `lines`, one counter per indent level. The first top-level
// item gets `startAt`; nested levels start at 1.
function renumberLines(lines, startAt) {
  const stack = [];
  let first = true;
  return lines.map((line) => {
    const m = /^(\s*)(?:(\d+)\.(\s+)|[-*+]\s+)/.exec(line);
    if (!m) return line;
    const w = indentWidth(m[1]);
    while (stack.length && stack[stack.length - 1].indent > w) stack.pop();
    if (m[2] === undefined) return line;
    let top = stack[stack.length - 1];
    if (!top || top.indent < w) {
      top = { indent: w, n: first ? startAt : 1 };
      stack.push(top);
    } else {
      top.n += 1;
    }
    first = false;
    return `${m[1]}${top.n}.${m[3]}${line.slice(m[0].length)}`;
  });
}

function renumber(text, start, end, mode) {
  const sel = lineRange(text, start, end);
  const blockEnd = listBlockEnd(text, sel.from);
  if (blockEnd === null) return result(text, start, end);
  const to = Math.max(blockEnd, sel.to);
  const lines = text.slice(sel.from, to).split('\n');
  const first = lines.map((l) => NUM_ITEM.exec(l)).find(Boolean);
  if (!first) return result(text, start, end);
  const startAt = mode === 'continue' ? previousNumber(text, sel.from, indentWidth(first[1])) + 1 : 1;
  const body = renumberLines(lines, startAt).join('\n');
  return result(text.slice(0, sel.from) + body + text.slice(to), sel.from, sel.from + body.length);
}

// From the first selected line to the end of that list: start again at 1 ...
export const restartNumbering = (t, s, e) => renumber(t, s, e, 'restart');
// ... or carry on from the numbered item above (same level).
export const continueNumbering = (t, s, e) => renumber(t, s, e, 'continue');

// A small 3-column table in Markdown, on its own lines. "Column 1" is selected.
export function table(text, start, end) {
  const rows = ['| Column 1 | Column 2 | Column 3 |', '| --- | --- | --- |', '|  |  |  |', '|  |  |  |'];
  const before = start > 0 && text[start - 1] !== '\n' ? '\n' : '';
  const out = insertText(text, start, end, `${before}${rows.join('\n')}\n`);
  const s = start + before.length + 2;
  return result(out.text, s, s + 8);
}

const time = () => new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const date = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

// Names used by the toolbar -> function(text, start, end, arg).
export const ACTIONS = {
  bold: (t, s, e) => wrap(t, s, e, '**'),
  italic: (t, s, e) => wrap(t, s, e, '_'),
  underline: (t, s, e) => wrap(t, s, e, '<u>', '</u>'),
  strike: (t, s, e) => wrap(t, s, e, '~~'),
  highlight: (t, s, e) => wrap(t, s, e, '=='),
  superscript: (t, s, e) => wrap(t, s, e, '<sup>', '</sup>'),
  subscript: (t, s, e) => wrap(t, s, e, '<sub>', '</sub>'),
  code: (t, s, e) => wrap(t, s, e, '`', '`', 'code'),
  bullets: bulletList,
  numbers: numberedList,
  checklist,
  quote,
  indent,
  outdent,
  link,
  table,
  rule,
  image: insertImage,
  toc: insertToc,
  tocUpdate: updateToc,
  restartNumbering,
  continueNumbering,
  codeblock: codeBlock,
  unlink,
  clear: clearFormatting,
  docTitle: (t, s, e) => heading(t, s, e, 1),
  subtitle: (t, s, e) => heading(t, s, e, 2),
  h4: (t, s, e) => heading(t, s, e, 4),
  h5: (t, s, e) => heading(t, s, e, 5),
  h6: (t, s, e) => heading(t, s, e, 6),
  upper: (t, s, e) => changeCase(t, s, e, 'upper'),
  lower: (t, s, e) => changeCase(t, s, e, 'lower'),
  title: (t, s, e) => changeCase(t, s, e, 'title'),
  sentence: (t, s, e) => changeCase(t, s, e, 'sentence'),
  toggleCase: (t, s, e) => changeCase(t, s, e, 'toggle'),
  sortAsc: (t, s, e) => sortLines(t, s, e, 'asc'),
  sortDesc: (t, s, e) => sortLines(t, s, e, 'desc'),
  spaces: removeExtraSpaces,
  date: (t, s, e) => insertText(t, s, e, date()),
  time: (t, s, e) => insertText(t, s, e, time()),
  symbol: (t, s, e, arg) => insertText(t, s, e, String(arg ?? '')),
  h0: (t, s, e) => heading(t, s, e, 0),
  h1: (t, s, e) => heading(t, s, e, 1),
  h2: (t, s, e) => heading(t, s, e, 2),
  h3: (t, s, e) => heading(t, s, e, 3),
};
