/**
 * API client – the only module that talks HTTP to the backend.
 *
 * - Always JSON in / JSON out.
 * - credentials: 'same-origin' makes the browser send the HttpOnly session
 *   cookie automatically; JavaScript never sees or stores the token.
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const err = payload?.error || {};
    throw new ApiError(res.status, err.code || 'ERROR', err.message || 'Request failed', err.details);
  }
  return payload?.data;
}

const qs = (params = {}) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
};

export const api = {
  // auth
  register: (data) => request('POST', '/auth/register', data),
  login: (data) => request('POST', '/auth/login', data),
  logout: () => request('POST', '/auth/logout'),
  me: () => request('GET', '/auth/me'),

  // profile
  updateProfile: (data) => request('PATCH', '/users/me', data),
  changePassword: (data) => request('PUT', '/users/me/password', data),
  setPreferences: (data) => request('PUT', '/users/me/preferences', data),

  // requests
  listRequests: (params) => request('GET', `/requests${qs(params)}`),
  recentRequests: () => request('GET', '/requests/recent'),
  getRequest: (id) => request('GET', `/requests/${id}`),
  createRequest: (data) => request('POST', '/requests', data),
  updateRequest: (id, data) => request('PATCH', `/requests/${id}`, data),
  changeStatus: (id, status, note) => request('PATCH', `/requests/${id}/status`, { status, note }),
  assignRequest: (id, employeeId) => request('PATCH', `/requests/${id}/assign`, { employeeId }),
  deleteRequest: (id) => request('DELETE', `/requests/${id}`),
  listComments: (id) => request('GET', `/requests/${id}/comments`),
  addComment: (id, body, isInternal) => request('POST', `/requests/${id}/comments`, { body, isInternal }),
  history: (id) => request('GET', `/requests/${id}/history`),

  // admin
  listUsers: (role) => request('GET', `/users${qs({ role })}`),
  changeRole: (id, role) => request('PATCH', `/users/${id}/role`, { role }),
  setUserActive: (id, isActive) => request('PATCH', `/users/${id}/status`, { isActive }),
  stats: () => request('GET', '/admin/stats'),
  authLogs: (params) => request('GET', `/admin/auth-logs${qs(params)}`),
};
