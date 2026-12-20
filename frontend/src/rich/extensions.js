import {positionAttribute} from './imagePlacement.js';
import { cellLayout } from './tableFormat.js';
// The editor's extensions. Everything the dock can do is registered here.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import FontFamily from '@tiptap/extension-font-family';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Placeholder from '@tiptap/extension-placeholder';

import { ALIGN_CSS } from '../editing/format.js';
import { makeSlugger } from '../editing/textutil.js';
import { Search } from './find.js';
import { PAGE_EXTENSIONS } from './pageNodes.js';

const BLOCKS = ['paragraph', 'heading'];

// Font size on a text range (a textStyle mark attribute), e.g. "18px".
export const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() { return { types: ['textStyle'] }; },
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el) => el.style.fontSize || null,
          renderHTML: (attrs) => (attrs.fontSize ? { style: `font-size:${attrs.fontSize}` } : {}),
        },
      },
    }];
  },
  addCommands() {
    return {
      setFontSize: (size) => ({ chain }) => chain().setMark('textStyle', { fontSize: size }).run(),
      unsetFontSize: () => ({ chain }) => chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

// Per-paragraph line spacing, indent level and text direction (paragraphs and headings).
export const BlockStyle = Extension.create({
  name: 'blockStyle',
  addGlobalAttributes() {
    return [{
      types: BLOCKS,
      attributes: {
        lineHeight: {
          default: null,
          parseHTML: (el) => el.style.lineHeight || null,
          renderHTML: (a) => (a.lineHeight ? { style: `line-height:${a.lineHeight}` } : {}),
        },
        indent: {
          default: 0,
          parseHTML: (el) => parseInt(el.getAttribute('data-indent') || '0', 10) || 0,
          renderHTML: (a) => (a.indent ? { 'data-indent': a.indent, style: `margin-left:${a.indent * 2}em` } : {}),
        },
        dir: {
          default: null,
          parseHTML: (el) => el.getAttribute('dir') || null,
          renderHTML: (a) => (a.dir ? { dir: a.dir } : {}),
        },
        indentRight: {
          default: 0,
          parseHTML: (el) => parseInt(el.getAttribute('data-indent-right') || '0', 10) || 0,
          renderHTML: (a) => (a.indentRight ? { 'data-indent-right': a.indentRight, style: `margin-right:${a.indentRight * 2}em` } : {}),
        },
        keepTogether: {
          default: false,
          parseHTML: (el) => el.getAttribute('data-keep-together') === '1',
          renderHTML: (a) => (a.keepTogether ? { 'data-keep-together': '1' } : {}),
        },
        keepNext: {
          default: false,
          parseHTML: (el) => el.getAttribute('data-keep-next') === '1',
          renderHTML: (a) => (a.keepNext ? { 'data-keep-next': '1' } : {}),
        },
        preventPageBreakInside: {
          default: false,
          parseHTML: (el) => el.getAttribute('data-prevent-page-break-inside') === '1',
          renderHTML: (a) => (a.preventPageBreakInside ? { 'data-prevent-page-break-inside': '1' } : {}),
        },
        marginTop: {
          default: null,
          parseHTML: (el) => el.style.marginTop || null,
          renderHTML: (a) => (a.marginTop ? { style: `margin-top:${a.marginTop}` } : {}),
        },
        marginBottom: {
          default: null,
          parseHTML: (el) => el.style.marginBottom || null,
          renderHTML: (a) => (a.marginBottom ? { style: `margin-bottom:${a.marginBottom}` } : {}),
        },
        firstLine: {
          default: false,
          parseHTML: (el) => el.getAttribute('data-first-line') === '1',
          renderHTML: (a) => (a.firstLine ? { 'data-first-line': '1', style: 'text-indent:2em' } : {}),
        },
      },
    }, {
      types: ['paragraph'],
      attributes: {
        docStyle: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-doc-style') || null,
          renderHTML: (a) => (a.docStyle ? { 'data-doc-style': a.docStyle } : {}),
        },
      },
    }];
  },
  addCommands() {
    return {
      setLineHeight: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { lineHeight: value })).some(Boolean),
      setKeepTogether: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { keepTogether: !!value })).some(Boolean),
      setKeepNext: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { keepNext: !!value })).some(Boolean),
      setFirstLine: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { firstLine: !!value })).some(Boolean),
      setDocStyle: (value) => ({ commands }) => commands.updateAttributes('paragraph', { docStyle: value || null }),
      setDirection: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { dir: value })).some(Boolean),
      setPreventPageBreakInside: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { preventPageBreakInside: !!value })).some(Boolean),
      setMarginTop: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { marginTop: value })).some(Boolean),
      setMarginBottom: (value) => ({ commands }) => BLOCKS.map((t) => commands.updateAttributes(t, { marginBottom: value })).some(Boolean),
      changeIndent: (delta, key = 'indent') => ({ state, tr, dispatch }) => {
        let changed = false;
        state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
          if (!BLOCKS.includes(node.type.name)) return true;
          const next = Math.max(0, Math.min(8, (node.attrs[key] || 0) + delta));
          if (next !== (node.attrs[key] || 0)) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, [key]: next });
            changed = true;
          }
          return false;
        });
        if (changed && dispatch) dispatch(tr);
        return changed;
      },
    };
  },
});

