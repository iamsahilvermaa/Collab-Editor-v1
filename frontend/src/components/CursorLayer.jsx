import { colorAlpha, colorFor } from '../protocol.js';

// One invisible copy of the document text per remote person. It wraps exactly like the
// textarea, so a zero-width marker placed at their caret index lands where their caret is.
function Mirror({ text, cur }) {
  const s = Math.min(cur.anchor, cur.head);
  const e = Math.max(cur.anchor, cur.head);
  const color = colorFor(cur.id);
  const caret = (
    <span className="rc">
      <i className="rc-bar" style={{ background: color }} />
      <b className="rc-tag" style={{ background: color }}>{cur.name}</b>
    </span>
  );
  const headAtEnd = cur.head >= cur.anchor;
  return (
    <div className="mirror" aria-hidden="true">
      {text.slice(0, s)}
      {!headAtEnd && caret}
      {e > s && <mark style={{ background: colorAlpha(cur.id, 0.3) }}>{text.slice(s, e)}</mark>}
      {headAtEnd && caret}
      {text.slice(e)}
      {'​'}
    </div>
  );
}

export default function CursorLayer({ text, cursors, width, scrollTop }) {
  if (cursors.length === 0 || !width) return null;
  return (
    <div className="cursor-layer">
      <div className="cursor-inner" style={{ width, transform: `translateY(${-scrollTop}px)` }}>
        {cursors.map((c) => <Mirror key={c.id} text={text} cur={c} />)}
      </div>
    </div>
  );
}
