// Word-level comparison of two texts, for "what changed since this version".
// Returns parts: { type: 'same' | 'add' | 'del', text }. Line breaks are kept as their own tokens.

const tokens = (text) => String(text ?? '').match(/\S+|\n/g) || [];

export function diffWords(oldText, newText) {
  const a = tokens(oldText);
  const b = tokens(newText);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const ops = [];
  for (let i = 0; i < start; i++) ops.push(['same', a[i]]);

  if (midA.length * midB.length > 4_000_000) {
    // too big for an exact diff: show the whole middle as removed then added
    midA.forEach((t) => ops.push(['del', t]));
    midB.forEach((t) => ops.push(['add', t]));
  } else {
    const n = midA.length;
    const m = midB.length;
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * w + j] = midA[i] === midB[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { ops.push(['same', midA[i]]); i++; j++; }
      else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) { ops.push(['del', midA[i]]); i++; }
      else { ops.push(['add', midB[j]]); j++; }
    }
    while (i < n) ops.push(['del', midA[i++]]);
    while (j < m) ops.push(['add', midB[j++]]);
  }
  for (let i = endA; i < a.length; i++) ops.push(['same', a[i]]);

  // merge runs of the same type into one part
  const parts = [];
  for (const [type, tok] of ops) {
    const last = parts[parts.length - 1];
    if (last && last.type === type && tok !== '\n' && !last.text.endsWith('\n')) last.text += ` ${tok}`;
    else parts.push({ type, text: tok });
  }
  return parts;
}

export const changeCount = (parts) => parts.filter((p) => p.type !== 'same').length;
