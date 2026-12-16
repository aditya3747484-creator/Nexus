import {
  getSecondaryConfig,
  isUsingSecondary,
  resolvePrimaryApiUrl,
  saveSecondaryConfig,
  setActiveServerTarget
} from './serverConfig.js';
import { getSocket, resetSocketForServerSwitch } from './socket.js';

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

async function probeHealthEndpoint(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) return { ok: false, data: null };
    const data = await res.json().catch(() => null);
    if (data?.status === 'ok') {
      return { ok: true, data };
    }
    return { ok: false, data };
  } catch {
    return { ok: false, data: null };
  } finally {
    clearTimeout(timer);
  }
}

let currentState = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  mode: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  isSecondary: isUsingSecondary(),
  checkedAt: 0
};

const listeners = new Set();
let inFlightProbe = null;
let monitorStarted = false;
let consecutiveFailures = 0;
let lastPrimaryPolicyCheckAt = 0;

function notify() {
  for (const fn of listeners) {
    try {
      fn(currentState);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function setState(nextOnline, nextMode, nextIsSecondary = isUsingSecondary()) {
  const changed =
    currentState.online !== nextOnline ||
    currentState.mode !== nextMode ||
    currentState.isSecondary !== nextIsSecondary;
  currentState = {
    online: nextOnline,
    mode: nextMode,
    isSecondary: nextIsSecondary,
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
  setState(true, 'online', isUsingSecondary());
}

export function markServerOfflineNow() {
  consecutiveFailures = 2;
  setState(false, 'relay', false);
}

export async function checkServerHealthNow({ timeoutMs = 3500, forceImmediateOffline = false } = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    consecutiveFailures = 2;
    setState(false, 'offline', false);
    return currentState;
  }

  if (inFlightProbe) return inFlightProbe;

  inFlightProbe = (async () => {
    const primaryHealthUrl = resolvePrimaryApiUrl('/api/health');
    let secCfg = getSecondaryConfig();

    // Periodically check Fedora primary even in forced 'secondary' mode so Admin routingMode changes propagate
    const shouldCheckPrimaryPolicy =
      secCfg.routingMode !== 'secondary' || Date.now() - lastPrimaryPolicyCheckAt > 30000;

    if (shouldCheckPrimaryPolicy) {
      lastPrimaryPolicyCheckAt = Date.now();
      const primary = await probeHealthEndpoint(primaryHealthUrl, timeoutMs);
      if (primary.ok) {
        if (primary.data?.secondaryRouting?.secondaryUrl) {
          secCfg = saveSecondaryConfig(primary.data.secondaryRouting);
        }
        const wantSecondary =
          secCfg.routingMode === 'secondary' && Boolean(secCfg.secondaryUrl);
        if (wantSecondary) {
          const sec = await probeHealthEndpoint(`${secCfg.secondaryUrl}/api/health`, 8000);
          if (sec.ok) {
            const switched = setActiveServerTarget('secondary');
            if (switched) resetSocketForServerSwitch();
            consecutiveFailures = 0;
            setState(true, 'online', true);
            return currentState;
          }
        }
        const switched = setActiveServerTarget('primary');
        if (switched) resetSocketForServerSwitch();
        consecutiveFailures = 0;
        setState(true, 'online', Boolean(primary.data?.isSecondaryInstance));
        return currentState;
      }
    }

    // Try Secondary Server when Fedora is offline (auto mode) or forced secondary mode
    if (secCfg.routingMode !== 'primary' && secCfg.secondaryUrl) {
      const sec = await probeHealthEndpoint(`${secCfg.secondaryUrl}/api/health`, 8000);
      if (sec.ok) {
        const switched = setActiveServerTarget('secondary');
        if (switched) resetSocketForServerSwitch();
        consecutiveFailures = 0;
        setState(true, 'online', true);
        return currentState;
      }
    }

    consecutiveFailures += 1;

    // Hysteresis: if we were online, require 2 consecutive failures before dropping to relay/offline
    if (currentState.online && !forceImmediateOffline && consecutiveFailures < 2) {
      setTimeout(() => {
        if (currentState.online && document.visibilityState === 'visible') {
          checkServerHealthNow({ timeoutMs: 2500 });
        }
      }, 1500);
      return currentState;
    }

    setActiveServerTarget('primary');
    const relay = await probeRelayHealth();
    setState(false, relay?.ok || relay?.relay === 'online' ? 'relay' : 'offline', false);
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

  let boundSocket = null;
  const onSockConnect = () => markServerOnline();
  const onSockDisconnect = () => checkServerHealthNow({ timeoutMs: 3000 });
  const attachSocket = (sock) => {
    if (boundSocket && boundSocket !== sock) {
      boundSocket.off('connect', onSockConnect);
      boundSocket.off('disconnect', onSockDisconnect);
      boundSocket.off('connect_error', onSockDisconnect);
    }
    boundSocket = sock;
    if (!sock) return;
    sock.on('connect', onSockConnect);
    sock.on('disconnect', onSockDisconnect);
    sock.on('connect_error', onSockDisconnect);
  };

  const socket = getSocket();
  attachSocket(socket);
  if (socket.connected) {
    markServerOnline();
  } else {
    checkServerHealthNow({ timeoutMs: 3500 });
  }

  window.addEventListener('nexus-server-switched', () => {
    attachSocket(getSocket());
  });

  window.addEventListener('online', () => checkServerHealthNow({ timeoutMs: 3500 }));
  window.addEventListener('offline', () => {
    consecutiveFailures = 2;
    setState(false, 'offline', false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkServerHealthNow({ timeoutMs: 3500 });
    }
  });

  // Poll rapidly (4s) when offline to catch Fedora or Secondary coming up; gently (15s) when online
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
