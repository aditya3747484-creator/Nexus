import { resolveApiUrl } from './serverConfig.js';
import { getSocket } from './socket.js';

const DEFAULT_RELAY_URL = 'https://nexus-relay.aditya-nexus-2026.workers.dev';

async function probeRelayHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${DEFAULT_RELAY_URL}/relay/health`, {
      method: 'GET',
      signal: controller.signal
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let currentState = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  mode: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  checkedAt: 0
};

const listeners = new Set();
let inFlightProbe = null;
let monitorStarted = false;
let heartbeatTimer = null;

function notify() {
  for (const fn of listeners) {
    try { fn(currentState); } catch {}
  }
}

function setState(nextOnline, nextMode) {
  const changed = currentState.online !== nextOnline || currentState.mode !== nextMode;
  currentState = { online: nextOnline, mode: nextMode, checkedAt: Date.now() };
  if (changed) notify();
}

export function getServerStatus() {
  return currentState;
}

export function subscribeServerStatus(listener) {
  listeners.add(listener);
  try { listener(currentState); } catch {}
  return () => listeners.delete(listener);
}

export function markServerOnline() {
  setState(true, 'online');
}

export async function checkServerHealthNow({ timeoutMs = 1800 } = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setState(false, 'offline');
    return currentState;
  }
  if (inFlightProbe) return inFlightProbe;
  inFlightProbe = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(resolveApiUrl('/api/health'), {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.status === 'ok') {
          setState(true, 'online');
          return currentState;
        }
      }
    } catch {
      // Fedora unreachable
    } finally {
      clearTimeout(timer);
    }
    const relay = await probeRelayHealth();
    setState(false, (relay?.ok || relay?.relay === 'online') ? 'relay' : 'offline');
    return currentState;
  })().finally(() => { inFlightProbe = null; });
  return inFlightProbe;
}

export function markServerOfflineMaybe() {
  checkServerHealthNow({ timeoutMs: 1500 });
}

export function startServerHealthMonitor() {
  if (monitorStarted || typeof window === 'undefined') return;
  monitorStarted = true;
  const socket = getSocket();
  if (socket.connected) setState(true, 'online');
  else checkServerHealthNow({ timeoutMs: 1800 });

  socket.on('connect', () => setState(true, 'online'));
  socket.on('disconnect', () => checkServerHealthNow({ timeoutMs: 1500 }));
  socket.on('connect_error', () => checkServerHealthNow({ timeoutMs: 1500 }));
  window.addEventListener('online', () => checkServerHealthNow({ timeoutMs: 1800 }));
  window.addEventListener('offline', () => setState(false, 'offline'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkServerHealthNow({ timeoutMs: 1800 });
  });
  heartbeatTimer = setInterval(() => {
    if (document.visibilityState === 'visible') checkServerHealthNow({ timeoutMs: 1800 });
  }, 4000);
}
