import {
  getSecondaryConfig,
  isUsingSecondary,
  resolvePrimaryApiUrl,
  saveSecondaryConfig,
  setActiveServerTarget
} from './serverConfig.js';
import { getSocket, resetSocketForServerSwitch } from './socket.js';

const DEFAULT_RELAY_URL = 'https://nexus-relay.aditya-nexus-2026.workers.dev';
const PRIMARY_PROBE_TIMEOUT_MS = 6000;
const PRIMARY_FAILURES_BEFORE_FAILOVER = 3;

async function probeRelayHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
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
let primaryConsecutiveFailures = 0;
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
  if (!isUsingSecondary()) {
    primaryConsecutiveFailures = 0;
  }
  setState(true, 'online', isUsingSecondary());
}

export function markServerOfflineNow() {
  consecutiveFailures = 2;
  setState(false, 'relay', false);
}

export function applyRoutingModeNow({ secondaryUrl, routingMode } = {}) {
  const next = saveSecondaryConfig({
    secondaryUrl: secondaryUrl ?? getSecondaryConfig().secondaryUrl,
    routingMode: routingMode ?? getSecondaryConfig().routingMode
  });
  primaryConsecutiveFailures = 0;
  lastPrimaryPolicyCheckAt = 0;

  if (next.routingMode === 'primary') {
    const switched = setActiveServerTarget('primary');
    if (switched) resetSocketForServerSwitch();
    setState(true, 'online', false);
  } else if (next.routingMode === 'secondary' && next.secondaryUrl) {
    const switched = setActiveServerTarget('secondary');
    if (switched) resetSocketForServerSwitch();
    setState(true, 'online', true);
  } else {
    const switched = setActiveServerTarget('primary');
    if (switched) resetSocketForServerSwitch();
    setState(true, 'online', false);
  }

  checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true });
  return next;
}

export async function checkServerHealthNow({
  timeoutMs = PRIMARY_PROBE_TIMEOUT_MS,
  forceImmediateOffline = false,
  forcePrimaryCheck = false
} = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    consecutiveFailures = 2;
    setState(false, 'offline', false);
    return currentState;
  }

  if (inFlightProbe) return inFlightProbe;

  const effectivePrimaryTimeout = Math.max(5000, timeoutMs);

  inFlightProbe = (async () => {
    const primaryHealthUrl = resolvePrimaryApiUrl('/api/health');
    let secCfg = getSecondaryConfig();

    // Always check Fedora primary in 'auto' or 'primary' mode; periodically in forced 'secondary' mode
    const shouldCheckPrimaryPolicy =
      forcePrimaryCheck ||
      secCfg.routingMode !== 'secondary' ||
      Date.now() - lastPrimaryPolicyCheckAt > 20000;

    if (shouldCheckPrimaryPolicy) {
      lastPrimaryPolicyCheckAt = Date.now();
      const primary = await probeHealthEndpoint(primaryHealthUrl, effectivePrimaryTimeout);
      if (primary.ok) {
        primaryConsecutiveFailures = 0;
        consecutiveFailures = 0;

        // Only trust routing policy from the real Primary (Fedora) instance
        if (!primary.data?.isSecondaryInstance && primary.data?.secondaryRouting?.secondaryUrl) {
          secCfg = saveSecondaryConfig(primary.data.secondaryRouting);
        }

        const wantSecondary =
          secCfg.routingMode === 'secondary' && Boolean(secCfg.secondaryUrl);
        if (wantSecondary) {
          const sec = await probeHealthEndpoint(`${secCfg.secondaryUrl}/api/health`, 8000);
          if (sec.ok) {
            const switched = setActiveServerTarget('secondary');
            if (switched) resetSocketForServerSwitch();
            setState(true, 'online', true);
            return currentState;
          }
        }

        const switched = setActiveServerTarget('primary');
        if (switched) resetSocketForServerSwitch();
        setState(true, 'online', Boolean(primary.data?.isSecondaryInstance));
        return currentState;
      } else {
        primaryConsecutiveFailures += 1;
      }
    }

    // Never switch to Secondary when Admin locked Routing to 'primary'
    if (secCfg.routingMode === 'primary') {
      setActiveServerTarget('primary');
      consecutiveFailures += 1;
      if (currentState.online && !forceImmediateOffline && consecutiveFailures < 3) {
        setTimeout(() => {
          if (document.visibilityState === 'visible') {
            checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true });
          }
        }, 2500);
        return currentState;
      }
      const relay = await probeRelayHealth();
      setState(false, relay?.ok || relay?.relay === 'online' ? 'relay' : 'offline', false);
      return currentState;
    }

    // Hysteresis before switching Primary -> Secondary in 'auto' mode:
    // Require 3 consecutive failed Primary probes so Tailscale/mobile blips never flip to Secondary.
    const canFailoverToSecondary =
      secCfg.routingMode === 'secondary' ||
      (secCfg.routingMode === 'auto' &&
        (isUsingSecondary() || primaryConsecutiveFailures >= PRIMARY_FAILURES_BEFORE_FAILOVER));

    if (!canFailoverToSecondary) {
      if (document.visibilityState === 'visible') {
        setTimeout(() => {
          if (document.visibilityState === 'visible') {
            checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true });
          }
        }, 2500);
      }
      return currentState;
    }

    // Try Secondary Server when explicitly selected OR Fedora failed 3 consecutive checks
    if (secCfg.secondaryUrl) {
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

    if (currentState.online && !forceImmediateOffline && consecutiveFailures < 2) {
      setTimeout(() => {
        if (currentState.online && document.visibilityState === 'visible') {
          checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
        }
      }, 2000);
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
  checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
}

export function startServerHealthMonitor() {
  if (monitorStarted || typeof window === 'undefined') return;
  monitorStarted = true;

  let boundSocket = null;
  const onSockConnect = () => markServerOnline();
  const onSockDisconnect = () => checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
  const onRoutingUpdated = (payload) => {
    if (payload && typeof payload === 'object') {
      applyRoutingModeNow({
        secondaryUrl: payload.secondaryUrl,
        routingMode: payload.routingMode
      });
    }
  };
  const attachSocket = (sock) => {
    if (boundSocket && boundSocket !== sock) {
      boundSocket.off('connect', onSockConnect);
      boundSocket.off('disconnect', onSockDisconnect);
      boundSocket.off('connect_error', onSockDisconnect);
      boundSocket.off('server:routing_updated', onRoutingUpdated);
    }
    boundSocket = sock;
    if (!sock) return;
    sock.on('connect', onSockConnect);
    sock.on('disconnect', onSockDisconnect);
    sock.on('connect_error', onSockDisconnect);
    sock.on('server:routing_updated', onRoutingUpdated);
  };

  const socket = getSocket();
  attachSocket(socket);
  if (socket.connected) {
    markServerOnline();
  } else {
    checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
  }

  window.addEventListener('nexus-server-switched', () => {
    attachSocket(getSocket());
  });

  window.addEventListener('online', () => checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true }));
  window.addEventListener('offline', () => {
    consecutiveFailures = 2;
    setState(false, 'offline', false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
    }
  });

  // Poll rapidly (5s) when offline to catch Fedora or Secondary coming up; gently (15s) when online
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (!currentState.online) {
      checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true });
    }
  }, 5000);

  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (currentState.online) {
      checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
    }
  }, 15000);
}
