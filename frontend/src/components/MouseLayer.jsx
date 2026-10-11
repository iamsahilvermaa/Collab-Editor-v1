import { colorFor } from '../protocol.js';

// Other people's mouse pointers. x is a fraction of the box width; y is a fraction of the full
// scrollable height, so a pointer stays on the same part of the text when someone scrolls.
export default function MouseLayer({ pointers, scrollTop, scrollHeight, width }) {
  if (pointers.length === 0 || !width) return null;
  return (
    <div className="mouse-layer">
      {pointers.map((p) => {
        const color = colorFor(p.id);
        return (
          <div
            key={p.id}
            className="mp"
            style={{ transform: `translate(${p.x * width}px, ${p.y * scrollHeight - scrollTop}px)` }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M1 1l5 13 2-5 5-2z" fill={color} stroke="#fff" strokeWidth="1" strokeLinejoin="round" />
            </svg>
            <b className="mp-tag" style={{ background: color }}>{p.name}</b>
          </div>
        );
      })}
    </div>
  );
}
