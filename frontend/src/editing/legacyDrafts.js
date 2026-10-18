// Before the Yjs move the editor kept unsent text in localStorage ("collab.draft.*") so a crash could not
// eat it. Nothing writes or reads those copies any more. This removes what older versions left behind,
// once per page load, so old document text does not sit on a shared computer for no reason.
const PREFIX = 'collab.draft.';

export function clearLegacyDrafts(s = (() => { try { return window.localStorage; } catch { return null; } })()) {
  if (!s) return 0;
  const keys = [];
  try { for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); } } catch { return 0; }
  let n = 0;
  for (const k of keys) { try { s.removeItem(k); n += 1; } catch { /* ignore */ } }
  return n;
}
