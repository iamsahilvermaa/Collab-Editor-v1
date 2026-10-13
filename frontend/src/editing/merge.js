// Keeping unsaved work safe. No React in here, so it can be tested with plain node.
//
//  * diffHunks(a, b)            "a -> b" as several small ops (not one big replace)
//  * rebaseLocal(base, local, server)
//        I typed `local` on top of `base`; meanwhile the server moved to `server`.
//        Returns ops that, applied to `server`, add my edits without losing theirs.
//  * draft helpers              a copy of unsynced work in localStorage, so a crash,
//                               a closed tab or an expired session does not lose it.
import { applyOps, del, ins, xform } from '../ot/ot.js';

const isHigh = (c) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c) => c >= 0xdc00 && c <= 0xdfff;
const MAX_CELLS = 4_000_000; // line-diff table size limit; above it we fall back to one big hunk

const splitLines = (t) => {
  const out = [];
  let i = 0;
  while (i < t.length) {
    const j = t.indexOf('\n', i);
    const end = j === -1 ? t.length : j + 1;
    out.push(t.slice(i, end)); // keep the newline, so offsets add up exactly
    i = end;
  }
  return out;
};

// Fix a cut so it never lands between the halves of an emoji (surrogate pair).
const safeStart = (t, p) => (p > 0 && p < t.length && isHigh(t.charCodeAt(p - 1)) && isLow(t.charCodeAt(p)) ? p - 1 : p);

