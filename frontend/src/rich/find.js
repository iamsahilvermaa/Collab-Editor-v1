// Find and replace for the rich page: a ProseMirror plugin that highlights matches, plus commands
// to step through them and replace one or all.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { matchesInString } from './findcore.js';

export { matchesInString };

// Matches inside each text block (so a word split by bold/italic is still found).
export function findMatches(doc, term, matchCase) {
  const out = [];
  if (!term) return out;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = '';
    const map = []; // map[i] = document position of character i
    node.forEach((child, offset) => {
      if (child.isText) {
        for (let k = 0; k < child.text.length; k++) map.push(pos + 1 + offset + k);
        text += child.text;
      } else {
        map.push(pos + 1 + offset);
        text += '\uFFFC';
      }
    });
    for (const m of matchesInString(text, term, matchCase)) {
      out.push({ from: map[m.index], to: map[m.index + m.length - 1] + 1 });
    }
    return false;
  });
  return out;
}

export const Search = Extension.create({
  name: 'search',

  addStorage() {
    return { term: '', matchCase: false, current: -1 };
  },

  addProseMirrorPlugins() {
    const ext = this;
    return [
      new Plugin({
        key: new PluginKey('search'),
        props: {
          decorations(state) {
            const { term, matchCase, current } = ext.storage;
            if (!term) return DecorationSet.empty;
            const hits = findMatches(state.doc, term, matchCase);
            return DecorationSet.create(
              state.doc,
              hits.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? 'find-hit current' : 'find-hit' })),
            );
          },
        },
      }),
    ];
  },

  addCommands() {
    return {
      setSearch: (term, matchCase = false) => ({ tr, dispatch }) => {
        this.storage.term = term;
        this.storage.matchCase = matchCase;
        this.storage.current = -1;
        if (dispatch) dispatch(tr.setMeta('search', true)); // an empty transaction refreshes the highlights
        return true;
      },

      // dir = 1 next, -1 previous. Starts from the caret the first time.
      findStep: (dir) => ({ state, tr, dispatch }) => {
        const hits = findMatches(state.doc, this.storage.term, this.storage.matchCase);
        if (!hits.length) return false;
        let i;
        if (this.storage.current < 0 || this.storage.current >= hits.length) {
          const at = state.selection.from;
          if (dir > 0) i = hits.findIndex((m) => m.from >= at);
          else i = hits.reduce((last, m, x) => (m.to <= at ? x : last), -1);
          if (i < 0) i = dir > 0 ? 0 : hits.length - 1;
        } else {
          i = (this.storage.current + dir + hits.length) % hits.length;
        }
        this.storage.current = i;
        if (dispatch) dispatch(tr.setSelection(TextSelection.create(state.doc, hits[i].from, hits[i].to)).scrollIntoView());
        return true;
      },

      replaceCurrent: (text) => ({ state, tr, dispatch }) => {
        const hits = findMatches(state.doc, this.storage.term, this.storage.matchCase);
        const i = this.storage.current;
        if (i < 0 || i >= hits.length) return false;
        if (dispatch) tr.insertText(text, hits[i].from, hits[i].to);
        this.storage.current = i - 1; // the next match slides into this slot; findStep(1) lands on it
        return true;
      },

      replaceAll: (text) => ({ state, tr, dispatch }) => {
        const hits = findMatches(state.doc, this.storage.term, this.storage.matchCase);
        if (!hits.length) return false;
        if (dispatch) for (let k = hits.length - 1; k >= 0; k--) tr.insertText(text, hits[k].from, hits[k].to);
        this.storage.current = -1;
        return true;
      },
    };
  },
});
