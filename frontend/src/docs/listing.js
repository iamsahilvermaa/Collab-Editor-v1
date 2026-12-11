// Pure helpers for the document list: which documents a view shows, and how they are sorted.
// Kept free of React so it can be tested with plain node.

export const VIEWS = [
  { id: 'all', label: 'All' },
  { id: 'recent', label: 'Recent' },
  { id: 'modified', label: 'Modified' },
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
  { id: 'activity', label: 'Activity' },
];

const RECENT_COUNT = 10;
const time = (v) => (v ? Date.parse(v) || 0 : 0);
const title = (d) => (d.title || 'Untitled').toLowerCase();
const owner = (d) => (d.ownerName || '').toLowerCase();
const isOwner = (d) => (d.role || d.access) === 'OWNER';

/** Server rows use `access`; the UI uses `role`. Normalise once, at the edge. */
export const normalizeDoc = (d) => ({ ...d, role: d.role || d.access || null });

// Activity: the later of the last edit and the newest comment (the server sends `lastActivityAt`).
const activityTime = (d) => Math.max(time(d.lastActivityAt), time(d.updatedAt));
const wasEdited = (d) => time(d.updatedAt) > time(d.createdAt);

const cmp = {
  activity: (a, b) => activityTime(b) - activityTime(a),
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
  else if (view === 'modified') out = out.filter(wasEdited);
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

/** Title or description contains the search text (case-insensitive). */
export const docMatches = (d, q) => {
  const needle = (q || '').trim().toLowerCase();
  if (!needle) return true;
  return title(d).includes(needle) || (d.description || '').toLowerCase().includes(needle);
};

const parentOf = (f) => f.parentId || null;

/** Folders directly inside `parentId` (null = the top level), by name. */
export function childFolders(folders, parentId = null) {
  const want = parentId || null;
  return (folders || [])
    .filter((f) => parentOf(f) === want)
    .sort((a, b) => (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase()));
}

/** The folders from the top level down to `id`, e.g. [Projects, 2026, Reports]. Empty when unknown. */
export function folderPath(folders, id) {
  const byId = new Map((folders || []).map((f) => [f.id, f]));
  const path = [];
  const seen = new Set();
  let cur = id ? byId.get(id) : null;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = parentOf(cur) ? byId.get(parentOf(cur)) : null;
  }
  return path;
}

/** "Projects / 2026 / Reports" */
export const folderLabel = (folders, id) => folderPath(folders, id).map((f) => f.name).join(' / ');

/** All folder IDs that are descendants of `id` (including nested descendants), sorted by ID. */
export function descendantIds(folders, id) {
  const result = [];
  const children = (folders || []).filter((f) => parentOf(f) === (id || null));
  for (const child of children) {
    result.push(child.id);
    result.push(...descendantIds(folders, child.id));
  }
  return result.sort();
}
