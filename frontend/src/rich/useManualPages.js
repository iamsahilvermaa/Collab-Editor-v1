// Screen layout for explicit page/section breaks. The spacers live only in the views:
// ProseMirror, Yjs, saved HTML and print continue to use the existing pageBreak node.
import { useEffect } from 'react';

export function useManualPages(editor) {
  useEffect(() => {
    if (!editor || editor.isDestroyed) return undefined;
    const content = editor.view.dom;
    const root = content.closest('.rich-root');
    const paper = content.closest('.rich-paper.sized');
    if (!root || !paper) return undefined;
    const win = content.ownerDocument.defaultView;
    let frame = 0;
    const px = value => Number.parseFloat(value) || 0;
    const setPx = (el, key, number) => {
      const next = `${Math.max(0, Math.round(number))}px`;
      if (el.style.getPropertyValue(key) !== next) el.style.setProperty(key, next);
    };
    const measure = () => {
      frame = 0;
      const markers = [...content.querySelectorAll(':scope > hr[data-page-break]')];
      if (!markers.length) { root.style.removeProperty('--last-page-fill'); return; }
      const style = win.getComputedStyle(paper);
      const paperBox = paper.getBoundingClientRect();
      const pageHeight = px(style.minHeight);
      if (!pageHeight || !paperBox.width) return;
      const bottom = px(style.paddingBottom);
      let pageTop = paperBox.top;
      for (const [index, marker] of markers.entries()) {
        const edge = marker.getBoundingClientRect().top;
        const gapTop = Math.max(edge + bottom, pageTop + pageHeight);
        setPx(marker, '--page-remainder', gapTop - edge);
        const label = marker.getAttribute('data-label');
        const caption = `Page ${index + 2}${label ? ` · ${label}` : ''}`;
        if (marker.dataset.nextPage !== caption) marker.dataset.nextPage = caption;
        pageTop = gapTop + px(win.getComputedStyle(marker).getPropertyValue('--page-gutter'));
      }
      setPx(root, '--last-page-fill', pageTop + pageHeight - root.getBoundingClientRect().bottom
        + px(root.style.getPropertyValue('--last-page-fill')) - bottom);
    };
    const schedule = () => { if (!frame) frame = win.requestAnimationFrame(measure); };
    const resize = new win.ResizeObserver(schedule);
    resize.observe(content);
    resize.observe(paper);
    const attrs = new win.MutationObserver(schedule);
    attrs.observe(paper, { attributes: true, attributeFilter: ['class', 'style'] });
    content.addEventListener('load', schedule, true);
    editor.on('transaction', schedule);
    schedule();
    return () => {
      if (frame) win.cancelAnimationFrame(frame);
      resize.disconnect();
      attrs.disconnect();
      content.removeEventListener('load', schedule, true);
      editor.off('transaction', schedule);
      root.style.removeProperty('--last-page-fill');
    };
  }, [editor]);
}

export function addDocumentPage(editor) {
  if (!editor?.isEditable || editor.isDestroyed || !editor.commands.appendPage()) return;
  editor.commands.focus(undefined, { scrollIntoView: false });
  const win = editor.view.dom.ownerDocument.defaultView;
  const newPage = editor.view.dom.lastElementChild;
  // Let the editor position the cursor and the screen layout establish the page gap.
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
    if (!editor.isDestroyed && newPage?.isConnected) newPage.scrollIntoView({ block: 'nearest' });
  }));
}
