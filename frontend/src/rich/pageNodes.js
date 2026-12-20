import {mediaSource} from './media.js';
// New building blocks for page layout: page / section breaks, footnotes and citations.
// They are normal Tiptap nodes, so they are shared live through Yjs and survive in the HTML copy.
import { Node } from '@tiptap/core';
import { Fragment } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { citationLabel } from './notes.js';
import { cleanSection, sectionLabel } from './pageSetup.js';

const attr = (htmlName) => ({ default: '', rendered: false, parseHTML: (el) => el.getAttribute(htmlName) || '' });
const clip = (v, n) => String(v ?? '').slice(0, n);

export function appendPage(tr) {
  const { pageBreak, paragraph } = tr.doc.type.schema.nodes;
  const end = tr.doc.content.size;
  // A trailing break from an older document may not yet have a writable block.
  const nodes = [
    ...(tr.doc.lastChild?.type === pageBreak ? [paragraph.create()] : []),
    pageBreak.create(),
    paragraph.create(),
  ];
  tr.insert(end, Fragment.fromArray(nodes));
  return tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1));
}

function pageBreakAttrs(node) {
  if (node.attrs.kind !== 'section') return { 'data-page-break': 'page' };
  const sec = cleanSection(node.attrs);
  const attrs = { 'data-page-break': 'section', 'data-label': sectionLabel(sec) };
  if (sec.columns) attrs['data-columns'] = String(sec.columns);
  if (sec.orientation) attrs['data-orientation'] = sec.orientation;
  if (sec.margins) attrs['data-margins'] = sec.margins;
  return attrs;
}

// A hard break: the next text starts on a new printed page. A "section" break is a page break that is
// labelled differently, and it can set columns, orientation and margins for the text after it (see
// pageSetup.js). Those take effect when printing or saving as PDF.
export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      kind: { default: 'page', rendered: false, parseHTML: (el) => (el.getAttribute('data-page-break') === 'section' ? 'section' : 'page') },
      columns: { default: 0, rendered: false, parseHTML: (el) => cleanSection({ columns: el.getAttribute('data-columns') }).columns },
      orientation: { default: '', rendered: false, parseHTML: (el) => cleanSection({ orientation: el.getAttribute('data-orientation') }).orientation },
      margins: { default: '', rendered: false, parseHTML: (el) => cleanSection({ margins: el.getAttribute('data-margins') }).margins },
    };
  },
  parseHTML() { return [{ tag: 'hr[data-page-break]', priority: 1000 }]; },
  renderHTML({ node }) { return ['hr', pageBreakAttrs(node)]; },
  addNodeView() {
    return ({ node, view }) => {
      const dom = view.dom.ownerDocument.createElement('hr');
      let old = {};
      const render = (current) => {
        const next = pageBreakAttrs(current);
        for (const name in old) if (!(name in next)) dom.removeAttribute(name);
        for (const [name, value] of Object.entries(next)) dom.setAttribute(name, value);
        old = next;
      };
      render(node);
      return {
        dom,
        update(next) {
          if (node.type !== next.type) return false;
          render(next);
          return true;
        },
        // Spacing and page numbers are screen-only, not document content.
        ignoreMutation: ({ type }) => type === 'attributes',
      };
    };
  },
  addCommands() {
    return {
      appendPage: () => ({ tr, dispatch, editor }) => {
        if (!editor.isEditable) return false;
        if (dispatch) appendPage(tr);
        return true;
      },
      insertPageBreak: (kind = 'page', layout = {}) => ({ commands }) => commands.insertContent({
        type: 'pageBreak',
        attrs: kind === 'section' ? { kind, ...cleanSection(layout) } : { kind },
      }),
      setSectionLayout: (layout) => ({ commands }) => commands.updateAttributes('pageBreak', cleanSection(layout)),
    };
  },
});

// A numbered mark in the text. The number comes from CSS (counter), the note itself is listed under the
// page (NotesPanel) and in the printout.
export const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() { return { text: attr('data-footnote') }; },
  parseHTML() { return [{ tag: 'sup[data-footnote]', priority: 1000 }]; },
  renderHTML({ node }) { return ['sup', { 'data-footnote': node.attrs.text, title: node.attrs.text }]; },
  addCommands() {
    return { insertFootnote: (text) => ({ commands }) => commands.insertContent({ type: 'footnote', attrs: { text: clip(text, 1000) } }) };
  },
});

