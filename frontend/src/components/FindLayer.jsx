import { useEffect, useRef } from 'react';

// Highlights every match. Like CursorLayer, it draws an invisible copy of the text that wraps
// exactly like the textarea, with coloured <mark>s where the matches are.
// `reveal` changes when the user jumps to a match; then the page scrolls to it.
// (It does not scroll on other people's edits, so you never lose your place.)
export default function FindLayer({ text, matches, current, width, scrollTop, reveal, onReveal }) {
  const curRef = useRef(null);

  useEffect(() => {
    const el = curRef.current;
    if (el) onReveal(el.offsetTop, el.offsetHeight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  if (!matches.length || !width) return null;

  const parts = [];
  let at = 0;
  matches.forEach((m, i) => {
    if (m.start < at) return;
    if (m.start > at) parts.push(text.slice(at, m.start));
    const isCur = i === current;
    parts.push(
      <mark key={m.start} ref={isCur ? curRef : null} className={`fm ${isCur ? 'cur' : ''}`}>{text.slice(m.start, m.end)}</mark>,
    );
    at = m.end;
  });
  parts.push(text.slice(at));

  return (
    <div className="cursor-layer">
      <div className="cursor-inner" style={{ width, transform: `translateY(${-scrollTop}px)` }}>
        <div className="mirror" aria-hidden="true">{parts}{'​'}</div>
      </div>
    </div>
  );
}
