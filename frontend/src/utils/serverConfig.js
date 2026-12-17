const DEFAULT_FEDORA_URL = 'https://fedora.tailb01a30.ts.net:8443';
const DEFAULT_SECONDARY_URL = 'https://nexus-secondary.onrender.com';
const STORAGE_KEY = 'nexus_server_url';
const SECONDARY_CONFIG_KEY = 'nexus_secondary_config';
const ACTIVE_TARGET_KEY = 'nexus_active_target';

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

export function getPrimaryApiBase() {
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

export function getSecondaryConfig() {
  try {
    const raw = localStorage.getItem(SECONDARY_CONFIG_KEY);
    if (!raw) return { secondaryUrl: DEFAULT_SECONDARY_URL, routingMode: 'auto' };
    const parsed = JSON.parse(raw);
    return {
      secondaryUrl: String(parsed?.secondaryUrl || '').trim().replace(/\/+$/, '') || DEFAULT_SECONDARY_URL,
      routingMode: ['auto', 'primary', 'secondary'].includes(parsed?.routingMode) ? parsed.routingMode : 'auto'
    };
  } catch {
    return { secondaryUrl: DEFAULT_SECONDARY_URL, routingMode: 'auto' };
  }
}

export function saveSecondaryConfig({ secondaryUrl, routingMode } = {}) {
  const next = {
    secondaryUrl: String(secondaryUrl || '').trim().replace(/\/+$/, ''),
    routingMode: ['auto', 'primary', 'secondary'].includes(routingMode) ? routingMode : 'auto'
  };
  try {
    localStorage.setItem(SECONDARY_CONFIG_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function getActiveServerTarget() {
  try {
    const t = sessionStorage.getItem(ACTIVE_TARGET_KEY);
    return t === 'secondary' ? 'secondary' : 'primary';
  } catch {
    return 'primary';
  }
}

export function setActiveServerTarget(target) {
  const next = target === 'secondary' ? 'secondary' : 'primary';
  const prev = getActiveServerTarget();
  try {
    sessionStorage.setItem(ACTIVE_TARGET_KEY, next);
  } catch {}
  return prev !== next;
}

export function isUsingSecondary() {
  if (getActiveServerTarget() !== 'secondary') return false;
  return Boolean(getSecondaryConfig().secondaryUrl);
}

export function getApiBase() {
  if (isUsingSecondary()) {
    return getSecondaryConfig().secondaryUrl;
  }
  return getPrimaryApiBase();
}

export function setCustomServerUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  try {
    if (cleaned) {
      localStorage.setItem(STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    sessionStorage.setItem(ACTIVE_TARGET_KEY, 'primary');
  } catch {}
  return getApiBase();
}

export function resolvePrimaryApiUrl(path) {
  if (!path || typeof path !== 'string') return path;
  if (/^https?:\/\//i.test(path)) return path;
  const base = getPrimaryApiBase();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function resolveApiUrl(path) {
  if (!path || typeof path !== 'string') return path;
  if (/^https?:\/\//i.test(path)) return path;
  const base = getApiBase();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function resolveAuthMediaUrl(path) {
  const full = resolveApiUrl(path);
  if (!full || typeof full !== 'string') return full;
  try {
    const token = localStorage.getItem('nexus_session_token');
    if (token && !/[?&]st=/.test(full)) {
      const sep = full.includes('?') ? '&' : '?';
      return `${full}${sep}st=${encodeURIComponent(token)}`;
    }
  } catch {}
  return full;
}