// A note whose marker appears in the text but whose body is listed at the end of the document,
// rather than under the page like a footnote.
export const Endnote = Node.create({
  name: 'endnote',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() { return { text: attr('data-endnote') }; },
  parseHTML() { return [{ tag: 'sup[data-endnote]', priority: 1000 }]; },
  renderHTML({ node }) { return ['sup', { 'data-endnote': node.attrs.text, title: node.attrs.text }]; },
  addCommands() {
    return { insertEndnote: (text) => ({ commands }) => commands.insertContent({ type: 'endnote', attrs: { text: clip(text, 1000) } }) };
  },
});

// A mathematical expression stored as LaTeX. Rendered as the LaTeX source on screen (no math library
// is bundled) and preserved verbatim in printouts and the HTML copy.
export const Equation = Node.create({
  name: 'equation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() { return { latex: attr('data-equation') }; },
  parseHTML() { return [{ tag: 'span[data-equation]', priority: 1000 }]; },
  renderHTML({ node }) {
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return ['span', { 'data-equation': node.attrs.latex, class: 'equation', title: node.attrs.latex }, esc(node.attrs.latex)];
  },
  addCommands() {
    return { insertEquation: (latex) => ({ commands }) => commands.insertContent({ type: 'equation', attrs: { latex: clip(latex, 2000) } }) };
  },
});

// A file attached to the document and stored inline as a data URL, shown as a downloadable chip.
export const Attachment = Node.create({
  name: 'attachment',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      name: attr('data-attach-name'),
      size: attr('data-attach-size'),
      type: attr('data-attach-type'),
      src: attr('data-attach-src'),
    };
  },
  parseHTML() { return [{ tag: 'a[data-attachment]', priority: 1000 }]; },
  renderHTML({ node }) {
    const { name, size, type, src } = node.attrs;
    const label = `${esc(name)} ${size ? `(${formatSize(size)})` : ''}`;
    return ['a', { 'data-attachment': '1', href: src, download: name, class: 'attachment', title: name }, label];
  },
  addCommands() {
    return {
      insertAttachment: (a) => ({ commands }) => commands.insertContent({
        type: 'attachment',
        attrs: {
          name: clip(a.name, 200),
          size: String(a.size ?? ''),
          type: clip(a.type ?? '', 60),
          src: a.src,
        },
      }),
    };
  },
});

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatSize = (b) => {
  const n = Number(b);
  if (!Number.isFinite(n) || n < 0) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return i === 0 ? `${v} ${u[i]}` : `${v.toFixed(1)} ${u[i]}`;
};

// "(Smith, 2020)" in the text; the full source is kept in the node so the reference list can be built.
export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { author: attr('data-cite'), year: attr('data-year'), title: attr('data-ctitle'), source: attr('data-source') };
  },
  parseHTML() { return [{ tag: 'span[data-cite]', priority: 1000 }]; },
  renderHTML({ node }) {
    const { author, year, title, source } = node.attrs;
    return ['span', { 'data-cite': author, 'data-year': year, 'data-ctitle': title, 'data-source': source }, citationLabel(node.attrs)];
  },
  addCommands() {
    return {
      insertCitation: (c) => ({ commands }) => commands.insertContent({
        type: 'citation',
        attrs: { author: clip(c.author, 120), year: clip(c.year, 12), title: clip(c.title, 240), source: clip(c.source, 240) },
      }),
    };
  },
});

// A bookmark: a named anchor in the text that can be linked to.
export const Bookmark = Node.create({
  name: 'bookmark',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() { return { name: attr('data-bookmark') }; },
  parseHTML() { return [{ tag: 'a[data-bookmark]', priority: 1000 }]; },
  renderHTML({ node }) {
    const { name } = node.attrs;
    return ['a', { id: name, 'data-bookmark': name }]; // Empty anchor - invisible when rendered
  },
  addCommands() {
    return {
      insertBookmark: (name) => ({ commands }) => commands.insertContent({
        type: 'bookmark',
        attrs: { name: name.trim() },
      }),
    };
  },
});

const Clip = Node.create({
  name:'mediaClip', group:'block', atom:true, draggable:true,
  addAttributes(){return {kind:{default:'video'},src:{default:''}}},
  parseHTML(){return ['video','audio'].map(kind=>({tag:kind+'[src]',getAttrs:el=>{
    const src=mediaSource(kind,el.getAttribute('src'));
    return src?{kind,src}:false;
  }}))},
  renderHTML({node}){
    const {kind,src}=node.attrs;
    const safe=mediaSource(kind,src);
    return safe?[kind,{src:safe,controls:'',preload:'none'}]:['p',{},'Media unavailable'];
  }
});

export const PAGE_EXTENSIONS = [Clip, PageBreak, Footnote, Endnote, Equation, Attachment, Citation, Bookmark];
