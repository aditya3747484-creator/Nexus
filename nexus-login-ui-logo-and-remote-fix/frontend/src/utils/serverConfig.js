const DEFAULT_FEDORA_URL = 'https://fedora.tailb01a30.ts.net:8443';
const STORAGE_KEY = 'nexus_server_url';

export function isNativeApp() {
  try {
    return Boolean(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function isStaticHostedOrigin() {
  try {
    if (typeof window === 'undefined') return false;
    const host = window.location?.hostname || '';
    return host === 'nexus-aditya.pages.dev' || host.endsWith('.pages.dev');
  } catch {
    return false;
  }
}

export function getApiBase() {
  const envBase = (import.meta.env?.VITE_API_BASE || '').trim().replace(/\/+$/, '');
  try {
    const saved = (localStorage.getItem(STORAGE_KEY) || '').trim().replace(/\/+$/, '');
    if (saved) return saved;
  } catch {}
  if (isNativeApp() || isStaticHostedOrigin()) {
    return envBase || DEFAULT_FEDORA_URL;
  }
  return envBase;
}

export function setCustomServerUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  try {
    if (cleaned) {
      localStorage.setItem(STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {}
  return getApiBase();
}

export function resolveApiUrl(path) {
  if (!path || typeof path !== 'string') return path;
  if (/^https?:\/\//i.test(path)) return path;
  const base = getApiBase();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}
