let csrfToken = null;

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export async function apiFetch(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? (method === 'GET' ? 6000 : 12000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(path, {
      ...options,
      method,
      headers,
      credentials: 'include',
      signal: options.signal || controller.signal
    });
  } finally {
    clearTimeout(timer);
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }

  if (path.startsWith('/api/') && !isJson) {
    const err = new Error('API backend unavailable on this host');
    err.status = 502;
    err.isNonJsonApi = true;
    throw err;
  }

  return data;
}
