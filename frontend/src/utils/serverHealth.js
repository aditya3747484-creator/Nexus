import { resolveApiUrl } from './serverConfig.js';
import { getSocket } from './socket.js';

const DEFAULT_RELAY_URL = 'https://nexus-relay.aditya-nexus-2026.workers.dev';

async function probeRelayHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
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
let consecutiveFailures = 0;

function notify() {
  for (const fn of listeners) {
    try {
      fn(currentState);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function setState(nextOnline, nextMode) {
  const changed = currentState.online !== nextOnline || currentState.mode !== nextMode;
  currentState = {
    online: nextOnline,
    mode: nextMode,
    checkedAt: Date.now()
  };
  if (changed) notify();
}

export function getServerStatus() {
  return currentState;
}

export function subscribeServerStatus(listener) {
  listeners.add(listener);
  try {
    listener(currentState);
  } catch {
    // Ignore
  }
  return () => listeners.delete(listener);
}

export function markServerOnline() {
  consecutiveFailures = 0;
  setState(true, 'online');
}

export function markServerOfflineNow() {
  consecutiveFailures = 2;
  setState(false, 'relay');
}

export async function checkServerHealthNow({ timeoutMs = 3500, forceImmediateOffline = false } = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    consecutiveFailures = 2;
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
          consecutiveFailures = 0;
          setState(true, 'online');
          return currentState;
        }
      }
    } catch {
      // Probe failed or timed out
    } finally {
      clearTimeout(timer);
    }

    consecutiveFailures += 1;

    // Hysteresis: if we were online, require 2 consecutive failures before dropping to relay/offline
    // so a single slow Tailscale/mobile packet never causes Online <-> Relay ping-pong.
    if (currentState.online && !forceImmediateOffline && consecutiveFailures < 2) {
      setTimeout(() => {
        if (currentState.online && document.visibilityState === 'visible') {
          checkServerHealthNow({ timeoutMs: 2500 });
        }
      }, 1500);
      return currentState;
    }

    const relay = await probeRelayHealth();
    setState(false, relay?.ok || relay?.relay === 'online' ? 'relay' : 'offline');
    return currentState;
  })().finally(() => {
    inFlightProbe = null;
  });

  return inFlightProbe;
}

export function markServerOfflineMaybe() {
  checkServerHealthNow({ timeoutMs: 2500 });
}

export function startServerHealthMonitor() {
  if (monitorStarted || typeof window === 'undefined') return;
  monitorStarted = true;

  const socket = getSocket();
  if (socket.connected) {
    markServerOnline();
  } else {
    checkServerHealthNow({ timeoutMs: 3500 });
  }

  socket.on('connect', () => markServerOnline());
  socket.on('disconnect', () => checkServerHealthNow({ timeoutMs: 3000 }));
  socket.on('connect_error', () => checkServerHealthNow({ timeoutMs: 3000 }));

  window.addEventListener('online', () => checkServerHealthNow({ timeoutMs: 3500 }));
  window.addEventListener('offline', () => {
    consecutiveFailures = 2;
    setState(false, 'offline');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkServerHealthNow({ timeoutMs: 3500 });
    }
  });

  // Poll rapidly (4s) when offline to catch Fedora coming back; gently (15s) when already online
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (!currentState.online) {
      checkServerHealthNow({ timeoutMs: 3000 });
    }
  }, 4000);

  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (currentState.online) {
      checkServerHealthNow({ timeoutMs: 3500 });
    }
  }, 15000);
}
