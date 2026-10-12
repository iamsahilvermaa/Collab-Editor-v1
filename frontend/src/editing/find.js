// Find & Replace helpers (pure).
import { del, ins } from '../ot/ot.js';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// All matches as [{start, end}], in order. Plain text search (no regex syntax for the user).
export function findMatches(text, query, matchCase = false, cap = 5000) {
  if (!query) return [];
  const re = new RegExp(escape(query), matchCase ? 'gu' : 'giu');
  const out = [];
  let m;
  while ((m = re.exec(text)) && out.length < cap) {
    out.push({ start: m.index, end: m.index + m[0].length });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

// Index of the first match at or after `pos` (wraps to 0).
export function nextIndex(matches, pos) {
  const i = matches.findIndex((m) => m.start >= pos);
  return i === -1 ? 0 : i;
}

// Ops that replace every match. Built from the END so earlier positions stay valid,
// and only the matched text is touched (the rest of the document is not rewritten).
export function replaceOps(matches, replacement) {
  const ops = [];
  for (let i = matches.length - 1; i >= 0; i--) {
    const { start, end } = matches[i];
    ops.push(del(start, end - start));
    if (replacement) ops.push(ins(start, replacement));
  }
  return ops;
}
