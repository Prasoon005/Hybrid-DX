// Talking to the backend, and who is signed in.

const TOKEN = 'hdx-token';
const USER = 'hdx-user';

export class ApiError extends Error {
  constructor(status, detail) {
    super(typeof detail === 'string' ? detail : (detail && detail.message) || 'Request failed');
    this.status = status;
    this.detail = detail;
  }
}

function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key, v) { try { v == null ? localStorage.removeItem(key) : localStorage.setItem(key, v); } catch { /* private mode */ } }

// This visit's results (Compare) belong to whoever is signed in: wipe them on any change.
function clearResults() {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith('hdx-history-')).forEach((k) => sessionStorage.removeItem(k)); }
  catch { /* storage unavailable */ }
}

const listeners = new Set();
export const session = {
  token: read(TOKEN),
  user: (() => { try { return JSON.parse(read(USER) || 'null'); } catch { return null; } })(),
  signIn(token, user) { if (!this.user || this.user.id !== user.id) clearResults(); this.token = token; this.user = user; write(TOKEN, token); write(USER, JSON.stringify(user)); listeners.forEach((f) => f(user)); },
  signOut() { clearResults(); this.token = null; this.user = null; write(TOKEN, null); write(USER, null); listeners.forEach((f) => f(null)); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};

export async function api(path, { method = 'GET', json, form, raw = false, signal } = {}) {
  const headers = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (form) body = form;
  if (body !== undefined && method === 'GET') method = 'POST';

  const res = await fetch(path, { method, headers, body, signal });
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail; } catch { /* not JSON */ }
    if (res.status === 401 && path === '/api/auth/me') session.signOut();
    throw new ApiError(res.status, detail);
  }
  return raw ? res : res.json();
}

// Check a stored token once at start-up; a bad or expired one signs out quietly.
export async function verifySession() {
  if (!session.token) return;
  try { const me = await api('/api/auth/me'); session.signIn(session.token, me); }
  catch (e) { if (e.status !== 401) console.warn('Could not verify session', e); }
}

let modulesCache;
export function getModules() {
  modulesCache ||= api('/api/modules').catch((e) => { modulesCache = null; throw e; });
  return modulesCache;
}
