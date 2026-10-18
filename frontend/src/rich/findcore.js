// Plain-string search used by the rich find plugin (kept free of Tiptap so it can be unit tested).
export function matchesInString(str, term, matchCase = false) {
  if (!term) return [];
  const hay = matchCase ? str : str.toLowerCase();
  const needle = matchCase ? term : term.toLowerCase();
  const out = [];
  let i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) {
    out.push({ index: i, length: needle.length });
    i += needle.length;
  }
  return out;
}

