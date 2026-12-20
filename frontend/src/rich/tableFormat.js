import { selectedRect, TableMap } from '@tiptap/pm/tables';

// Serialize only the supported values. These attributes are shared by headers and cells.
function choice(name, css, allowed) {
  const key = 'data-' + css;
  return {
    default: null,
    parseHTML: el => {
      const value = el.getAttribute(key) || el.style.getPropertyValue(css);
      return allowed.includes(value) ? value : null;
    },
    renderHTML: attrs => allowed.includes(attrs[name])
      ? { [key]: attrs[name], style: css + ':' + attrs[name] } : {},
  };
}

export const cellLayout = {
  cellPadding: choice('cellPadding', 'padding', ['3px', '6px', '10px', '16px']),
  verticalAlign: choice('verticalAlign', 'vertical-align', ['top','middle','bottom']),
  cellHeight: choice('cellHeight', 'height', ['32px','48px','64px','96px']),
  borderStyle: choice('borderStyle', 'border-style', ['solid','dashed','dotted','double','none']),
  edgeWidths: {
    default: null,
    parseHTML: el => el.getAttribute('data-edges'),
    renderHTML: attrs => {
      if (!/^[01]{4}$/.test(attrs.edgeWidths)) return {};
      const width = ['1px','2px','3px','4px'].includes(attrs.borderWidth) ? attrs.borderWidth : '1px';
      return { 'data-edges': attrs.edgeWidths, style: 'border-width:' + attrs.edgeWidths.split('').map(x => x === '1' ? width : '0').join(' ') };
    },
  },
};

// One transaction for the entire selection, including merged cells. No DOM edits.
export function paintCells(editor, patch, whole = false) {
  if (!editor.isEditable || !editor.isActive('table')) return false;
  const { state, view } = editor;
  const area = selectedRect(state);
  const map = TableMap.get(area.table);
  const rect = whole ? {left:0, top:0, right:map.width, bottom:map.height} : area;
  const tr = state.tr;
  for (const offset of map.cellsInRect(rect)) {
    const pos = area.tableStart + offset;
    const node = state.doc.nodeAt(pos);
    const fields = typeof patch === 'function' ? patch(map.findCell(offset), rect, node) : patch;
    if (Object.keys(fields).some(k => fields[k] !== node.attrs[k])) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...fields });
    }
  }
  if (tr.docChanged) view.dispatch(tr);
  view.focus();
  return true;
}

export function borderPattern(mode) {
  return (cell, rect) => {
    const outside = ['top','right','bottom','left'].map(k => cell[k] === rect[k]);
    const bits = outside.map(edge => Number(mode === 'All' || (mode === 'Outside' && edge) || (mode === 'Inside' && !edge))).join('');
    return {edgeWidths: bits, borderStyle: 'solid'};
  };
}
