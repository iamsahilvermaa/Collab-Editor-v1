import { normalizeDoc } from './docs/listing.js';

// Thin REST client. Token is kept in sessionStorage (per tab), so two tabs can
// be logged in as two different users for testing.
const KEY = 'collab.token';

export const getToken = () => {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
};
export const setToken = (t) => {
  try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* ignore */ }
};

export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code; // machine-readable reason from the server, e.g. TOTP_REQUIRED
  }
}

async function request(method, path, body) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  let data = null;
  const text = await res.text();
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    const msg = data?.details?.password || (data && (data.message || data.error)) || `HTTP ${res.status}`;
    throw new ApiError(res.status, msg, data?.details?.code);
  }
  return data;
}

const asList = (r) => {
  if (Array.isArray(r)) return r;
  if (r && typeof r === 'object') {
    if (r.content !== undefined) return Array.isArray(r.content) ? r.content : [];
    if (r.items !== undefined) return Array.isArray(r.items) ? r.items : [];
    if (r.versions !== undefined) return Array.isArray(r.versions) ? r.versions : [];
  }
  return [];
};

export const api = {
  login: (email, password, code) =>
    request('POST', '/auth/login', code ? { email, password, code } : { email, password }),
  verifyEmail: (email, code, password) => request('POST', '/auth/verify-email', { email, code, password }),
  forgotPassword: (email) => request('POST', '/auth/forgot-password', { email }),
  resetPassword: (email, code, password) => request('POST', '/auth/reset-password', { email, code, password }),
  forgotEmail: (email) => request('POST', '/auth/forgot-email', { email }),
  startRecoveryEmail: (email, password, code) => request('POST', '/auth/recovery-email/start', { email, password, code }),
  confirmRecoveryEmail: (token) => request('POST', '/auth/recovery-email/confirm', { token }),
  resendVerification: (email) => request('POST', '/auth/resend-verification', { email }),
  updateMe: (displayName) => request('PUT', '/auth/me', { displayName }),
  changePassword: (currentPassword, newPassword) => request('POST', '/auth/password', { currentPassword, newPassword }),
  twoFactorSetup: () => request('POST', '/auth/2fa/setup'),
  twoFactorEnable: (code) => request('POST', '/auth/2fa/enable', { code }),
  twoFactorDisable: (password, code) => request('POST', '/auth/2fa/disable', { password, code }),
  signup: (email, password, displayName) =>
    request('POST', '/auth/signup', displayName ? { email, password, displayName } : { email, password }),
  me: () => request('GET', '/auth/me'),
  listDocs: async (options = {}) => {
    let url = '/documents';
    const params = new URLSearchParams();
    if (options.ownedByMe) params.append('ownedByMe', 'true');
    if (options.sharedWithMe) params.append('sharedWithMe', 'true');
    if (options.limit !== undefined && options.limit !== null) params.append('limit', options.limit.toString());
    if (params.toString()) url += '?' + params.toString();
    return asList(await request('GET', url)).map(normalizeDoc);
  },
  searchDocs: async (q) => asList(await request('GET', `/documents/search?q=${encodeURIComponent(q)}`)).map(normalizeDoc),
  listTrash: async () => asList(await request('GET', '/documents/trash')).map(normalizeDoc),
  getDoc: (id) => request('GET', `/documents/${id}`), // includes the stored HTML copy (seeds documents that predate Yjs)
  createDoc: (title, description = '', content = '', templateName = '') => {
    const body = { title, content, description };
    if (templateName) body.templateName = templateName;
    return request('POST', '/documents', body);
  },
  updateDoc: (id, fields) => request('PATCH', `/documents/${id}`, fields), // {title?, description?}
  duplicateDoc: (id) => request('POST', `/documents/${id}/duplicate`),
  starDoc: (id, on) => request(on ? 'PUT' : 'DELETE', `/documents/${id}/star`),
  deleteDoc: (id) => request('DELETE', `/documents/${id}`), // moves to trash
  restoreDoc: (id) => request('POST', `/documents/${id}/restore`),
  purgeDoc: (id) => request('DELETE', `/documents/${id}/permanent`),
  members: async (id) => asList(await request('GET', `/documents/${id}/members`)),
  removeMember: (id, userId) => request('DELETE', `/documents/${id}/members/${userId}`),
  share: (id, email, role) => request('POST', `/documents/${id}/members`, { email, role }),
  listVersions: async (id) => asList(await request('GET', `/documents/${id}/versions`)),
  getVersion: (id, vid) => request('GET', `/documents/${id}/versions/${vid}`),
  createVersion: (id, label) => request('POST', `/documents/${id}/versions`, { label }),
  restoreVersion: (id, vid) => request('POST', `/documents/${id}/versions/${vid}/restore`),
  moveDoc: (id, folderId) => request('PATCH', `/documents/${id}/folder`, { folderId }),
  listFolders: async () => asList(await request('GET', '/documents/folders')),
  createFolder: (name, parentId) => request('POST', '/documents/folders', { name, parentId }),
  renameFolder: (folderId, name) => request('PATCH', `/documents/folders/${folderId}`, { name }),
  moveFolder: (folderId, parentId) => request('PATCH', `/documents/folders/${folderId}/parent`, { parentId }),
  deleteFolder: (folderId) => request('DELETE', `/documents/folders/${folderId}`),
  createLink: (id, body) => request('POST', `/documents/${id}/links`, body),
  listLinks: async (id) => asList(await request('GET', `/documents/${id}/links`)),
  revokeLink: (id, linkId) => request('DELETE', `/documents/${id}/links/${linkId}`),
  listComments: async (id) => asList(await request('GET', `/documents/${id}/comments`)),
  addComment: (id, body) => request('POST', `/documents/${id}/comments`, body),
  editComment: (id, commentId, body) => request('PATCH', `/documents/${id}/comments/${commentId}`, body),
  deleteComment: (id, commentId) => request('DELETE', `/documents/${id}/comments/${commentId}`),
  resolveComment: (id, commentId, resolved) => request('PATCH', `/documents/${id}/comments/${commentId}/resolve`, { resolved }),

  createInvite: (id, body) => request('POST', `/documents/${id}/invitations`, body),
  listInvites: (id) => request('GET', `/documents/${id}/invitations`),
  revokeInvite: (id, inviteId) => request('DELETE', `/documents/${id}/invitations/${inviteId}`),
  previewInvite: (token) => request('POST', '/invitations/preview', { token }),
  acceptInvite: (token) => request('POST', '/invitations/accept', { token }),
  pendingInvites: () => request('GET', '/invitations/pending'),
  declineInvite: (token) => request('POST', '/invitations/decline', {token}),
  profile: () => request('GET', '/profiles/me'),
  saveProfile: (displayName, bio, avatar) => request('PUT', '/profiles/me', { displayName, bio, avatar }),
  profiles: (id) => request('GET', `/profiles/document/${id}`),
  messages: (id, before) => request('GET', `/documents/${id}/messages${before ? '?before=' + encodeURIComponent(before) : ''}`),
  sendMessage: (id, body) => request('POST', `/documents/${id}/messages`, { body }),
  voiceIce: (id) => request('GET', `/documents/${id}/voice/ice`),

  // Bulk operations
  bulkTrash: (ids) => request('POST', '/documents/bulk/trash', ids),
  bulkRestore: (ids) => request('POST', '/documents/bulk/restore', ids),
  bulkDeletePermanently: (ids) => request('POST', '/documents/bulk/delete', ids),
  bulkMoveToFolder: (ids, folderId) => request('POST', '/documents/bulk/folder', { documentIds: ids, folderId }),
};
