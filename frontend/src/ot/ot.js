// Client-side OT. Ops: {type:'insert',pos,text} | {type:'delete',pos,len}
// Positions are UTF-16 indexes (same as JS strings and the server).
// Convention: in xform(first, second), `first` was ordered earlier on the
// server. On an insert at the same position, `first` stays left.

export const ins = (pos, text) => ({ type: 'insert', pos, text });
export const del = (pos, len) => ({ type: 'delete', pos, len });

export function applyOp(text, op) {
  if (op.type === 'insert') {
    if (op.pos < 0 || op.pos > text.length) throw new Error('bad insert pos');
    return text.slice(0, op.pos) + op.text + text.slice(op.pos);
  }
  if (op.pos < 0 || op.len < 0 || op.pos + op.len > text.length) {
    throw new Error('bad delete range');
  }
  return text.slice(0, op.pos) + text.slice(op.pos + op.len);
}

export function applyOps(text, ops) {
  return ops.reduce(applyOp, text);
}

// a is earlier, b is later. Returns [aAfterB (list), bAfterA (list)].
function insIns(a, b) {
  if (a.pos <= b.pos) return [[a], [ins(b.pos + a.text.length, b.text)]];
  return [[ins(a.pos + b.text.length, a.text)], [b]];
}

// a = insert, b = delete (any order of arrival; insert always stays put on ties)
function insDel(a, b) {
  const L = a.text.length;
  if (a.pos <= b.pos) return [[a], [del(b.pos + L, b.len)]];
  if (a.pos >= b.pos + b.len) return [[ins(a.pos - b.len, a.text)], [b]];
  const k = a.pos - b.pos; // delete is split around the inserted text
  return [
    [ins(b.pos, a.text)],
    [del(b.pos, k), del(b.pos + L, b.len - k)],
  ];
}

function delDel(a, b) {
  const as = a.pos, ae = a.pos + a.len, bs = b.pos, be = b.pos + b.len;
  const overlap = Math.max(0, Math.min(ae, be) - Math.max(as, bs));
  const shiftA = Math.max(0, Math.min(be, as) - bs);
  const shiftB = Math.max(0, Math.min(ae, bs) - as);
  const a2 = a.len - overlap > 0 ? [del(as - shiftA, a.len - overlap)] : [];
  const b2 = b.len - overlap > 0 ? [del(bs - shiftB, b.len - overlap)] : [];
  return [a2, b2];
}

function xformPair(a, b) {
  if (a.type === 'insert' && b.type === 'insert') return insIns(a, b);
  if (a.type === 'insert') return insDel(a, b);
  if (b.type === 'insert') {
    const [bAfter, aAfter] = insDel(b, a);
    return [aAfter, bAfter];
  }
  return delDel(a, b);
}

// Transform two op lists. A earlier, B later.
// Returns [A' (apply after B), B' (apply after A)].
export function xform(A, B) {
  if (A.length === 0) return [[], B];
  if (B.length === 0) return [A, []];
  if (A.length === 1 && B.length === 1) return xformPair(A[0], B[0]);
  if (A.length > 1) {
    const [a0, ...rest] = A;
    const [a0p, B1] = xform([a0], B);
    const [restp, B2] = xform(rest, B1);
    return [a0p.concat(restp), B2];
  }
  const [b0, ...rest] = B;
  const [A1, b0p] = xform(A, [b0]);
  const [A2, restp] = xform(A1, rest);
  return [A2, b0p.concat(restp)];
}

// Map a caret/selection index through a list of ops applied to the text.
export function transformIndex(index, ops, stickRight = false) {
  let i = index;
  for (const op of ops) {
    if (op.type === 'insert') {
      if (op.pos < i || (op.pos === i && stickRight)) i += op.text.length;
    } else if (op.pos < i) {
      i -= Math.min(op.len, i - op.pos);
    }
  }
  return i;
}

// Turn "old text -> new text" into ops (common prefix / suffix diff).
// Never cuts a surrogate pair in half.
export function diffToOps(oldT, newT) {
  if (oldT === newT) return [];
  const max = Math.min(oldT.length, newT.length);
  let p = 0;
  while (p < max && oldT.charCodeAt(p) === newT.charCodeAt(p)) p++;
  if (p > 0 && isHigh(oldT.charCodeAt(p - 1))) p--;
  let s = 0;
  while (
    s < max - p &&
    oldT.charCodeAt(oldT.length - 1 - s) === newT.charCodeAt(newT.length - 1 - s)
  ) {
    s++;
  }
  if (s > 0 && isLow(oldT.charCodeAt(oldT.length - s))) s--;
  const ops = [];
  const removed = oldT.length - p - s;
  const added = newT.slice(p, newT.length - s);
  if (removed > 0) ops.push(del(p, removed));
  if (added.length > 0) ops.push(ins(p, added));
  return ops;
}
const isHigh = (c) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c) => c >= 0xdc00 && c <= 0xdfff;
