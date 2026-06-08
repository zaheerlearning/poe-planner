/**
 * Backend API client for the PoE Planner.
 *
 * Base URL: import.meta.env.VITE_API_BASE if set (e.g. the Render URL when the
 * app is served from Netlify), otherwise '' = same-origin (works when the app
 * is served by the backend itself, or by the local agent).
 *
 * Token persistence: the JWT is kept in localStorage under a single namespaced
 * key. This is the one deliberate storage exception — real accounts require a
 * persisted session. The planner's own calculation state remains in-memory and
 * writes nothing to storage.
 */
const BASE = (import.meta.env && import.meta.env.VITE_API_BASE) || '';
const TOKEN_KEY = 'poe.token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}
export function setToken(t) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode) — session stays in memory only */
  }
}

async function req(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const t = getToken();
    if (t) headers['Authorization'] = `Bearer ${t}`;
  }
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Is the backend running?');
  }
  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }
  if (!res.ok) {
    const msg = data && (data.detail || data.message);
    throw new Error(typeof msg === 'string' ? msg : `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  register: (email, password, display_name = '') =>
    req('/api/auth/register', { method: 'POST', auth: false, body: { email, password, display_name } }),
  login: (email, password) =>
    req('/api/auth/login', { method: 'POST', auth: false, body: { email, password } }),
  me: () => req('/api/auth/me'),

  listPlans: () => req('/api/plans'),
  createPlan: (name, site, data, note = '', diagnostics = null) =>
    req('/api/plans', { method: 'POST', body: { name, site, data, note, diagnostics } }),
  getPlan: (id) => req(`/api/plans/${id}`),
  getVersion: (id, n) => req(`/api/plans/${id}/versions/${n}`),
  saveVersion: (id, data, note = '', diagnostics = null) =>
    req(`/api/plans/${id}/versions`, { method: 'POST', body: { data, note, diagnostics } }),
  diff: (id, frm, to) => req(`/api/plans/${id}/diff?frm=${frm}&to=${to}`),
  restore: (id, n) => req(`/api/plans/${id}/restore/${n}`, { method: 'POST' }),

  version: () => req('/api/version', { auth: false }),
};