/** One common-prefix / common-suffix hunk: [{start, removed, added}] or []. */
function coarse(a, b, offset = 0) {
  if (a === b) return [];
  const max = Math.min(a.length, b.length);
  let p = 0;
  while (p < max && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  p = safeStart(a, p);
  let s = 0;
  while (s < max - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  if (s > 0 && isLow(a.charCodeAt(a.length - s)) && isHigh(a.charCodeAt(a.length - s - 1))) s--;
  return [{ start: offset + p, removed: a.length - p - s, added: b.slice(p, b.length - s) }];
}

/** Line-level hunks of a -> b. Positions refer to the original `a`. */
export function hunks(a, b, refine = true) {
  if (a === b) return [];
  const A = splitLines(a);
  const B = splitLines(b);
  let lo = 0;
  while (lo < A.length && lo < B.length && A[lo] === B[lo]) lo++;
  let hiA = A.length;
  let hiB = B.length;
  while (hiA > lo && hiB > lo && A[hiA - 1] === B[hiB - 1]) { hiA--; hiB--; }
  const n = hiA - lo;
  const m = hiB - lo;
  if (n * m > MAX_CELLS) return coarse(a, b);
  if (n === 0 || m === 0) { // pure insertion or pure deletion of whole lines: exact, no rotation
    const start = A.slice(0, lo).reduce((x, l) => x + l.length, 0);
    return [{ start, removed: A.slice(lo, hiA).reduce((x, l) => x + l.length, 0), added: B.slice(lo, hiB).join('') }];
  }

  // Longest common subsequence of the differing middle, by lines.
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = A[lo + i] === B[lo + j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  const offs = [0];
  for (const line of A) offs.push(offs[offs.length - 1] + line.length);
  const out = [];
  let i = 0;
  let j = 0;
  let cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  while (i < n || j < m) {
    if (i < n && j < m && A[lo + i] === B[lo + j]) { flush(); i++; j++; continue; }
    if (!cur) cur = { start: offs[lo + i], removed: 0, added: '' };
    if (j < m && (i === n || dp[i * w + j + 1] >= dp[(i + 1) * w + j])) { cur.added += B[lo + j]; j++; }
    else { cur.removed += A[lo + i].length; i++; }
  }
  flush();
  if (!refine) return out; // whole-line hunks only
  // Inside a changed block, trim what the two sides share (a one-word edit in a long line).
  const refined = [];
  for (const h of out) {
    const old = a.slice(h.start, h.start + h.removed);
    const tiny = coarse(old, h.added, h.start);
    if (tiny.length) refined.push(tiny[0]); // coarse() never returns more than one
  }
  return refined;
}

/** Hunks (positions in the original text) as sequential ops, last hunk first so positions stay valid. */
function opsFromHunks(hs) {
  const ops = [];
  for (let k = hs.length - 1; k >= 0; k--) {
    const h = hs[k];
    if (h.removed > 0) ops.push(del(h.start, h.removed));
    if (h.added.length > 0) ops.push(ins(h.start, h.added));
  }
  return ops;
}

/** "a -> b" as OT ops. */
export const diffHunks = (a, b) => opsFromHunks(hunks(a, b));

const sameHunk = (x, y) => x.start === y.start && x.removed === y.removed && x.added === y.added;

/**
 * Re-apply unsaved local work on top of a newer server text (3-way merge).
 * base   = last text the server confirmed to me
 * local  = what is on my screen (base + my unsaved edits)
 * server = what the server has now
 * Returns ops to apply to `server`; the result contains my edits and theirs.
 *
 * Two safety rules:
 *  - If an edit hit the very same spot as someone else's, both versions are kept
 *    (a duplicate line is easy to delete; lost text is not recoverable).
 *  - A change of mine that the server already contains, identically, is NOT applied again.
 *    That is what happens when the connection drops after the server took my edit but
 *    before the acknowledgement reached me; without this the text would be doubled.
 */
export function rebaseLocal(base, local, server) {
  if (local === base || local === server) return [];
  const mine = hunks(base, local);
  if (server === base) return opsFromHunks(mine);
  const theirs = hunks(base, server);
  const fresh = mine.filter((h) => !theirs.some((t) => sameHunk(h, t)));
  if (fresh.length === 0) return [];
  const [, mineAfterTheirs] = xform(opsFromHunks(theirs), opsFromHunks(fresh));
  return mineAfterTheirs;
}

/**
 * Rejoin after the SERVER lost accepted edits (it crashed and came back with what it had saved).
 * durable = the text the database held when this browser last heard "saved"; both my text and the
 * server's text grew out of it. Several browsers may be recovering at once, each having seen a
 * slightly different amount, so: 3-way merge from `durable`, and a line I insert that the server
 * text already received at the same spot (another browser restored it first) is not inserted again.
 * Lines under 4 visible characters are always kept: a missing blank line is worse than an extra one.
 */
export function rebaseAfterRestart(durable, local, server) {
  if (local === server) return [];
  const mine = hunks(durable, local, false); // whole lines: two people's different lines must never be cut and glued together
  if (mine.length === 0) return [];
  const theirs = hunks(durable, server, false);
  if (theirs.length === 0) return opsFromHunks(mine);
  const visible = (l) => l.replace(/\s/g, '').length >= 4;
  const fresh = [];
  for (const h of mine) {
    if (theirs.some((t) => sameHunk(h, t))) continue;
    const t = h.removed === 0 ? theirs.find((x) => x.start <= h.start && h.start <= x.start + x.removed) : null;
    if (t) {
      const have = new Map();
      for (const l of splitLines(t.added)) if (visible(l)) have.set(l, (have.get(l) || 0) + 1);
      const rest = splitLines(h.added).filter((l) => {
        const n = have.get(l) || 0;
        if (n > 0 && visible(l)) { have.set(l, n - 1); return false; }
        return true;
      });
      if (rest.length === 0) continue;
      fresh.push({ ...h, added: rest.join('') });
      continue;
    }
    fresh.push(h);
  }
  if (fresh.length === 0) return [];
  const [, mineAfterTheirs] = xform(opsFromHunks(theirs), opsFromHunks(fresh));
  return mineAfterTheirs;
}

/**
 * Last resort when the last saved text is not known: put back every piece of my text that the server
 * text does not have, and delete nothing. Text I had deleted may come back; that is the safer mistake.
 */
export function unionInsert(local, server) {
  if (local === server) return [];
  const adds = hunks(server, local, false).filter((h) => h.added.length > 0).map((h) => ({ start: h.start, removed: 0, added: h.added }));
  return opsFromHunks(adds);
}

// Every piece appears in `text`, in the same order (other people's lines may sit between them).
const inOrder = (pieces, text) => {
  let at = 0;
  for (const piece of pieces) {
    const i = text.indexOf(piece, at);
    if (i === -1) return false;
    at = i + piece.length;
  }
  return true;
};

/**
 * Which text should count as "the last thing the server confirmed to me" when I reconnect?
 * Normally `base`. But if my in-flight edit reached the server and only the acknowledgement
 * was lost, the server text is exactly base + inflight, and the right base is the server text
 * (otherwise my edit would be applied a second time).
 */
export function chooseBase(base, inflight, server) {
  if (!inflight || inflight.length === 0 || server === base) return base;
  let assumed;
  try { assumed = applyOps(base, inflight); } catch { return base; } // inflight no longer fits base
  if (assumed === server) return server;
  // Others edited too. Say "applied" only if the server clearly holds every part of my change.
  const mine = hunks(base, assumed);
  const theirs = hunks(base, server);
  const MIN_PROOF = 6; // a shorter inserted text could be someone else's coincidence; then we prefer a duplicate over a loss
  const held = (h) => theirs.some((t) => t.start <= h.start && h.start + h.removed <= t.start + t.removed
    && (h.added.length === 0 || (h.added.length >= MIN_PROOF && inOrder(splitLines(h.added), t.added))));
  return mine.length > 0 && mine.every(held) ? assumed : base;
}

/** Text you get by applying the rebase, for tests and for showing a preview. */
export const mergedText = (base, local, server) => applyOps(server, rebaseLocal(base, local, server));

// ---------------------------------------------------------------------------------------
// Local drafts (localStorage). A draft exists only while edits are not confirmed by the
// server; it is removed the moment everything is saved.
// ---------------------------------------------------------------------------------------
const PREFIX = 'collab.draft.';
const MAX_AGE_MS = 14 * 24 * 3600 * 1000; // forget drafts older than two weeks
const ALIVE_MS = 12_000; // a draft whose tab pinged within this long ago still belongs to a live tab
export const BEAT_MS = 4_000;
export const MAX_DRAFT_CHARS = 1_500_000; // base + text; keeps us far below the ~5 MB storage quota

const store = () => { try { return window.localStorage; } catch { return null; } };
export const draftKey = (userId, docId, tab) => `${PREFIX}${userId}.${docId}.${tab}`;

/** Save a draft. Returns false when it could not be stored (quota, private mode, too big). */
export function writeDraft(key, draft, s = store()) {
  if (!s) return false;
  if ((draft.base?.length || 0) + (draft.text?.length || 0) > MAX_DRAFT_CHARS) return false;
  try {
    s.setItem(key, JSON.stringify({ ...draft, at: Date.now() }));
    s.setItem(`${key}.beat`, String(Date.now()));
    return true;
  } catch { return false; }
}

export function beatDraft(key, s = store()) {
  if (!s || s.getItem(key) === null) return;
  try { s.setItem(`${key}.beat`, String(Date.now())); } catch { /* ignore */ }
}

/** This tab is going away: mark its draft as no longer owned, so the next load can recover it at once. */
export function releaseDraft(key, s = store()) {
  if (!s || s.getItem(key) === null) return;
  try { s.setItem(`${key}.beat`, '0'); } catch { /* ignore */ }
}

export function clearDraft(key, s = store()) {
  if (!s) return;
  try { s.removeItem(key); s.removeItem(`${key}.beat`); } catch { /* ignore */ }
}

/**
 * Drafts for this user and document that no running tab owns any more (crash, closed
 * tab, killed browser). A draft that a live tab is still working on is left alone,
 * otherwise two tabs would "recover" each other's edits and apply them twice.
 */
export function findOrphanDrafts(userId, docId, ownTab, now = Date.now(), s = store()) {
  if (!s) return [];
  const head = `${PREFIX}${userId}.${docId}.`;
  const found = [];
  const keys = [];
  try { for (let i = 0; i < s.length; i++) keys.push(s.key(i)); } catch { return []; }
  for (const k of keys) {
    if (!k || !k.startsWith(head) || k.endsWith('.beat') || k === draftKey(userId, docId, ownTab)) continue;
    let d;
    try { d = JSON.parse(s.getItem(k)); } catch { d = null; }
    if (!d || typeof d.text !== 'string' || typeof d.base !== 'string') { clearDraft(k, s); continue; }
    if (now - (d.at || 0) > MAX_AGE_MS) { clearDraft(k, s); continue; }
    const raw = s.getItem(`${k}.beat`);
    const beat = raw !== null ? Number(raw) || 0 : d.at || 0; // '0' = released, so not alive
    if (now - beat < ALIVE_MS) continue; // owned by a tab that is still running
    found.push({ key: k, ...d });
  }
  return found.sort((x, y) => (x.at || 0) - (y.at || 0));
}

/** Any draft (even a live tab's) for this user, for the "unsaved changes" warning. */
export const hasAnyDraft = (userId, s = store()) => {
  if (!s) return false;
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(`${PREFIX}${userId}.`) && !k.endsWith('.beat')) return true;
    }
  } catch { /* ignore */ }
  return false;
};

/** Explicit sign-out on a shared computer: remove this user's drafts from the device. */
export function clearUserDrafts(userId, s = store()) {
  if (!s) return;
  const keys = [];
  try { for (let i = 0; i < s.length; i++) keys.push(s.key(i)); } catch { return; }
  for (const k of keys) if (k && k.startsWith(`${PREFIX}${userId}.`)) { try { s.removeItem(k); } catch { /* ignore */ } }
}
