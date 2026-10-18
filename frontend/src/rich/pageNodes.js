// New building blocks for page layout: page / section breaks, footnotes and citations.
// They are normal Tiptap nodes, so they are shared live through Yjs and survive in the HTML copy.
import { Node } from '@tiptap/core';
import { citationLabel } from './notes.js';

const attr = (htmlName) => ({ default: '', rendered: false, parseHTML: (el) => el.getAttribute(htmlName) || '' });
const clip = (v, n) => String(v ?? '').slice(0, n);

// A hard break: the next text starts on a new printed page. A "section" break is a page break that is
// labelled differently (this editor is one flowing page; sections do not change margins or columns).
export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { kind: { default: 'page', rendered: false, parseHTML: (el) => (el.getAttribute('data-page-break') === 'section' ? 'section' : 'page') } };
  },
  parseHTML() { return [{ tag: 'hr[data-page-break]', priority: 1000 }]; },
  renderHTML({ node }) { return ['hr', { 'data-page-break': node.attrs.kind === 'section' ? 'section' : 'page' }]; },
  addCommands() {
    return { insertPageBreak: (kind = 'page') => ({ commands }) => commands.insertContent({ type: 'pageBreak', attrs: { kind } }) };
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

export const PAGE_EXTENSIONS = [PageBreak, Footnote, Citation];
