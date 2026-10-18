import { useEffect, useState } from 'react';
import { colorFor } from '../protocol.js';

// Other people's mouse pointers, carried by Yjs awareness (the same channel as names and typing).
// Each person publishes { x, y } as a fraction of the page width and pixels from the top of the page,
// so a pointer stays on the same part of the text whatever each person's window size or scroll is.
const SEND_MS = 80; // at most ~12 pointer updates a second

export default function PointerLayer({ provider, paperRef }) {
  const [others, setOthers] = useState([]);

  // Publish my pointer.
  useEffect(() => {
    const paper = paperRef.current;
    if (!provider || !paper) return undefined;
    const area = paper.parentElement || paper; // the whole scroll area, so the grey margins count too
    const aw = provider.awareness;
    let timer = null;
    let last = 0;
    let pending; // undefined = nothing to send, null = pointer left, object = new position
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        if (pending !== undefined) { aw.setLocalStateField('pointer', pending); pending = undefined; }
      }, Math.max(0, SEND_MS - (Date.now() - last)));
    };
    const onMove = (e) => {
      const r = paper.getBoundingClientRect();
      if (!r.width) return;
      pending = { x: Math.round(((e.clientX - r.left) / r.width) * 10000) / 10000, y: Math.round(e.clientY - r.top) };
      schedule();
    };
    const onLeave = () => { pending = null; schedule(); };
    area.addEventListener('mousemove', onMove);
    area.addEventListener('mouseleave', onLeave);
    return () => {
      area.removeEventListener('mousemove', onMove);
      area.removeEventListener('mouseleave', onLeave);
      clearTimeout(timer);
      aw.setLocalStateField('pointer', null);
    };
  }, [provider, paperRef]);

  // Draw everybody else's.
  useEffect(() => {
    if (!provider) return undefined;
    const aw = provider.awareness;
    let raf = 0;
    const read = () => {
      raf = 0;
      const list = [];
      for (const [cid, st] of aw.getStates()) {
        if (cid === aw.clientID) continue;
        const p = st?.pointer;
        const who = st?.presence;
        if (!p || !who || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        list.push({ cid, uid: who.id, name: who.name || 'Someone', x: Math.max(-0.2, Math.min(1.2, p.x)), y: Math.max(0, Math.min(200000, p.y)) });
      }
      setOthers(list);
    };
    const onChange = () => { if (!raf) raf = requestAnimationFrame(read); };
    aw.on('change', onChange);
    read();
    return () => { aw.off('change', onChange); if (raf) cancelAnimationFrame(raf); setOthers([]); };
  }, [provider]);

  if (!others.length) return null;
  return (
    <div className="mouse-layer" aria-hidden="true">
      {others.map((p) => {
        const color = colorFor(p.uid || p.cid);
        return (
          <div key={p.cid} className="mp" style={{ left: `${p.x * 100}%`, top: `${p.y}px` }}>
            <svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 1l5 13 2-5 5-2z" fill={color} stroke="#fff" strokeWidth="1" strokeLinejoin="round" /></svg>
            <b className="mp-tag" style={{ background: color }}>{p.name}</b>
          </div>
        );
      })}
    </div>
  );
}
