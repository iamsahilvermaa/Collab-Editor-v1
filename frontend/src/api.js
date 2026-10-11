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
  constructor(status, message) {
    super(message);
    this.status = status;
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
    const msg = (data && (data.message || data.error)) || `HTTP ${res.status}`;
    throw new ApiError(res.status, msg);
  }
  return data;
}

const asList = (r) => (Array.isArray(r) ? r : r?.content || r?.items || r?.versions || []);

export const api = {
  login: (email, password) => request('POST', '/auth/login', { email, password }),
  signup: (email, password, displayName) =>
    request('POST', '/auth/signup', displayName ? { email, password, displayName } : { email, password }),
  me: () => request('GET', '/auth/me'),
  listDocs: async () => asList(await request('GET', '/documents')),
  createDoc: (title) => request('POST', '/documents', { title, content: '' }),
  deleteDoc: (id) => request('DELETE', `/documents/${id}`),
  share: (id, email, role) => request('POST', `/documents/${id}/members`, { email, role }),
  listVersions: async (id) => asList(await request('GET', `/documents/${id}/versions`)),
  getVersion: (id, vid) => request('GET', `/documents/${id}/versions/${vid}`),
  createVersion: (id, label) => request('POST', `/documents/${id}/versions`, { label }),
  restoreVersion: (id, vid) => request('POST', `/documents/${id}/versions/${vid}/restore`),
};
