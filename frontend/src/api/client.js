import { resolveApiUrl, resolvePrimaryApiUrl } from '../utils/serverConfig.js';
import { getServerStatus, markServerOnline, markServerOfflineMaybe } from '../utils/serverHealth.js';

let csrfToken = null;
const SESSION_TOKEN_KEY = 'nexus_session_token';
let sessionToken = (() => {
  try { return localStorage.getItem(SESSION_TOKEN_KEY) || null; } catch { return null; }
})();

export function getSessionToken() {
  return sessionToken;
}

export function setSessionToken(token) {
  sessionToken = token || null;
  try {
    if (sessionToken) localStorage.setItem(SESSION_TOKEN_KEY, sessionToken);
    else localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {}
}
let csrfRefreshPromise = null;

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export async function refreshCsrfToken(usePrimary = false) {
  if (!csrfRefreshPromise) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    csrfRefreshPromise = fetch(usePrimary ? resolvePrimaryApiUrl('/api/auth/me') : resolveApiUrl('/api/auth/me'), {
      method: 'GET',
      credentials: 'include',
      headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : undefined,
      signal: ctrl.signal
    })
      .then(async (r) => {
        if (!r.ok) return null;
        const ct = r.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        const data = await r.json();
        if (data?.authenticated) {
          if (data.sessionToken) setSessionToken(data.sessionToken);
          if (data.csrfToken) csrfToken = data.csrfToken;
          return csrfToken;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        clearTimeout(t);
        csrfRefreshPromise = null;
      });
  }
  return csrfRefreshPromise;
}

async function singleFetch(path, options, method, headers, timeoutMs, usePrimary = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(usePrimary ? resolvePrimaryApiUrl(path) : resolveApiUrl(path), {
      ...options,
      method,
      headers,
      credentials: 'include',
      signal: options.signal || controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const isPublicAuth = path === '/api/auth/login' || path === '/api/auth/recovery/reset';
  const usePrimary = Boolean(options.usePrimary);

  if (isMutation && !isPublicAuth && !csrfToken) {
    await refreshCsrfToken(usePrimary);
  }

  const buildHeaders = () => {
    const h = new Headers(options.headers || {});
    if (options.body && !h.has('Content-Type')) {
      h.set('Content-Type', 'application/json');
    }
    if (sessionToken && !h.has('Authorization')) {
      h.set('Authorization', `Bearer ${sessionToken}`);
    }
    if (isMutation && csrfToken) {
      h.set('X-CSRF-Token', csrfToken);
    }
    return h;
  };

  const knownOnline = getServerStatus().online;
  const timeoutMs = options.timeoutMs ?? (knownOnline ? (method === 'GET' ? 9000 : 14000) : 4500);

  let res;
  try {
    res = await singleFetch(path, options, method, buildHeaders(), timeoutMs, usePrimary);
  } catch (err) {
    // Automatic 1-retry on transient GET network/Tailscale blips on mobile
    if (!(err?.name === 'AbortError' && options.signal?.aborted)) markServerOfflineMaybe();
    if (method === 'GET' && knownOnline && !options.signal) {
      await new Promise((r) => setTimeout(r, 600));
      res = await singleFetch(path, options, method, buildHeaders(), timeoutMs, usePrimary);
    } else {
      throw err;
    }
  }

  let contentType = res.headers.get('content-type') || '';
  let isJson = contentType.includes('application/json');
  let data = isJson ? await res.json() : null;

  // Auto-recover from missing/stale CSRF token (e.g. after offline startup or server restart)
  if (
    res.status === 403 &&
    isMutation &&
    !isPublicAuth &&
    typeof data?.error === 'string' &&
    data.error.toLowerCase().includes('csrf')
  ) {
    const fresh = await refreshCsrfToken(usePrimary);
    if (fresh) {
      res = await singleFetch(path, options, method, buildHeaders(), timeoutMs, usePrimary);
      contentType = res.headers.get('content-type') || '';
      isJson = contentType.includes('application/json');
      data = isJson ? await res.json() : null;
    }
  }

  if (res.ok && path.startsWith('/api/')) {
    markServerOnline();
  }

  if (!res.ok) {
    const isPasswordCheck =
      path === '/api/auth/login' ||
      path === '/api/auth/recovery/reset' ||
      path === '/api/auth/change-password';
    if (res.status === 401 && !isPasswordCheck && typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('nexus:session-expired', { detail: { path, status: 401 } }));
      } catch {}
    }
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    if (data?.requires2FA) err.requires2FA = true;
    throw err;
  }

  if (path.startsWith('/api/') && !isJson) {
    const err = new Error('API backend unavailable on this host');
    markServerOfflineMaybe();
    err.status = 502;
    err.isNonJsonApi = true;
    throw err;
  }

  if (path.startsWith('/api/')) {
    markServerOnline();
  }

  return data;
}

export function apiFetchPrimary(path, options = {}) {
  return apiFetch(path, { ...options, usePrimary: true });
}