// Every heading carries an id made from its text ("Big idea" -> "big-idea"), so links such as
// #big-idea (the table of contents) can jump to it. Ids are kept in step as headings change.
export const HeadingIds = Extension.create({
  name: 'headingIds',
  addGlobalAttributes() {
    return [{
      types: ['heading'],
      attributes: {
        id: {
          default: null,
          parseHTML: (el) => el.getAttribute('id'),
          renderHTML: (a) => (a.id ? { id: a.id } : {}),
        },
      },
    }];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('headingIds'),
        appendTransaction: (transactions, oldState, newState) => {
          if (!transactions.some((t) => t.docChanged)) return null;
          const slug = makeSlugger();
          const tr = newState.tr;
          let changed = false;
          newState.doc.descendants((node, pos) => {
            if (node.type.name !== 'heading') return !node.isTextblock; // do not walk into paragraph text
            const id = slug(node.textContent);
            if (node.attrs.id !== id) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, id });
              changed = true;
            }
            return false;
          });
          return changed ? tr.setMeta('addToHistory', false) : null;
        },
      }),
    ];
  },
});

const cellBackground = {
  backgroundColor: {
    default: null,
    parseHTML: (el) => el.getAttribute('data-bg') || el.style.backgroundColor || null,
    renderHTML: (a) => (a.backgroundColor ? { 'data-bg': a.backgroundColor, style: `background-color:${a.backgroundColor}` } : {}),
  },
};

const cellBorder = {
  borderColor: {
    default: null,
    parseHTML: (el) => el.getAttribute('data-border') || null,
    renderHTML: (a) => (a.borderColor ? { 'data-border': a.borderColor, style: `border-color:${a.borderColor}` } : {}),
  },
};

const cellBorderWidth = {
  borderWidth: {
    default: null,
    parseHTML: (el) => el.getAttribute('data-border-width') || null,
    renderHTML: (a) => (a.borderWidth ? { 'data-border-width': a.borderWidth, style: `border-width:${a.borderWidth}` } : {}),
  },
};

const Cell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellBackground, ...cellBorder, ...cellBorderWidth, ...cellLayout }; } });
const HeaderCell = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellBackground, ...cellBorder, ...cellBorderWidth, ...cellLayout }; } });

// Images: width (25/50/75/100 %) and alignment/wrapping are real attributes, written into the
// HTML as inline style too, so print and other viewers show the same layout.
const RichImage = Image.configure({ inline: false, allowBase64: true }).extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      placement:positionAttribute,
      flipX:{default:false,parseHTML:el=>el.hasAttribute('data-flip-x'),renderHTML:a=>a.flipX?{'data-flip-x':'1'}:{}},
      flipY:{default:false,parseHTML:el=>el.hasAttribute('data-flip-y'),renderHTML:a=>a.flipY?{'data-flip-y':'1'}:{}},
      rotation:{default:0,parseHTML:el=>Number(el.getAttribute('data-rotation'))||0,renderHTML:a=>{
        const rotation=[90,180,270].includes(a.rotation)?a.rotation:0;
        return rotation||a.flipX||a.flipY?{'data-rotation':rotation,style:'transform:scale('+(a.flipX?-1:1)+','+(a.flipY?-1:1)+') rotate('+rotation+'deg)'}:{};
      }},
      radius: { default: null, parseHTML: el => el.getAttribute('data-radius'),
        renderHTML: a => ['0px','4px','12px','24px'].includes(a.radius) ? {'data-radius':a.radius,style:'border-radius:'+a.radius} : {} },
      framed: { default: false, parseHTML: el => el.hasAttribute('data-framed'),
        renderHTML: a => a.framed ? {'data-framed':'yes',style:'border:2px solid #7560ce'} : {} },
      width: {
        default: '100%',
        parseHTML: (el) => el.getAttribute('data-width') || '100%',
        renderHTML: (a) => ({ 'data-width': a.width, style: `width:${a.width};max-width:100%;height:auto;` }),
      },
      align: {
        default: 'center',
        parseHTML: (el) => el.getAttribute('data-align') || 'center',
        renderHTML: (a) => ({ 'data-align': a.align, style: a.placement ? '' : ALIGN_CSS[a.align] || ALIGN_CSS.center }),
      },
    };
  },
});

// `history: false` when Yjs is on: Yjs keeps its own undo history, one per person.
export function buildExtensions({ history = true } = {}) {
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, codeBlock: { HTMLAttributes: { class: 'code-block' } }, history: history ? {} : false }),
    ...PAGE_EXTENSIONS,
    Underline,
    Subscript,
    Superscript,
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: BLOCKS }),
    BlockStyle,
    HeadingIds,
    Search,
    Link.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
    }),
    RichImage,
    Table.configure({ resizable: true }),
    TableRow,
    HeaderCell,
    Cell,
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: 'Start writing. Everything you format shows up right here.' }),
  ];
}
