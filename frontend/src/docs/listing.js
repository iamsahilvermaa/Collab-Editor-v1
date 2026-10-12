// Pure helpers for the document list: which documents a view shows, and how they are sorted.
// Kept free of React so it can be tested with plain node.

export const VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'recent', label: 'Recent' },
  { id: 'starred', label: 'Starred' },
  { id: 'mine', label: 'Owned by me' },
  { id: 'shared', label: 'Shared with me' },
  { id: 'trash', label: 'Trash' },
];

export const SORTS = [
  { id: 'modified', label: 'Last modified' },
  { id: 'created', label: 'Date created' },
  { id: 'name', label: 'Name' },
  { id: 'owner', label: 'Owner' },
];

const RECENT_COUNT = 10;
const time = (v) => (v ? Date.parse(v) || 0 : 0);
const title = (d) => (d.title || 'Untitled').toLowerCase();
const owner = (d) => (d.ownerName || '').toLowerCase();
const isOwner = (d) => (d.role || d.access) === 'OWNER';

/** Server rows use `access`; the UI uses `role`. Normalise once, at the edge. */
export const normalizeDoc = (d) => ({ ...d, role: d.role || d.access || null });

const cmp = {
  modified: (a, b) => time(b.updatedAt) - time(a.updatedAt),
  created: (a, b) => time(b.createdAt) - time(a.createdAt),
  name: (a, b) => title(a).localeCompare(title(b)),
  owner: (a, b) => owner(a).localeCompare(owner(b)) || title(a).localeCompare(title(b)),
};

export function sortDocs(docs, key = 'modified') {
  return [...docs].sort(cmp[key] || cmp.modified);
}

/** Documents for one view, matching the search text (title or description), sorted. */
export function visibleDocs(docs, { view = 'all', query = '', sort = 'modified' } = {}) {
  const q = query.trim().toLowerCase();
  let out = docs || [];
  if (view === 'starred') out = out.filter((d) => d.starred);
  else if (view === 'mine') out = out.filter(isOwner);
  else if (view === 'shared') out = out.filter((d) => !isOwner(d));
  if (q) out = out.filter((d) => title(d).includes(q) || (d.description || '').toLowerCase().includes(q));
  if (view === 'recent') return sortDocs(out, 'modified').slice(0, RECENT_COUNT);
  return sortDocs(out, sort);
}

/** "3:05 PM" for today, otherwise "12 Oct 2026". */
export function fmtWhen(iso, now = new Date()) {
  const t = time(iso);
  if (!t) return '';
  const d = new Date(t);
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}
